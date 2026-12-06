package com.nexo.nexo_remote

import android.Manifest
import android.content.ContentValues
import android.content.Intent
import android.content.pm.PackageManager
import android.database.ContentObserver
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.util.Base64
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.EventChannel
import io.flutter.plugin.common.MethodChannel
import java.io.File
import java.io.FileOutputStream
import java.io.RandomAccessFile
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.min
import kotlin.math.sqrt

class MainActivity : FlutterActivity() {
    companion object {
        private const val METHOD_CHANNEL = "bubob/audio"
        private const val EVENT_CHANNEL = "bubob/audio_stream"
        private const val SCREENSHOT_EVENT_CHANNEL = "bubob/screenshots_stream"
        private const val REQ_RECORD_AUDIO = 47821
        private const val REQ_READ_IMAGES = 47822
    }

    private val mainHandler = Handler(Looper.getMainLooper())
    private val audioLock = Any()
    private var eventSink: EventChannel.EventSink? = null
    private var audioRecord: AudioRecord? = null
    private var recordThread: Thread? = null
    private val isStreaming = AtomicBoolean(false)
    private var pendingPermResult: MethodChannel.Result? = null
    private var pendingImagesPermResult: MethodChannel.Result? = null
    private var screenshotEventSink: EventChannel.EventSink? = null
    private var screenshotObserver: ContentObserver? = null
    private var lastObservedScreenshotId: Long = -1L
    private var speechRecognizer: SpeechRecognizer? = null
    private var pendingSpeechResult: MethodChannel.Result? = null

    // Meeting WAV File Recorder
    private var meetingAudioRecord: AudioRecord? = null
    private var meetingThread: Thread? = null
    private val isRecordingMeeting = AtomicBoolean(false)
    private var meetingFile: File? = null
    private var meetingStartedAtMs: Long = 0L
    private var meetingDataBytes: Long = 0L
    private var meetingSampleRate: Int = 16000

    // Home-screen widget button that opened the app ("lock" / "keep_awake"), taken once by Flutter.
    private var pendingWidgetAction: String? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Only a fresh launch: never replay a button when reopened from Recents or recreated.
        val fromHistory = ((intent?.flags ?: 0) and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0
        if (savedInstanceState == null && !fromHistory) {
            captureWidgetAction(intent)
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        captureWidgetAction(intent)
    }

    private fun captureWidgetAction(source: Intent?) {
        if (source == null) return
        val action = source.getStringExtra(BubobWidgetProvider.EXTRA_ACTION) ?: return
        if (action == BubobWidgetProvider.ACTION_LOCK || action == BubobWidgetProvider.ACTION_KEEP_AWAKE) {
            pendingWidgetAction = action
        }
        source.removeExtra(BubobWidgetProvider.EXTRA_ACTION)
    }

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)

        EventChannel(flutterEngine.dartExecutor.binaryMessenger, EVENT_CHANNEL)
            .setStreamHandler(object : EventChannel.StreamHandler {
                override fun onListen(arguments: Any?, events: EventChannel.EventSink?) {
                    eventSink = events
                }

                override fun onCancel(arguments: Any?) {
                    eventSink = null
                    stopAudioStream()
                }
            })

        EventChannel(flutterEngine.dartExecutor.binaryMessenger, SCREENSHOT_EVENT_CHANNEL)
            .setStreamHandler(object : EventChannel.StreamHandler {
                override fun onListen(arguments: Any?, events: EventChannel.EventSink?) {
                    screenshotEventSink = events
                }

                override fun onCancel(arguments: Any?) {
                    screenshotEventSink = null
                    stopScreenshotWatcher()
                }
            })

        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, METHOD_CHANNEL)
            .setMethodCallHandler { call, result ->
                when (call.method) {
                    "hasPermission" -> {
                        val granted = ContextCompat.checkSelfPermission(
                            this,
                            Manifest.permission.RECORD_AUDIO
                        ) == PackageManager.PERMISSION_GRANTED
                        result.success(granted)
                    }

                    "requestPermission" -> {
                        val granted = ContextCompat.checkSelfPermission(
                            this,
                            Manifest.permission.RECORD_AUDIO
                        ) == PackageManager.PERMISSION_GRANTED
                        if (granted) {
                            result.success(true)
                        } else {
                            pendingPermResult = result
                            ActivityCompat.requestPermissions(
                                this,
                                arrayOf(Manifest.permission.RECORD_AUDIO),
                                REQ_RECORD_AUDIO
                            )
                        }
                    }

                    "startStream" -> {
                        val sampleRate = call.argument<Int>("sampleRate") ?: 16000
                        startAudioStream(sampleRate, result)
                    }

                    "stopStream" -> {
                        stopAudioStream()
                        result.success(true)
                    }

                    "startSpeechToText" -> {
                        val locale = call.argument<String>("locale") ?: "id-ID"
                        startSpeechToText(locale, result)
                    }

                    "stopSpeechToText" -> {
                        stopSpeechToText()
                        result.success(true)
                    }

                    "startMeetingRecord" -> {
                        val sampleRate = call.argument<Int>("sampleRate") ?: 16000
                        startMeetingRecord(sampleRate, result)
                    }

                    "stopMeetingRecord" -> {
                        val info = stopMeetingRecord()
                        result.success(info)
                    }

                    "openExternalApp" -> {
                        val pkg = call.argument<String>("packageName") ?: ""
                        val fallbackUrl = call.argument<String>("fallbackUrl") ?: ""
                        val launched = openExternalApp(pkg, fallbackUrl)
                        result.success(launched)
                    }

                    "hasImagesPermission" -> {
                        result.success(hasImagesPermission())
                    }

                    "requestImagesPermission" -> {
                        if (hasImagesPermission()) {
                            result.success(true)
                        } else {
                            pendingImagesPermResult = result
                            val perm = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                                Manifest.permission.READ_MEDIA_IMAGES
                            } else {
                                Manifest.permission.READ_EXTERNAL_STORAGE
                            }
                            ActivityCompat.requestPermissions(this, arrayOf(perm), REQ_READ_IMAGES)
                        }
                    }

                    "startScreenshotWatcher" -> {
                        result.success(startScreenshotWatcher())
                    }

                    "stopScreenshotWatcher" -> {
                        stopScreenshotWatcher()
                        result.success(true)
                    }

                    "getLatestPhoneScreenshot" -> {
                        result.success(copyLatestScreenshotToCache(onlyIfNew = false))
                    }

                    "saveImageToGallery" -> {
                        val bytes = call.argument<ByteArray>("bytes")
                        val name = call.argument<String>("name") ?: "bubob_${System.currentTimeMillis()}.png"
                        val mimeType = call.argument<String>("mimeType") ?: "image/png"
                        if (bytes == null || bytes.isEmpty()) {
                            result.success(false)
                        } else {
                            result.success(saveImageToGallery(bytes, name, mimeType))
                        }
                    }

                    "updateHomeWidget" -> {
                        val json = call.argument<String>("json")
                        if (json.isNullOrEmpty()) {
                            result.success(false)
                        } else {
                            try {
                                BubobWidgetProvider.saveAndRefresh(applicationContext, json)
                                result.success(true)
                            } catch (_: Exception) {
                                result.success(false)
                            }
                        }
                    }

                    "takeWidgetAction" -> {
                        val action = pendingWidgetAction
                        pendingWidgetAction = null
                        result.success(action)
                    }

                    else -> result.notImplemented()
                }
            }
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == REQ_RECORD_AUDIO) {
            val granted = grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED
            pendingPermResult?.success(granted)
            pendingPermResult = null
        } else if (requestCode == REQ_READ_IMAGES) {
            val granted = grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED
            pendingImagesPermResult?.success(granted)
            pendingImagesPermResult = null
        }
    }

    private fun startAudioStream(sampleRate: Int, result: MethodChannel.Result) {
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO)
            != PackageManager.PERMISSION_GRANTED
        ) {
            result.error("PERMISSION_DENIED", "Microphone permission is required", null)
            return
        }

        stopAudioStream()

        val channelConfig = AudioFormat.CHANNEL_IN_MONO
        val audioFormat = AudioFormat.ENCODING_PCM_16BIT
        val rawMinBuf = AudioRecord.getMinBufferSize(sampleRate, channelConfig, audioFormat)
        if (rawMinBuf == AudioRecord.ERROR_BAD_VALUE || rawMinBuf == AudioRecord.ERROR) {
            result.error("INIT_FAILED", "Unsupported microphone format ($sampleRate Hz)", null)
            return
        }
        val bufferSize = maxOf(rawMinBuf * 2, sampleRate / 5 * 2) // ~200ms internal ring

        try {
            var recorder = AudioRecord(
                MediaRecorder.AudioSource.VOICE_COMMUNICATION,
                sampleRate,
                channelConfig,
                audioFormat,
                bufferSize
            )
            if (recorder.state != AudioRecord.STATE_INITIALIZED) {
                recorder.release()
                recorder = AudioRecord(
                    MediaRecorder.AudioSource.MIC,
                    sampleRate,
                    channelConfig,
                    audioFormat,
                    bufferSize
                )
            }
            if (recorder.state != AudioRecord.STATE_INITIALIZED) {
                recorder.release()
                result.error("INIT_FAILED", "Could not initialize Android microphone", null)
                return
            }

            synchronized(audioLock) {
                audioRecord = recorder
                isStreaming.set(true)
            }
            recorder.startRecording()

            // ~40ms chunk at 16kHz mono 16-bit = 640 samples = 1280 bytes
            val chunkBytes = (sampleRate / 25) * 2
            val readBuf = ByteArray(chunkBytes)

            val thread = Thread {
                try {
                    while (isStreaming.get()) {
                        val read = recorder.read(readBuf, 0, readBuf.size)
                        if (read > 0) {
                            var sumSq = 0.0
                            val sampleCount = read / 2
                            var i = 0
                            while (i + 1 < read) {
                                val lo = readBuf[i].toInt() and 0xFF
                                val hi = readBuf[i + 1].toInt() shl 8
                                val sample = (hi or lo).toShort().toDouble() / 32768.0
                                sumSq += sample * sample
                                i += 2
                            }
                            val rms = if (sampleCount > 0) min(1.0, sqrt(sumSq / sampleCount) * 3.0) else 0.0
                            val encoded = Base64.encodeToString(readBuf, 0, read, Base64.NO_WRAP)
                            val payload = hashMapOf<String, Any>(
                                "pcmBase64" to encoded,
                                "level" to rms
                            )
                            if (isStreaming.get()) {
                                mainHandler.post {
                                    if (isStreaming.get()) {
                                        eventSink?.success(payload)
                                    }
                                }
                            }
                        } else if (read < 0) {
                            // ERROR_INVALID_OPERATION / ERROR_DEAD_OBJECT — exit cleanly
                            break
                        }
                    }
                } catch (_: Exception) {
                }
            }.apply {
                name = "BubobAudioStream"
                start()
            }
            synchronized(audioLock) {
                recordThread = thread
            }

            result.success(true)
        } catch (e: Exception) {
            stopAudioStream()
            result.error("STREAM_ERROR", e.message ?: "Audio capture error", null)
        }
    }

    private fun stopAudioStream() {
        val recorderToRelease: AudioRecord?
        val threadToJoin: Thread?
        synchronized(audioLock) {
            isStreaming.set(false)
            recorderToRelease = audioRecord
            threadToJoin = recordThread
            audioRecord = null
            recordThread = null
        }

        try {
            recorderToRelease?.stop()
        } catch (_: Exception) {
        }
        try {
            threadToJoin?.interrupt()
            if (threadToJoin != null && threadToJoin != Thread.currentThread()) {
                threadToJoin.join(600)
            }
        } catch (_: Exception) {
        }
        try {
            recorderToRelease?.release()
        } catch (_: Exception) {
        }
    }

    private fun startSpeechToText(locale: String, result: MethodChannel.Result) {
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO)
            != PackageManager.PERMISSION_GRANTED
        ) {
            result.error("PERMISSION_DENIED", "Microphone permission is required", null)
            return
        }
        if (!SpeechRecognizer.isRecognitionAvailable(this)) {
            result.error("UNAVAILABLE", "Speech recognition is not available on this device", null)
            return
        }

        mainHandler.post {
            stopSpeechToTextOnMainThread(resolvePendingEmpty = true)
            pendingSpeechResult = result
            val sr = SpeechRecognizer.createSpeechRecognizer(this)
            speechRecognizer = sr
            sr.setRecognitionListener(object : RecognitionListener {
                override fun onReadyForSpeech(params: Bundle?) {}
                override fun onBeginningOfSpeech() {}
                override fun onRmsChanged(rmsdB: Float) {}
                override fun onBufferReceived(buffer: ByteArray?) {}
                override fun onEndOfSpeech() {}
                override fun onPartialResults(partialResults: Bundle?) {}
                override fun onEvent(eventType: Int, params: Bundle?) {}

                override fun onError(error: Int) {
                    val res = pendingSpeechResult
                    pendingSpeechResult = null
                    destroySpeechRecognizerOnMainThread()
                    if (error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) {
                        res?.success("")
                    } else {
                        res?.error("SPEECH_ERROR", "Speech recognition error ($error)", null)
                    }
                }

                override fun onResults(results: Bundle?) {
                    val matches = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                    val text = matches?.firstOrNull() ?: ""
                    val res = pendingSpeechResult
                    pendingSpeechResult = null
                    destroySpeechRecognizerOnMainThread()
                    res?.success(text)
                }
            })

            val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE, locale)
                putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
            }
            sr.startListening(intent)
        }
    }

    private fun destroySpeechRecognizerOnMainThread() {
        try {
            speechRecognizer?.stopListening()
            speechRecognizer?.destroy()
        } catch (_: Exception) {
        }
        speechRecognizer = null
    }

    private fun stopSpeechToTextOnMainThread(resolvePendingEmpty: Boolean) {
        destroySpeechRecognizerOnMainThread()
        if (resolvePendingEmpty) {
            val pending = pendingSpeechResult
            pendingSpeechResult = null
            pending?.success("")
        }
    }

    private fun stopSpeechToText() {
        if (Looper.myLooper() == Looper.getMainLooper()) {
            stopSpeechToTextOnMainThread(resolvePendingEmpty = true)
        } else {
            mainHandler.post {
                stopSpeechToTextOnMainThread(resolvePendingEmpty = true)
            }
        }
    }

    private fun writeWavHeader(raf: RandomAccessFile, sampleRate: Int, totalAudioLen: Long) {
        val totalDataLen = totalAudioLen + 36
        val byteRate = (sampleRate * 1 * 16 / 8).toLong()
        raf.seek(0)
        raf.writeBytes("RIFF")
        raf.writeInt(Integer.reverseBytes(totalDataLen.toInt()))
        raf.writeBytes("WAVE")
        raf.writeBytes("fmt ")
        raf.writeInt(Integer.reverseBytes(16))
        raf.writeShort(java.lang.Short.reverseBytes(1.toShort()).toInt()) // PCM
        raf.writeShort(java.lang.Short.reverseBytes(1.toShort()).toInt()) // Mono
        raf.writeInt(Integer.reverseBytes(sampleRate))
        raf.writeInt(Integer.reverseBytes(byteRate.toInt()))
        raf.writeShort(java.lang.Short.reverseBytes(2.toShort()).toInt()) // Block align
        raf.writeShort(java.lang.Short.reverseBytes(16.toShort()).toInt()) // Bits per sample
        raf.writeBytes("data")
        raf.writeInt(Integer.reverseBytes(totalAudioLen.toInt()))
    }

    private fun startMeetingRecord(sampleRate: Int, result: MethodChannel.Result) {
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO)
            != PackageManager.PERMISSION_GRANTED
        ) {
            result.error("PERMISSION_DENIED", "Microphone permission is required", null)
            return
        }
        stopAudioStream()
        stopMeetingRecord()

        val channelConfig = AudioFormat.CHANNEL_IN_MONO
        val audioFormat = AudioFormat.ENCODING_PCM_16BIT
        val rawMinBuf = AudioRecord.getMinBufferSize(sampleRate, channelConfig, audioFormat)
        if (rawMinBuf == AudioRecord.ERROR_BAD_VALUE || rawMinBuf == AudioRecord.ERROR) {
            result.error("INIT_FAILED", "Unsupported format ($sampleRate Hz)", null)
            return
        }
        val bufferSize = maxOf(rawMinBuf * 2, sampleRate / 4 * 2)
        try {
            val recorder = AudioRecord(
                MediaRecorder.AudioSource.MIC,
                sampleRate,
                channelConfig,
                audioFormat,
                bufferSize
            )
            if (recorder.state != AudioRecord.STATE_INITIALIZED) {
                recorder.release()
                result.error("INIT_FAILED", "Could not initialize meeting recorder", null)
                return
            }

            val outFile = File(cacheDir, "bubob_brief_${System.currentTimeMillis()}.wav")
            val raf = RandomAccessFile(outFile, "rw")
            writeWavHeader(raf, sampleRate, 0)

            synchronized(audioLock) {
                meetingAudioRecord = recorder
                meetingFile = outFile
                meetingStartedAtMs = System.currentTimeMillis()
                meetingDataBytes = 0L
                meetingSampleRate = sampleRate
                isRecordingMeeting.set(true)
            }

            recorder.startRecording()
            val readBuf = ByteArray((sampleRate / 10) * 2)
            val thread = Thread {
                var totalBytes = 0L
                try {
                    while (isRecordingMeeting.get()) {
                        val read = recorder.read(readBuf, 0, readBuf.size)
                        if (read > 0) {
                            raf.write(readBuf, 0, read)
                            totalBytes += read
                            var sumSq = 0.0
                            val sampleCount = read / 2
                            var i = 0
                            while (i + 1 < read) {
                                val lo = readBuf[i].toInt() and 0xFF
                                val hi = readBuf[i + 1].toInt() shl 8
                                val s = (hi or lo).toShort().toDouble() / 32768.0
                                sumSq += s * s
                                i += 2
                            }
                            val rms = if (sampleCount > 0) min(1.0, sqrt(sumSq / sampleCount) * 3.0) else 0.0
                            val payload = hashMapOf<String, Any>(
                                "kind" to "meeting_level",
                                "level" to rms
                            )
                            if (isRecordingMeeting.get()) {
                                mainHandler.post {
                                    if (isRecordingMeeting.get()) eventSink?.success(payload)
                                }
                            }
                        } else if (read < 0) {
                            break
                        }
                    }
                } catch (_: Exception) {
                } finally {
                    synchronized(audioLock) {
                        meetingDataBytes = totalBytes
                    }
                    try {
                        writeWavHeader(raf, sampleRate, totalBytes)
                        raf.close()
                    } catch (_: Exception) {
                    }
                }
            }.apply {
                name = "BubobMeetingRecorder"
                start()
            }
            synchronized(audioLock) {
                meetingThread = thread
            }
            result.success(true)
        } catch (e: Exception) {
            stopMeetingRecord()
            result.error("RECORD_ERROR", e.message ?: "Failed to record meeting", null)
        }
    }

    private fun stopMeetingRecord(): Map<String, Any> {
        val recorderToRelease: AudioRecord?
        val threadToJoin: Thread?
        val outFile: File?
        val startedMs: Long
        synchronized(audioLock) {
            isRecordingMeeting.set(false)
            recorderToRelease = meetingAudioRecord
            threadToJoin = meetingThread
            outFile = meetingFile
            startedMs = meetingStartedAtMs
            meetingAudioRecord = null
            meetingThread = null
        }

        try {
            recorderToRelease?.stop()
        } catch (_: Exception) {
        }
        try {
            threadToJoin?.interrupt()
            if (threadToJoin != null && threadToJoin != Thread.currentThread()) {
                threadToJoin.join(1200)
            }
        } catch (_: Exception) {
        }
        try {
            recorderToRelease?.release()
        } catch (_: Exception) {
        }

        val durSec = if (startedMs > 0L) maxOf(1, ((System.currentTimeMillis() - startedMs) / 1000L).toInt()) else 0
        return hashMapOf(
            "path" to (outFile?.absolutePath ?: ""),
            "durationSec" to durSec,
            "bytes" to (outFile?.length() ?: 0L)
        )
    }

    private fun openExternalApp(packageName: String, fallbackUrl: String): Boolean {
        try {
            if (packageName.isNotEmpty()) {
                val launch = packageManager.getLaunchIntentForPackage(packageName)
                if (launch != null) {
                    launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    startActivity(launch)
                    return true
                }
            }
        } catch (_: Exception) {
        }
        try {
            if (fallbackUrl.isNotEmpty()) {
                val viewIntent = Intent(Intent.ACTION_VIEW, Uri.parse(fallbackUrl))
                viewIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                startActivity(viewIntent)
                return true
            }
        } catch (_: Exception) {
        }
        return false
    }

    private fun hasImagesPermission(): Boolean {
        val perm = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            Manifest.permission.READ_MEDIA_IMAGES
        } else {
            Manifest.permission.READ_EXTERNAL_STORAGE
        }
        return ContextCompat.checkSelfPermission(this, perm) == PackageManager.PERMISSION_GRANTED
    }

    private fun startScreenshotWatcher(): Boolean {
        if (!hasImagesPermission()) return false
        stopScreenshotWatcher()
        // Baseline current newest screenshot ID so we only auto-push NEW screenshots taken after enabling
        val baseline = queryLatestScreenshotMeta()
        lastObservedScreenshotId = baseline?.first ?: -1L

        val obs = object : ContentObserver(mainHandler) {
            override fun onChange(selfChange: Boolean, uri: Uri?) {
                super.onChange(selfChange, uri)
                mainHandler.postDelayed({
                    val found = copyLatestScreenshotToCache(onlyIfNew = true)
                    if (found != null) {
                        screenshotEventSink?.success(found)
                    }
                }, 450)
            }
        }
        contentResolver.registerContentObserver(
            MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
            true,
            obs
        )
        screenshotObserver = obs
        return true
    }

    private fun stopScreenshotWatcher() {
        screenshotObserver?.let {
            try {
                contentResolver.unregisterContentObserver(it)
            } catch (_: Exception) {
            }
        }
        screenshotObserver = null
    }

    private fun queryLatestScreenshotMeta(): Triple<Long, String, String>? {
        if (!hasImagesPermission()) return null
        val projection = arrayOf(
            MediaStore.Images.Media._ID,
            MediaStore.Images.Media.DISPLAY_NAME,
            MediaStore.Images.Media.MIME_TYPE,
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) MediaStore.Images.Media.RELATIVE_PATH else MediaStore.Images.Media.DATA
        )
        val sortOrder = "${MediaStore.Images.Media.DATE_ADDED} DESC"
        try {
            contentResolver.query(
                MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
                projection,
                null,
                null,
                sortOrder
            )?.use { cursor ->
                val idCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media._ID)
                val nameCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.DISPLAY_NAME)
                val mimeCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.MIME_TYPE)
                val pathCol = cursor.getColumnIndex(
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) MediaStore.Images.Media.RELATIVE_PATH else MediaStore.Images.Media.DATA
                )
                var checked = 0
                while (cursor.moveToNext() && checked < 15) {
                    checked++
                    val id = cursor.getLong(idCol)
                    val name = cursor.getString(nameCol) ?: ""
                    val mime = cursor.getString(mimeCol) ?: "image/png"
                    val relPath = if (pathCol >= 0) (cursor.getString(pathCol) ?: "") else ""
                    val combined = "$relPath/$name".lowercase()
                    if (combined.contains("bubob")) continue
                    if (combined.contains("screenshot") || combined.contains("screen_shot") || combined.contains("screen-shot")) {
                        return Triple(id, name, mime)
                    }
                }
            }
        } catch (_: Exception) {
        }
        return null
    }

    private fun copyLatestScreenshotToCache(onlyIfNew: Boolean): Map<String, Any>? {
        val meta = queryLatestScreenshotMeta() ?: return null
        val (id, name, mime) = meta
        if (onlyIfNew && id <= lastObservedScreenshotId) return null
        lastObservedScreenshotId = id

        val contentUri = Uri.withAppendedPath(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, id.toString())
        val outFile = File(cacheDir, "bubob_ss_${id}_${name.replace(Regex("[^a-zA-Z0-9._-]"), "_")}")
        try {
            contentResolver.openInputStream(contentUri)?.use { input ->
                FileOutputStream(outFile).use { output ->
                    input.copyTo(output)
                }
            } ?: return null
            if (outFile.length() <= 0L) return null
            return hashMapOf(
                "id" to id,
                "path" to outFile.absolutePath,
                "name" to name,
                "mimeType" to mime
            )
        } catch (_: Exception) {
            return null
        }
    }

    private fun saveImageToGallery(bytes: ByteArray, name: String, mimeType: String): Boolean {
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val values = ContentValues().apply {
                    put(MediaStore.Images.Media.DISPLAY_NAME, name)
                    put(MediaStore.Images.Media.MIME_TYPE, mimeType)
                    put(MediaStore.Images.Media.RELATIVE_PATH, "${Environment.DIRECTORY_PICTURES}/Bubob")
                    put(MediaStore.Images.Media.IS_PENDING, 1)
                }
                val uri = contentResolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values) ?: return false
                contentResolver.openOutputStream(uri)?.use { it.write(bytes) } ?: return false
                values.clear()
                values.put(MediaStore.Images.Media.IS_PENDING, 0)
                contentResolver.update(uri, values, null, null)
                true
            } else {
                val dir = File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_PICTURES), "Bubob")
                dir.mkdirs()
                val out = File(dir, name)
                FileOutputStream(out).use { it.write(bytes) }
                true
            }
        } catch (_: Exception) {
            false
        }
    }

    override fun onDestroy() {
        stopAudioStream()
        stopMeetingRecord()
        stopScreenshotWatcher()
        stopSpeechToText()
        // The PC connection lives in the Flutter engine, which goes away with this activity.
        if (!isChangingConfigurations) {
            try {
                BubobWidgetProvider.markOffline(applicationContext)
            } catch (_: Exception) {
            }
        }
        super.onDestroy()
    }
}
