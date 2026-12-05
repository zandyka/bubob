import React, { useState } from 'react';
import {
  Bell,
  Bluetooth,
  Calendar,
  Camera,
  Check,
  Clock,
  Eye,
  Globe,
  Mic,
  MicOff,
  Moon,
  Pipette,
  Plus,
  Radio,
  Scissors,
  Square,
  Sun,
  Trash2,
  Video,
  Volume2,
  VolumeX,
  Wifi,
  Zap,
} from 'lucide-react';
import type { HubSnapshot, ReminderItem } from '../../shared/types';
import { formatClock } from '../utils/format';

interface ToolsPanelProps {
  snapshot: HubSnapshot;
  isRecording: boolean;
  recordingSec: number;
  onStartRecording: () => void;
  onStopRecording: () => void;
}

export const ToolsPanel: React.FC<ToolsPanelProps> = ({
  snapshot,
  isRecording,
  recordingSec,
  onStartRecording,
  onStopRecording,
}) => {
  const [sub, setSub] = useState<'controls' | 'reminders' | 'web'>('controls');
  const [remTitle, setRemTitle] = useState('');
  const [remMinutes, setRemMinutes] = useState('15');
  const [remRepeat, setRemRepeat] = useState<ReminderItem['repeat']>('none');
  const [evTitle, setEvTitle] = useState('');
  const [evHours, setEvHours] = useState('1');
  const [customWebUrl, setCustomWebUrl] = useState('');
  const [captureMsg, setCaptureMsg] = useState<string | null>(null);

  const callDurationSec =
    snapshot.mic.inUse && snapshot.mic.callStartedAt
      ? Math.max(0, Math.floor((Date.now() - snapshot.mic.callStartedAt) / 1000))
      : 0;

  const flashCapture = (msg: string) => {
    setCaptureMsg(msg);
    window.setTimeout(() => setCaptureMsg(null), 2600);
  };

  return (
    <div className="py-3 space-y-3">
      {/* Sub-tabs */}
      <div className="inline-flex rounded-lg bg-white/5 border border-white/8 p-0.5 text-[11px]">
        {([
          ['controls', 'Controls & Capture'],
          ['reminders', `Alerts & Cal (${snapshot.reminders.filter((r) => !r.done).length})`],
          ['web', 'Web Drawer & OBS'],
        ] as const).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSub(id)}
            className={`px-2.5 py-1 rounded-md transition-colors ${
              sub === id ? 'bg-zinc-100 text-zinc-950 font-medium' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* 1. QUICK SYSTEM CONTROLS, CALL/MIC MUTE, AUDIO SWITCHER & CAPTURE TOOLS */}
      {sub === 'controls' && (
        <div className="space-y-3">
          {/* Calls & Global Mic Mute (Ctrl+Alt+M) */}
          <div className="glass-card rounded-xl p-3 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    snapshot.mic.muted
                      ? 'bg-red-400'
                      : snapshot.mic.inUse
                        ? 'bg-emerald-400'
                        : 'bg-zinc-500'
                  }`}
                />
                <span className="text-xs font-medium text-zinc-100 truncate">
                  {snapshot.mic.inUse
                    ? `Mic live (${snapshot.mic.activeApps.join(', ')})`
                    : snapshot.mic.muted
                      ? 'Global mic muted'
                      : 'Microphone ready'}
                </span>
              </div>
              <div className="text-[10px] font-mono-num text-zinc-500 mt-0.5 truncate">
                {snapshot.mic.deviceName}
                {callDurationSec > 0 ? ` · call ${formatClock(callDurationSec)}` : ' · Ctrl+Alt+M'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void window.bubob?.toggleMicMute()}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors shrink-0 ${
                snapshot.mic.muted
                  ? 'bg-red-500/20 text-red-200 border border-red-400/35'
                  : 'bg-zinc-100 text-zinc-950 hover:bg-white'
              }`}
            >
              {snapshot.mic.muted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
              {snapshot.mic.muted ? 'Unmute' : 'Mute'}
            </button>
          </div>

          {/* Capture Tools: Screenshot, Snip, Screen Record w/ Audio, Color Picker */}
          <div className="glass-card rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-zinc-200">Capture & color picker</span>
              {captureMsg && <span className="text-[10px] font-mono-num text-orange-400">{captureMsg}</span>}
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              <button
                type="button"
                onClick={async () => {
                  await window.bubob?.captureScreenshotFile();
                  flashCapture('Screenshot saved');
                }}
                className="flex flex-col items-center gap-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/8 py-2 text-[11px] text-zinc-200"
              >
                <Camera className="w-4 h-4 text-zinc-300" strokeWidth={1.6} />
                Shot
              </button>
              <button
                type="button"
                onClick={() => void window.bubob?.openSystemUri('ms-screenclip:')}
                className="flex flex-col items-center gap-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/8 py-2 text-[11px] text-zinc-200"
              >
                <Scissors className="w-4 h-4 text-zinc-300" strokeWidth={1.6} />
                Snip
              </button>
              <button
                type="button"
                onClick={isRecording ? onStopRecording : onStartRecording}
                className={`flex flex-col items-center gap-1 rounded-lg border py-2 text-[11px] transition-colors ${
                  isRecording
                    ? 'bg-red-500/20 border-red-400/40 text-red-200'
                    : 'bg-white/5 hover:bg-white/10 border-white/8 text-zinc-200'
                }`}
              >
                {isRecording ? (
                  <Square className="w-4 h-4 text-red-400 fill-current" />
                ) : (
                  <Video className="w-4 h-4 text-zinc-300" strokeWidth={1.6} />
                )}
                {isRecording ? formatClock(recordingSec) : 'Record'}
              </button>
              <button
                type="button"
                onClick={async () => {
                  const res = await window.bubob?.pickColor();
                  if (res) flashCapture(`Copied ${res.hex}`);
                }}
                className="flex flex-col items-center gap-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/8 py-2 text-[11px] text-zinc-200"
              >
                <Pipette className="w-4 h-4 text-zinc-300" strokeWidth={1.5} />
                Color
              </button>
            </div>

            {snapshot.lastColorPick && (
              <div className="flex items-center justify-between rounded-lg bg-black/30 border border-white/8 px-2.5 py-1.5 text-[11px] font-mono-num">
                <div className="flex items-center gap-2">
                  <span
                    style={{ backgroundColor: snapshot.lastColorPick.hex }}
                    className="w-4 h-4 rounded border border-white/25"
                  />
                  <span className="text-zinc-100">{snapshot.lastColorPick.hex}</span>
                  <span className="text-zinc-500">{snapshot.lastColorPick.rgb}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void window.bubob?.copyTextToClipboard(snapshot.lastColorPick!.hex)}
                  className="text-orange-400 hover:text-orange-300"
                >
                  Copy
                </button>
              </div>
            )}
          </div>

          {/* Volume, Brightness & Audio Output/Input Switcher */}
          <div className="glass-card rounded-xl p-3 space-y-2.5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void window.bubob?.setMasterVolume(undefined, !snapshot.audio.masterMuted)}
                className="p-1 rounded hover:bg-white/10 text-zinc-300"
              >
                {snapshot.audio.masterMuted ? (
                  <VolumeX className="w-4 h-4 text-red-400" />
                ) : (
                  <Volume2 className="w-4 h-4" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={100}
                value={snapshot.audio.masterVolume}
                onChange={(e) => void window.bubob?.setMasterVolume(Number(e.target.value))}
                className="flex-1 accent-orange-500 h-1"
              />
              <span className="w-8 text-right font-mono-num text-[11px] text-zinc-300">
                {snapshot.audio.masterVolume}%
              </span>
            </div>

            {snapshot.brightness.supported && (
              <div className="flex items-center gap-2">
                <Sun className="w-4 h-4 text-zinc-400 shrink-0 ml-1" />
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={snapshot.brightness.brightness}
                  onChange={(e) => void window.bubob?.setBrightness(Number(e.target.value))}
                  className="flex-1 accent-zinc-200 h-1"
                />
                <span className="w-8 text-right font-mono-num text-[11px] text-zinc-300">
                  {snapshot.brightness.brightness}%
                </span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-1.5 pt-1">
              <div>
                <div className="text-[10px] text-zinc-500 mb-1">Output device</div>
                <select
                  value={snapshot.audioDevices.outputs.find((d) => d.isDefault)?.id ?? ''}
                  onChange={(e) => void window.bubob?.setDefaultAudioDevice(e.target.value)}
                  className="w-full glass-input rounded-lg px-2 py-1 text-[11px]"
                >
                  {snapshot.audioDevices.outputs.map((d) => (
                    <option key={d.id} value={d.id} className="bg-zinc-950">
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <div className="text-[10px] text-zinc-500 mb-1">Input mic</div>
                <select
                  value={snapshot.audioDevices.inputs.find((d) => d.isDefault)?.id ?? ''}
                  onChange={(e) => void window.bubob?.setDefaultAudioDevice(e.target.value)}
                  className="w-full glass-input rounded-lg px-2 py-1 text-[11px]"
                >
                  {snapshot.audioDevices.inputs.map((d) => (
                    <option key={d.id} value={d.id} className="bg-zinc-950">
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Quick System Flyouts & Power Mode */}
          <div className="grid grid-cols-4 gap-1.5">
            <button
              type="button"
              onClick={() => void window.bubob?.openSystemUri('ms-settings:network-wifi')}
              className="glass-card glass-card-hover rounded-xl py-2 flex flex-col items-center gap-1 text-[11px] text-zinc-300"
            >
              <Wifi className="w-3.5 h-3.5 text-zinc-300" strokeWidth={1.5} />
              Wi-Fi
            </button>
            <button
              type="button"
              onClick={() => void window.bubob?.openSystemUri('ms-settings:bluetooth')}
              className="glass-card glass-card-hover rounded-xl py-2 flex flex-col items-center gap-1 text-[11px] text-zinc-300"
            >
              <Bluetooth className="w-3.5 h-3.5 text-zinc-300" strokeWidth={1.5} />
              Bluetooth
            </button>
            <button
              type="button"
              onClick={() => void window.bubob?.openSystemUri('ms-settings:nightlight')}
              className={`glass-card glass-card-hover rounded-xl py-2 flex flex-col items-center gap-1 text-[11px] ${
                snapshot.systemQuick.nightLight ? 'border-orange-500/40 text-orange-300' : 'text-zinc-300'
              }`}
            >
              <Eye className="w-3.5 h-3.5" strokeWidth={1.5} />
              Night
            </button>
            <button
              type="button"
              onClick={() => void window.bubob?.toggleFocusAssist()}
              className={`glass-card glass-card-hover rounded-xl py-2 flex flex-col items-center gap-1 text-[11px] ${
                snapshot.systemQuick.focusAssist ? 'border-orange-500/40 bg-orange-500/15 text-orange-300' : 'text-zinc-300'
              }`}
            >
              <Moon className="w-3.5 h-3.5" strokeWidth={1.5} />
              Focus
            </button>
          </div>

          {/* Power Mode + Remote Unlock Service Shortcut */}
          <div className="glass-card rounded-xl p-2.5 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs text-zinc-300">
              <Zap className="w-3.5 h-3.5 text-zinc-400" strokeWidth={1.5} />
              Power
            </span>
            <div className="inline-flex rounded-lg bg-black/30 p-0.5 text-[11px]">
              {([
                ['power_saver', 'Saver'],
                ['balanced', 'Balanced'],
                ['high_performance', 'Perf'],
              ] as const).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => void window.bubob?.setPowerMode(mode)}
                  className={`px-2 py-1 rounded-md transition-colors ${
                    snapshot.systemQuick.powerMode === mode
                      ? 'bg-zinc-100 text-zinc-950 font-medium'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Remote Lock-Screen Unlock Host Setup (Chrome Remote Desktop / Sunshine) */}
          <div className="glass-card rounded-xl p-2.5 flex items-center justify-between gap-2">
            <span className="text-xs text-zinc-300">Remote unlock host</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void window.bubob?.openSystemUri('https://remotedesktop.google.com/access')}
                className="rounded-lg bg-white/[0.06] hover:bg-white/12 border border-white/10 px-2 py-1 text-[11px] text-zinc-200"
              >
                Chrome RD
              </button>
              <button
                type="button"
                onClick={() => void window.bubob?.openSystemUri('https://github.com/LizardByte/Sunshine/releases')}
                className="rounded-lg bg-white/[0.06] hover:bg-white/12 border border-white/10 px-2 py-1 text-[11px] text-zinc-200"
              >
                Sunshine
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2. NOTIFICATIONS STACK, REMINDERS & CALENDAR */}
      {sub === 'reminders' && (
        <div className="space-y-3">
          {/* Reminders */}
          <div className="glass-card rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between text-xs text-zinc-200">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <Clock className="w-3.5 h-3.5 text-zinc-400" strokeWidth={1.5} />
                Reminders
              </span>
              <span className="text-[10px] font-mono-num text-zinc-500">snooze & repeat</span>
            </div>
            <div className="grid grid-cols-12 gap-1.5">
              <input
                value={remTitle}
                onChange={(e) => setRemTitle(e.target.value)}
                placeholder="Remind me to..."
                className="col-span-6 glass-input rounded-lg px-2.5 py-1 text-xs"
              />
              <input
                type="number"
                min={1}
                value={remMinutes}
                onChange={(e) => setRemMinutes(e.target.value)}
                title="Minutes from now"
                className="col-span-2 glass-input rounded-lg px-1.5 py-1 text-xs font-mono-num text-center"
              />
              <select
                value={remRepeat}
                onChange={(e) => setRemRepeat(e.target.value as ReminderItem['repeat'])}
                className="col-span-2 glass-input rounded-lg px-1 py-1 text-[11px]"
              >
                <option value="none" className="bg-zinc-950">Once</option>
                <option value="daily" className="bg-zinc-950">Daily</option>
                <option value="weekdays" className="bg-zinc-950">Wkday</option>
                <option value="weekly" className="bg-zinc-950">Wkly</option>
              </select>
              <button
                type="button"
                onClick={() => {
                  if (!remTitle.trim()) return;
                  const mins = Math.max(1, Number(remMinutes) || 15);
                  void window.bubob?.addReminder({
                    title: remTitle,
                    dueAt: Date.now() + mins * 60_000,
                    repeat: remRepeat,
                  });
                  setRemTitle('');
                }}
                className="col-span-2 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 flex items-center justify-center"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="space-y-1 max-h-28 overflow-y-auto island-scroll">
              {snapshot.reminders.filter((r) => !r.done).length === 0 ? (
                <div className="text-[11px] text-zinc-500 py-2 text-center">No active reminders</div>
              ) : (
                snapshot.reminders
                  .filter((r) => !r.done)
                  .map((r) => (
                    <div
                      key={r.id}
                      className="flex items-center justify-between gap-2 rounded-lg bg-black/25 px-2.5 py-1.5 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="text-zinc-100 truncate">{r.title}</div>
                        <div className="text-[10px] font-mono-num text-zinc-500">
                          {new Date(r.dueAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          {r.repeat !== 'none' ? ` · ${r.repeat}` : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => void window.bubob?.snoozeReminder(r.id, 10)}
                          className="rounded px-1.5 py-0.5 text-[10px] bg-white/8 text-zinc-300 hover:bg-white/15"
                        >
                          +10m
                        </button>
                        <button
                          type="button"
                          onClick={() => void window.bubob?.completeReminder(r.id)}
                          className="p-1 rounded bg-emerald-400/20 text-emerald-300 hover:bg-emerald-400/30"
                        >
                          <Check className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void window.bubob?.deleteReminder(r.id)}
                          className="p-1 text-zinc-500 hover:text-red-400"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  ))
              )}
            </div>
          </div>

          {/* Calendar Next Events */}
          <div className="glass-card rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between text-xs text-zinc-200">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <Calendar className="w-3.5 h-3.5 text-zinc-400" strokeWidth={1.5} />
                Upcoming calendar
              </span>
            </div>
            <div className="grid grid-cols-12 gap-1.5">
              <input
                value={evTitle}
                onChange={(e) => setEvTitle(e.target.value)}
                placeholder="Add event"
                className="col-span-7 glass-input rounded-lg px-2.5 py-1 text-xs"
              />
              <input
                type="number"
                min={0.5}
                step={0.5}
                value={evHours}
                onChange={(e) => setEvHours(e.target.value)}
                title="Hours from now"
                className="col-span-3 glass-input rounded-lg px-2 py-1 text-xs font-mono-num"
              />
              <button
                type="button"
                onClick={() => {
                  if (!evTitle.trim()) return;
                  const hrs = Math.max(0.25, Number(evHours) || 1);
                  void window.bubob?.addCalendarEvent({
                    title: evTitle,
                    startAt: Date.now() + hrs * 3600_000,
                  });
                  setEvTitle('');
                }}
                className="col-span-2 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 flex items-center justify-center"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="space-y-1 max-h-24 overflow-y-auto island-scroll">
              {snapshot.calendarEvents.length === 0 ? (
                <div className="text-[11px] text-zinc-500 py-1.5 text-center">No upcoming events</div>
              ) : (
                snapshot.calendarEvents.slice(0, 4).map((ev) => (
                  <div
                    key={ev.id}
                    className="flex items-center justify-between rounded-lg bg-black/25 px-2.5 py-1.5 text-xs"
                  >
                    <span className="text-zinc-100 truncate">{ev.title}</span>
                    <span className="text-[10px] font-mono-num text-orange-400 shrink-0 ml-2">
                      {new Date(ev.startAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Notification Stack */}
          <div className="glass-card rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-zinc-200">
                <Bell className="w-3.5 h-3.5 text-zinc-400" strokeWidth={1.6} />
                Notification stack ({snapshot.notifications.length})
              </span>
              {snapshot.notifications.length > 0 && (
                <button
                  type="button"
                  onClick={() => void window.bubob?.clearNotifications()}
                  className="text-[11px] text-zinc-400 hover:text-zinc-100"
                >
                  Clear all
                </button>
              )}
            </div>
            <div className="space-y-1 max-h-28 overflow-y-auto island-scroll">
              {snapshot.notifications.length === 0 ? (
                <div className="text-[11px] text-zinc-500 py-2 text-center">Quiet stack</div>
              ) : (
                snapshot.notifications.slice(0, 8).map((n) => (
                  <div
                    key={n.id}
                    className="flex items-start justify-between gap-2 rounded-lg bg-black/25 px-2.5 py-1.5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="text-zinc-100 truncate">{n.title}</div>
                      {n.body && <div className="text-[11px] text-zinc-400 truncate">{n.body}</div>}
                    </div>
                    <button
                      type="button"
                      onClick={() => void window.bubob?.dismissNotification(n.id)}
                      className="text-zinc-500 hover:text-zinc-200 p-0.5 shrink-0"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* 3. WEB DRAWER & STREAMING (OBS / TWITCH / YOUTUBE) */}
      {sub === 'web' && (
        <div className="space-y-3">
          {/* OBS & Streaming Status */}
          <div className="glass-card rounded-xl p-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Radio
                className={`w-4 h-4 ${snapshot.systemQuick.obsRunning ? 'text-red-400' : 'text-zinc-500'}`}
                strokeWidth={1.6}
              />
              <div>
                <div className="text-xs font-medium text-zinc-100">
                  {snapshot.systemQuick.obsRunning ? 'OBS Studio active' : 'Streaming monitor'}
                </div>
                <div className="text-[10px] text-zinc-500">
                  {snapshot.systemQuick.obsRunning
                    ? 'Live stream/recording session detected'
                    : 'Detects OBS automatically when open'}
                </div>
              </div>
            </div>
            <span
              className={`text-[10px] font-mono-num px-2 py-0.5 rounded-md ${
                snapshot.systemQuick.obsRunning
                  ? 'bg-red-500/20 text-red-300'
                  : 'bg-white/5 text-zinc-500'
              }`}
            >
              {snapshot.systemQuick.obsRunning ? 'OBS LIVE' : 'standby'}
            </span>
          </div>

          {/* Web Drawer Quick Apps */}
          <div className="glass-card rounded-xl p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-200">
                <Globe className="w-3.5 h-3.5 text-zinc-400" strokeWidth={1.5} />
                Web drawer
              </span>
              <span className="text-[10px] text-zinc-500">Opens pinned glass side window</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {snapshot.webDrawerBookmarks.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => void window.bubob?.openWebDrawerWindow(b.url, b.name)}
                  className="glass-card glass-card-hover rounded-lg px-2.5 py-2 text-left transition-colors"
                >
                  <div className="text-xs font-medium text-zinc-100 truncate">{b.name}</div>
                  <div className="text-[10px] font-mono-num text-zinc-500 truncate">{b.kind}</div>
                </button>
              ))}
            </div>
            <div className="flex gap-1.5 pt-1">
              <input
                value={customWebUrl}
                onChange={(e) => setCustomWebUrl(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && customWebUrl.trim()) {
                    void window.bubob?.openWebDrawerWindow(customWebUrl);
                    setCustomWebUrl('');
                  }
                }}
                placeholder="Open any URL in Web Drawer"
                className="flex-1 glass-input rounded-lg px-2.5 py-1.5 text-xs font-mono-num"
              />
              <button
                type="button"
                onClick={() => {
                  if (!customWebUrl.trim()) return;
                  void window.bubob?.openWebDrawerWindow(customWebUrl);
                  setCustomWebUrl('');
                }}
                className="px-3 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-medium"
              >
                Open
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
