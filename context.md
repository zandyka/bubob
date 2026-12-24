# Bubob — Secondary Laptop Development Context (`context.md`)

> **Important Role Notice for AI Agents & Developers on This Machine:**
> This machine is a **secondary coding laptop** ("numpang coding"). The owner's **primary host PC**, **paired Android phone**, **Antigravity local memory (`~/.gemini/antigravity/`)**, and **runtime user data (`~/.bubob-widget/`)** live on the owner's main laptop.
>
> **Your focus on this laptop is strictly:**
> 1. **Updating & polishing UI** (Desktop Dynamic Island Notch, Standby Display, Floating Overlay, and Android Flutter Deck).
> 2. **Improving system reliability, performance, and code quality.**
> 3. **Adding new features** cleanly with tests and pushing back to `origin/main` so the owner can `git pull`, build, and run on their main laptop.
>
> **Do NOT do on this secondary laptop:**
> - Do NOT enable Windows Auto-Start (`HKCU\...\Run`), install Sunshine/Chrome Remote Desktop host services, or modify system startup on this machine.
> - Do NOT pair the owner's phone permanently to this laptop or commit any personal tokens, API keys, `.env`, or `*.apk` binaries.
> - Do NOT rename the product (name is **Bubob**) or remove existing features.

---

## 0. Multi-Machine Sync Protocol (READ FIRST, every session)

The owner works across **three machines** and usually talks in Bahasa Indonesia:
1. **Main Windows PC** — runs Bubob Desktop (`desktop/` + `win-helper/`), paired phone host, `~/.bubob-widget/` user data, Antigravity memory.
2. **Secondary Windows Laptop** — coding only (no Flutter / .NET SDK).
3. **Mac (Xcode Builder)** — used **strictly for developing, compiling, testing, signing, and installing** the native SwiftUI iOS companion app (`ios/Bubob.xcodeproj`) onto the owner's **iPhone XS Max**. Runtime connection is always **iPhone XS Max ↔ Main Windows PC** (local Wi-Fi `:47821` first, Supabase Relay E2E fallback) — **never** try to run `win-helper` or pair the iPhone to the Mac!

### 0.1 Which machine am I on?
- Run `uname -s` (macOS/Linux) or check OS:
  - **`Darwin` (macOS) → MAC XCODE BUILDER.** Verify `xcodebuild -version`. Follow **§0.2b** and **§0.5**.
- On Windows, run `flutter --version` and `dotnet --list-sdks`:
  - **Both work → MAIN Windows PC** (real builds, paired phone, `~/.bubob-widget/`). Follow **§0.2**.
  - **Either fails → SECONDARY Windows laptop**. Follow **§0.3**.

### 0.2b Owner says "pull", "pull dan sinkronisasi", "sync", "update", "tarik", or "eksekusi" on the MAC → do ALL of this, in order, without asking
1. **Protect local work.** Run `git status`. If there are uncommitted changes, commit (`wip(mac): ...`) or `git stash`; never `reset --hard`.
2. **Pull latest from Windows:** `git pull --rebase origin main`. Resolve any conflicts keeping both sides' features.
3. **Check what changed:** `git log --oneline ORIG_HEAD..HEAD` and `git diff --stat ORIG_HEAD HEAD`.
4. **Verify Xcode & Swift build + unit tests (`BubobTests`):**
   - Run `chmod +x ios/mac-sync-and-run.sh` (if needed) and run `./ios/mac-sync-and-run.sh test` — or directly run `xcodebuild -project ios/Bubob.xcodeproj -scheme Bubob -destination "<first available iOS Simulator>" test`.
   - **If there are ANY Swift compile errors, missing imports, iOS 16 API warnings, or failing `RelayInteropTests`**, fix them right away in `ios/Bubob/` and re-run until **0 errors & all tests PASS**.
   - Never hardcode the owner's Apple ID or Team ID into git commits if avoidable, OR if `DEVELOPMENT_TEAM` / `PRODUCT_BUNDLE_IDENTIFIER` is customized locally for signing, check whether the owner wants it kept in git or left local (`ios/README-MAC-SETUP.md`). Note: Mac Apple ID **can differ** from the iPhone XS Max Apple ID!
5. **Deploy to iPhone XS Max (if plugged in via USB):**
   - Check connected devices: `xcrun devicectl list devices` (Xcode 15+) or `xcrun xctrace list devices`.
   - If the iPhone XS Max is connected and a Signing Team is configured in Xcode:
     - Run `./ios/mac-sync-and-run.sh deploy` (builds `Bubob.app` for the connected iPhone UDID with `-allowProvisioningUpdates`, installs via `xcrun devicectl device install app`, and launches it!).
   - If Signing Team is empty (`DEVELOPMENT_TEAM = ""`) or provisioning requires 1-time Apple ID login:
     - Run `open ios/Bubob.xcodeproj` so Xcode opens immediately, and tell the owner the exact 2 clicks needed (*Target Bubob → Signing & Capabilities → select Team → Cmd+R*).
6. **Work the Mac checklist in §0.5** and tick off/remove verified items.
7. **Commit & push any Swift fixes** back to `origin/main` (`git add ios/ context.md; git commit -m "fix(ios): ..."; git pull --rebase origin main; git push origin main`). Never commit secrets, `.env`, or `DerivedData/`.
8. **Report to the owner in Bahasa Indonesia:** what commits came in from Windows, `xcodebuild` build & `RelayInteropTests` results, any Swift fixes made, whether the app was installed to iPhone XS Max (or ready in Xcode), and remind them to pair by scanning QR from **Bubob on Windows PC** (Control Center → Phone).

### 0.2 Owner says "pull", "pull dan sinkronisasi", "sync", "update" or "tarik" on the MAIN Windows PC → do ALL of this, in order, without asking
1. **Protect local work.** Run `git status`. If there are uncommitted changes, commit them (`wip(main-laptop): …`) or `git stash`; never `reset --hard`, never discard.
2. **Stop running Bubob processes** (they lock files): `Get-Process win-helper, electron -ErrorAction SilentlyContinue | Stop-Process -Force` (Bubob's own `electron.exe` only. VS Code is `Code.exe`, so it is safe).
3. **Pull:** `git pull --rebase origin main`. On conflicts, resolve them keeping both sides' features, then continue the rebase.
4. **See what came in:** `git log --oneline ORIG_HEAD..HEAD` and `git diff --stat ORIG_HEAD HEAD`. Rebuild **only** what changed:

   | Changed path | Run |
   |---|---|
   | `desktop/package.json` or `package-lock.json` | `npm --prefix desktop install` |
   | anything in `desktop/` | `npm --prefix desktop run typecheck`; `npm --prefix desktop test`; `npm --prefix desktop run build` |
   | anything in `win-helper/` | `dotnet build win-helper/WinHelper.csproj -c Release` (after step 2) |
   | `mobile/pubspec.yaml` / `pubspec.lock` | `cd mobile; flutter pub get` |
   | anything in `mobile/` | `cd mobile; flutter analyze; flutter test`; if the phone is plugged in (`flutter devices`), run `flutter run --release` or `flutter build apk --release` and then `flutter install` |
   | `supabase/*.sql` | Tell the owner to paste the new SQL into the Supabase SQL editor (Control Center → Phone → Relay → "Copy setup SQL"). Never run it yourself with a service key. |
5. **Work the checklist in 0.4** ("Pending verification on main laptop"). Fix what fails, especially small compile errors from code that could not be compiled on the secondary laptop (missing imports and similar). Tick off or delete the items you verified.
6. **Start Bubob** so the owner can try it: `Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue; npm --prefix desktop run dev` (or `npm --prefix desktop start` for a production run).
7. **Commit and push** any fixes and the updated checklist: `git pull --rebase origin main; git push origin main`.
8. **Report to the owner in Bahasa Indonesia:** what came in, what you built, test results (with real output on failure), what you fixed, and the short list of things the owner must try by hand (from 0.4).

### 0.3 Rules on the SECONDARY laptop
- After every finished task: commit and push to `origin/main` (fetch/rebase first). Commit messages without a BOM; never commit secrets, the owner's Supabase URL or keys, `.env` or `*.apk`.
- Flutter and C# cannot be compiled here. Keep logic in pure-Dart files (check them with `dart format` / `dart analyze`), always `import 'dart:typed_data';` where `Uint8List` is used, and **add every unverified change to 0.4** so the main laptop checks it.
- Visual checks on desktop: `electron . --gallery=<png>` (see gotcha 10).

### 0.4 Pending verification on main laptop
<!-- Secondary laptop appends; main laptop verifies, then deletes the line. Newest first. -->
- [ ] **2026-12-06 win-helper:** new RPCs `input.locks` (Caps Lock) and `audio.peak` (NAudio meter). `dotnet build` must pass. Toggle Caps Lock → notch shows a "Caps Lock ON/off" pill. Play music → the small notch equalizer bars follow the real sound and stop when music pauses.
- [ ] **2026-12-06 desktop glass themes:** Control Center → Notch → Theme. Try all 8 themes and Subtle/Medium/Vivid; Control Center, command bar (`Alt+Space`), standby and the opened notch card should recolor live.
- [ ] **2026-12-06 desktop App updates:** Control Center → PC tools → App updates → Check (needs winget / "App Installer"). The list shows version → available; Update / Update all work (winget may show its own UAC prompt).
- [ ] **2026-12-06 mobile (analyze + 41 tests already pass on the secondary laptop with a portable Flutter 3.41.9; still needs a real phone):**
  - Splash: no yellow underline; starts from the small dot even on a slow phone; tap skips.
  - Pulse home: Brief card (opens the recorder) and Monev card; Deck no longer has Brief.
  - Settings → Appearance: 8 glass themes, glass strength, "Match my PC". Text fields, sheets, onboarding and Deck follow the theme. Note: tapping a theme while "Match my PC" is on turns Match off (by design).
  - Header shows when the PC was last seen (relay).
  - Back button inside Files and Brief goes back one level instead of leaving the tab.
  - Android home-screen widget: `flutter build apk`, long-press the home screen → Widgets → Bubob (2x2). Check the Lock PC / Keep awake buttons are not cut off, each runs once (app closed and app in background), and the widget shows "Offline" after closing the app.

### 0.5 Pending verification on Mac (Xcode + iPhone XS Max)
<!-- Windows appends unverified Swift/iOS changes here; Mac agent verifies with xcodebuild + iPhone XS Max, then deletes verified lines. -->
- [ ] **2026-12-24 Pure SwiftUI iOS App (`ios/Bubob.xcodeproj`) — full build, unit tests & iPhone XS Max deploy:**
  - Verify clean compile (`xcodebuild ... build-for-testing` with 0 errors) on iOS 16+ target (`Bubob` + `BubobTests`). Fix any Swift 5/Xcode compiler warnings or type mismatches (written on Windows without `swiftc`).
  - Run `BubobTests` (`RelayInteropTests.swift`): must pass 100%, including decrypting the real Windows Desktop `ChaCha20-Poly1305 + RFC 1950 zlib` ciphertext vector, Smart Wi-Fi priority `PcProfile.prioritizedHosts`, `PcPortItem.parseList`, `QuickCommandAction.parseList`, `PrayerTimesState.parse`, and `MonevSchedule`.
  - Deploy to iPhone XS Max and verify against **Bubob on Windows PC**:
    1. **Smart Wi-Fi Priority:** On same Wi-Fi, connects via **Wi-Fi Lokal · <ms>** immediately (green dot, low latency). Turn off Wi-Fi (4G/5G) → switches instantly to **Relay Internet** (0ms wasted LAN probe). Turn Wi-Fi back on → auto-promotes back to **Wi-Fi Lokal** seamlessly (or 1-tap `Ke Wi-Fi`).
    2. **Previously broken features now working:** `Deck → Screen` live PC stream (`jpeg` frame + cursor dot + tap click), `Control → Privacy Blur` (`{ on: bool }`), `Control → Keep Awake` duration menu, `Control → Audio Output Switcher`, `Hub → Tools` (Ports + Quick Actions + Terminal + Color Picker).
    3. **Full feature parity:** Pulse (Jadwal Sholat, Antigravity 5h quota calibration, Monev + `Sudah absen hari ini`, Reminders, Active Downloads, Shutdown Timer), Control (Pomodoro + PC Timers Pause/Cancel + Power Scheduler), Deck (60Hz Trackpad, Keys, Live Mic Gain + Dikte/Tanya AI, Live Screen Quality), Hub (AI Console + Ask PC Screen Vision AI, Briefs + add action, Drop/Upload/Download/Screenshots + Remote PC File Explorer).

---

## 1. What Bubob Is

**Bubob** is a unified Windows Dynamic Island / Top-Edge Glass Notch widget + native Flutter Android companion app combining:
- **Core Coding & Remote Control (ex-Nexo):** Active IDE coding hours + 7-day chart + daily streak, AI token & USD cost tracker, synchronized Pomodoro, Spotify/SMTC media sync, File Drop & full Remote PC File Explorer (`C:`, `D:`, upload/download/mkdir), Monev Helper Chrome extension remote, Master & Per-App Volume Mixer, Brightness, Power actions + Scheduled Timer, full-page non-scrollable Trackpad, Quick Launch (including Antigravity).
- **Companion Avatar & AI Monitoring (TwoCode-inspired):** Interactive animated **Bubob Avatar** (6 moods: *focused, happy, curious, wink, in_love, dizzy* on 5x poke, natural blink, idle float, headphone music bob, speaking mouth waveform, switchable with custom logo), live local AI Agent watcher (Antigravity, Claude Code, Codex, Hermes) with completion chime, In-Island & Mobile Approvals (with 1-click Claude Code hook), **Ask About Your Screen** Vision AI (`Alt+Shift+B`), and **Antigravity 5-hour rolling quota tracking** (remaining `%`, tokens, reset countdown, manual calibration).
- **Notch Ecosystem (NotchPixel-inspired):** Synced Lyrics (LRCLIB), spinning vinyl, 3 visualizer styles, 5 progress styles, concave MacBook Notch vs Floating Island shapes, pointer-dwell hover delay, auto-retract / hidden-until-hover, Clipboard History + Snippets + OCR, File Shelf (drag-in, multi-select, OS drag-out, QR browser transfer), 18+ Widgets + Floating Desktop Overlay (`#overlay`), Global Mic Mute (`Ctrl+Alt+M`), Screenshot/Snip/Screen Recording/Color Picker, Reminders + Calendar ICS, Web Drawer, OBS indicator, Game Strip over fullscreen apps, loopback HTTP API (`POST /notify`, `POST /tile`).
- **Mobile Deck & Workflows:**
  - **5-way Deck (`Pad | Keys | Mic | Brief | Screen`):** Screen = live PC screen with touch control (`remote_screen_page.dart`). Non-scrollable precision Trackpad; Full Wireless Keyboard (live LCP diff, batch mode, latching modifiers, soft QWERTY + symbols + F1–F12); Live Phone-to-PC Mic Talk (Hold-to-Talk & Hands-Free PCM16 WebSocket streaming to PC speakers/VB-Cable + Voice-to-Text `id-ID`/`en-US`); **Office Brief / Meeting Recorder** (Live Speech + Audio WAV upload → editable Transcript Notepad → Auto Summary & Action Plan enriched with **Antigravity local memory** `~/.gemini/antigravity/brain/*/*.md` → synced Markdown export in `~/Documents/Bubob Notes/`).
  - **2-Way Instant Screenshot Sync:** Android MediaStore screenshot auto-watcher & manual send → pops thumbnail toast on Desktop Notch + auto-copies to Windows Clipboard (`Ctrl+V` ready); Laptop `Win+Shift+S` / `PrtSc` / `Shot` → auto-syncs to Phone `Drop → SS` gallery with 1-tap Save to Gallery.
  - **Bubob Full-Screen Standby Display (`#standby`, `Ctrl+Alt+L` or toggle from Phone):** Full-screen optical smoked-glass ambient screen with giant animated Bubob Avatar, clock, media + lyrics, Antigravity quota, coding/PC stats, and latest brief.
  - **Remote Lock-Screen Unlock Launcher:** 1-tap `Unlock PC` on Phone wakes the PC monitor (`wake_screen`) and launches Chrome Remote Desktop or Moonlight (Windows Service mode).

---

## 2. Repository Map

```text
.
├── desktop/                          # Electron + React + TypeScript + Tailwind v4 + Vitest
│   ├── shared/types.ts               # Shared TypeScript contracts (HubSnapshot, AppSettings, etc.)
│   ├── electron/
│   │   ├── main.ts                   # Electron windows (Notch, #overlay, #standby), IPC, poll loops, tray
│   │   ├── preload.ts                # Sandboxed contextBridge (window.bubob)
│   │   ├── server/
│   │   │   ├── apiServer.ts          # Express REST + WebSocket server (:47821) for Android & Monev
│   │   │   └── auth.ts               # 6-digit PIN pairing & SHA-256 bearer token auth
│   │   └── services/
│   │       ├── aiTokenTracker.ts     # AI logs + Antigravity 5h rolling quota & calibration
│   │       ├── antigravityMemoryService.ts # Local ~/.gemini/antigravity/brain/*.md memory indexer
│   │       ├── meetingService.ts     # Brief recorder, AI/local summarizer & Markdown notepad export
│   │       ├── screenshotSyncService.ts # 2-way screenshot dedupe & sync service
│   │       ├── agentMonitorService.ts / agentApprovalService.ts
│   │       ├── codingTracker.ts / pomodoroService.ts / lyricsService.ts
│   │       ├── clipboardService.ts / fileTransferService.ts / fileExplorerService.ts
│   │       ├── widgetDataService.ts / notificationService.ts / monevBridgeService.ts
│   │       ├── screenChatService.ts / shutdownTimer.ts / autoStartService.ts
│   │       └── winHelperBridge.ts / storage.ts
│   ├── shared/hud.ts                 # Pure HUD change detectors (volume / brightness / battery)
│   ├── src/
│   │   ├── main.tsx                  # Routes #overlay, #standby, #control[/section], #gallery, default Notch
│   │   ├── index.css                 # Notch materials, face motion, Control Center tokens, reduced-motion
│   │   ├── App.tsx                   # Notch state machine: sleep/idle/activity/HUD/banner/expanded/game
│   │   ├── notch/                    # NotchFace (Bubob's eyes), activity.ts (priority + moods), NotchViews
│   │   ├── control/                  # Tray Control Center: ControlCenterApp, Overview, NotchSection, ui kit
│   │   ├── dev/DesignGallery.tsx     # Every notch state with mock data (`electron . --gallery=out.png`)
│   │   └── components/               # BubobAvatar, BrandLogo, StandbyLockScreenApp, DesktopOverlayApp,
│   │                                 # MediaCard, CodingCard, AiTokenCard, AgentLiveCard, PomodoroBar,
│   │                                 # MeetingsPanel, WidgetsPanel, ClipboardPanel, ShelfPanel, ToolsPanel,
│   │                                 # AskScreenPanel, PairingPanel, SettingsPanel
│   └── tests/                        # Vitest unit & integration suites
├── win-helper/                       # .NET 9 Windows native JSON-RPC bridge (net9.0-windows10.0.19041.0)
│   ├── Program.cs                    # Concurrent stdin/stdout JSON-RPC dispatcher
│   └── Services/                     # AudioService, VoicePlaybackService, MediaSessionService,
│                                     # SystemControlService, PowerService, InputService, TelemetryService,
│                                     # DisplayService, CaptureService, ScreenshotService, WindowTrackerService
├── mobile/                           # Flutter Android Companion App (Dart 3.11 / Flutter 3.41+)
│   ├── android/app/src/main/
│   │   ├── AndroidManifest.xml       # Permissions (MIC, CAMERA, READ_MEDIA_IMAGES) + <queries>
│   │   └── kotlin/com/nexo/nexo_remote/MainActivity.kt
│   │                                 # Native PCM16 mic stream, WAV brief recorder, SpeechRecognizer,
│   │                                 # MediaStore screenshot watcher & gallery saver, external app launcher
│   ├── lib/                          # (Dec 2026 overhaul — see mobile/README.md)
│   │   ├── main.dart                 # runs BubobApp
│   │   ├── app/                      # app root + gate, home_shell (floating dock), theme tokens, prefs, connection chip
│   │   ├── core/                     # models/hub_models.dart, services/ (RemoteController, PhoneMicService), relay/
│   │   ├── ui/                       # shared kit: page, section, group rows, pills, sheets, toasts, empty/skeleton, Bubob face
│   │   ├── features/                 # onboarding, pulse, control, deck, files, more, agents, launch, monev,
│   │   │                             # briefs, timers, tools (ports + quick actions), settings, screen (live PC)
│   │   └── (legacy paths below were moved into the folders above)
│   │   ├── theme/nexo_theme.dart     # Unified Optical Smoked Glass palette + BubobGlassSurface
│   │   ├── models/hub_models.dart    # HubSnapshot & all sub-models
│   │   ├── services/                 # remote_controller.dart, phone_mic_service.dart
│   │   ├── screens/                  # home_shell (notch header + floating dock), pairing_screen,
│   │   │                             # dashboard_tab (Pulse hero), controls_tab, input_screen_tab, drop_tab, shortcuts_tab
│   │   └── widgets/                  # bubob_face (eyes + BubobNotchPill + moodForHub), motion_logo,
│   │                                 # now_playing_strip, brief_recorder_view
│   └── test/widget_test.dart
├── Start-Bubob.vbs                   # Silent desktop launcher (for owner's main PC)
└── package.json                      # Root scripts
```

---

## 3. Design System & Motion Rules (Strict — Do Not Regress to AI Slop)

- **Aesthetic Direction:** *Tactile, quiet, optical* — neutral obsidian-graphite smoked glass (`#09090B` bg, `#121214` surface, `#1A1A1E` raised), `1px` top specular glass highlights, hairline borders (`rgba(255,255,255,0.08–0.13)`).
- **Color Discipline:**
  - **Single warm accent (palette-switchable, see 3b):** default Warm Tungsten `#F97316` (`orange-500` / `orange-400`) used sparingly ONLY for live active states, progress, and selection.
  - **Primary buttons:** Off-white `#F4F4F5` (`zinc-100`) with dark text `#09090B` (`zinc-950`).
  - **Semantic colors:** Emerald `#22C55E` (connected/completed), Red `#EF4444` (danger/mute/recording).
  - **BANNED:** No `#38BDF8` ice-cyan slop, no navy-slate (`#0E1118` / `#161B26`), no purple gradients, no emojis in UI, no ALL-CAPS wide-tracked eyebrow labels, no `transition-all`.
- **Electron Windows Glass Rule:** Chromium `backdrop-filter` on transparent Electron windows cannot blur desktop apps behind the window. Always keep `.glass-shell` dense (`94–95%` opacity graphite) with specular rim shadows, and use an internal blurred ambient layer (e.g., blurred album art) so inner `.glass-card` children refract real blur cleanly.
- **Icon-First Desktop UI:** Keep the Desktop Notch dock icon-only (with tooltips), avoid verbose filler text/subtitles, and prefer icon + tabular monospace figures (`font-mono-num`).
- **Keep All Motions Smooth (60fps):** Preserve `.glass-shell` spring morph transitions (`width`, `max-height`, `border-radius`, `transform` with `cubic-bezier(0.22, 1, 0.36, 1)`), `.notch-ear` transitions, `.panel-enter` tab glides, `BubobAvatar` organic float/blink/music-bob/dizzy/morph-pop, and `BrandLogo` orbital rotation.

### 3a. Notch = Bubob's Face (Droppy / NotchPixel-inspired)
- **The notch is minimal and cute.** Pure-black `obsidian` pill (default) hanging from the top edge with concave ears; Bubob's two pill eyes live on it (`NotchFace`) — they blink on a random rhythm, glance toward the cursor anywhere on screen (`bubob:cursor:offset`), and morph per mood (neutral, happy, focused, curious, wink, in_love, dizzy, sleepy, alert).
- **States** (`App.tsx`): `sleep` (auto-retract = Bubob falls asleep) → `idle` → `activity` (ears beside the eyes: music, agent, timer, call, recording, event, shutdown) → `hud` (volume / brightness / battery / mic, 1.7s) → `banner` (approval, file, screenshot, reminder) → `expanded` (hover-dwell or click: Home / Shelf / Clipboard / Ask). Height morphs to the *measured* content height.
- **Advanced stuff never lives in the notch.** Settings, pairing, tools, widgets, briefs, clipboard history, AI stats → **tray Control Center** (`#control`, left-click tray icon, or the gear in the open notch). Right-click tray = quick menu.
- **Modules ("Droplets")**: `AppSettings.notchModules` lets the owner switch off hover-to-open, live activities, eye tracking, upcoming events, shelf, clipboard strip, glances, and each HUD. Edit in Control Center → Notch.
- **Mobile mirrors it:** `BubobFace` / `BubobNotchPill` (Flutter `CustomPainter`), black hero card on Pulse, floating pill dock.

### 3b. Fonts, Palettes & Personalization (owner-requested, supersedes "single orange accent")
- **Fonts:** Nunito (UI, bundled via `@fontsource-variable/nunito`) + Fraunces with `SOFT 100` (`.font-display`, clocks and titles). `.font-mono-num` is Nunito with tabular figures — no monospace "tech" look. Real code/tool calls only: `.font-code`. Mobile bundles the same families in `mobile/assets/fonts/`.
- **Accent palettes:** `appearance.accent` (Tungsten default, Coral, Sakura, Honey, Matcha, Lagoon, Lilac, Mono). Implemented by remapping Tailwind's `--color-orange-*` variables under `[data-accent=…]`, so **always use `orange-*` utilities or `var(--color-orange-500)` for accent — never hardcode `#f97316`.** Eye color via `var(--eye)`.
- **Bubob options:** eye shape (pill / round / pixel), eye color, notch size (CSS `zoom`), personality (idle antics), standby clock style, night dim, pixel shift. All in Control Center → Notch.

### 3c. AI Console, Monev, Screen Remote
- **AI console** (notch tab + Control Center → AI agents): live feed parsed from the latest Claude Code / Codex / Antigravity / Hermes transcript (`shared/agentLog.ts`), and headless runs via `AgentRunnerService` (`claude -p --output-format stream-json`, `codex exec -`, `gemini`). **Prompts go through stdin, never the command line.** Runs only inside `settings.agentWorkspaces`; phone prompts need `allowPhoneAgentPrompts` (off by default). REST `POST /api/agents/run|stop`, WS `agent_runs`, `agent_feed`.
- **Monev:** notch strip + live activity after the reminder time + Control Center → Monev (all Monev Helper commands; IPC `bubob:monev:command`).
- **PC → phone screen:** WS `screen_start {fps,maxWidth,quality}` / `screen_stop` → `screen_frame {jpeg,w,h,seq,cx,cy}`; `pointer_abs {x,y,action}` uses win-helper `input.mouse.setpos` (falls back to relative moves on older helpers).
- **Connect from anywhere — Bubob Relay v1 (replaces Tailscale; idea from Zenith Pocket):** phone and PC meet on the owner's own Supabase project (free tier). The PC's existing protocol is tunneled: `{k:'ws'}` frames and JSON `{k:'http'}` REST calls, plus `hello` presence, `pair` over relay, and batched `events` back. Sealing = zlib → ChaCha20-Poly1305 (12-byte nonce, AAD `bubob-relay/v1/aad/<purpose>`), base64(nonce‖ct‖tag); channel/box names are SHA-256 derivations of a 32-byte pairId that only travels in the QR (`relay:{u,a,p,k}`). Code: `desktop/electron/services/relay/*` (TS), `mobile/lib/services/relay/*` (Dart), setup SQL `RELAY_SETUP_SQL` (Postgres, `bubob_put`/`bubob_get` security-definer RPCs, RLS on, no policies). Quota care: PC sends only while a phone said hello in the last 60s, batches events, caps frames at 220 KB, clamps relay screen streaming to 3 fps, refuses live voice and uploads. Never accept the `service_role` key. Tailscale/tunnel hosts still work and are tried first.
- **Relay keys:** both Supabase **publishable** keys (`sb_publishable_…`, verified against a live project for RPC + Realtime) and legacy anon JWTs work; `sb_secret_…` / service_role are refused. Setup SQL lives in `supabase/bubob_relay.sql` (kept identical to `RELAY_SETUP_SQL` by a test).
- **Windows toolkit (Zenith features, Windows-native, all on-demand):**
  - **Command bar** `Alt+Space` (`#command`, lazy hidden window): Start-menu apps (cached index), Bubob + Windows actions (dark mode toggle via registry, show desktop, snip, lock, sleep*, empty Recycle Bin*, Task Manager, Downloads, Bluetooth, night light), safe calculator (no eval), `timer 10 tea`, `kill 3000`*, `tr …` translate (uses the Ask Bubob AI key), `ask …` (default agent run), URLs, web search, snippets (pasted into the previous app) and clipboard search. *= Enter twice.
  - **Paste as plain text** `Ctrl+Alt+V`, **URL cleaner** (strips utm_/fbclid/si… from copied links, toggle), **Privacy curtain** `Ctrl+Alt+P` (all displays), **multiple timers** (one setTimeout, notch live activity), **download activity** (fs.watch on Downloads + finished notice), **Ports & processes** (netstat/tasklist on demand, stop with confirm; refuses system PIDs and Bubob).
  - Control Center → **PC tools**; phone contract: WS `timer_start|timer_pause|timer_cancel|privacy_blur|keep_awake`, REST `GET /api/ports`, `POST /api/ports/kill`, `GET /api/command/actions`, `POST /api/command/run`; snapshot `timers`, `downloads`, `privacyBlur`.
- **Prayer times (Zenith idea):** computed offline (`shared/prayerTimes.ts`, PrayTimes astronomy, Kemenag 20°/18° + 2 min ihtiyat — within 1 min of Kemenag's published Jakarta schedule), following the weather city; notch live activity 10 min before, notifications at lead time and on time.
- **Keep Awake (Zenith idea):** Electron `powerSaveBlocker` with optional end time; notch Coffee button, tray checkbox, phone WS `keep_awake {minutes|null}`.
- **Glass themes:** `appearance.theme` (`obsidian|aurora|sunset|ocean|forest|sakura|lavender|graphite`) + `appearance.glassStrength` (`subtle|medium|vivid`). One table in `desktop/shared/themes.ts` (dark base, 3 light blobs, matching accent); the phone mirrors it, so keep both in sync. Renderer sets CSS vars `--theme-bg`, `--blob-a/b/c`, `--glass-*`; use classes `.theme-backdrop`, `.glass-panel`, `.glass-soft`. Blur only happens over our own blobs inside a window; the notch stays bezel-black (`.notch-theme-glow` tints the opened card with gradients, no GPU blur).
- **App updates (winget):** Control Center → PC tools → App updates; `WingetService` parses `winget upgrade`, upgrades by exact safe id (`isSafeWingetId`) or `--all`. On demand only.
- **Caps Lock HUD + live music bars:** win-helper `input.locks` (GetKeyState) polled every 450 ms → HUD kind `capslock`; `audio.peak` (NAudio peak meter, cached device) polled at 10 Hz **only while music plays and the notch is visible**, sent on `bubob:audio-level` straight to the notch window (never the snapshot). `EqBars` writes transforms to the DOM directly, so no React re-render.
- **Phone → PC:** launches scrcpy (`--tcpip=<phone IP>` or USB) from Control Center → Phone; path configurable (`scrcpyPath`).

---

## 4. Technical Gotchas & Guardrails

1. **PowerShell 5.1 (Windows):** Never use `&&` or `||` in PowerShell 5.1 commands; use `;` and check `$LASTEXITCODE`.
2. **Electron Sandboxed Preload (`preload.ts`):** Do NOT use Node `Buffer` in `preload.ts`; use `Uint8Array`.
3. **Electron Tray / Drag Icons on Windows:** `nativeImage.createFromDataURL('data:image/svg+xml...')` returns `0x0` on Windows; keep the PNG encoder (`encodeRgbaPng`) in `main.ts`.
4. **`win-helper.exe` File Lock:** Stop running `win-helper.exe` / `electron.exe` before running `dotnet build win-helper/WinHelper.csproj -c Release`.
5. **Flutter `file_picker` v13+:** Uses static `FilePicker.pickFiles()` (not `FilePicker.platform.pickFiles()`).
6. **Dart 3.11+ Lint (`use_null_aware_elements`):** Use `'key': ?value` in map literals instead of `if (value != null) 'key': value`.
7. **Mobile Trackpad:** Keep Trackpad (`Pad` mode in `InputScreenTab`) 100% non-scrollable so cursor dragging never triggers a parent scroll view.
8. **Windows Lock Screen Security Boundary:** Never attempt to bypass `Winlogon` authentication or store plaintext Windows passwords. Use Bubob Standby Display (`#standby`) for custom ambient UI and sanctioned remote services (Chrome Remote Desktop / Moonlight+Sunshine) for OS unlock.
9. **`ELECTRON_RUN_AS_NODE`:** VS Code / Claude Code terminals set it, which makes `electron .` run as plain Node (`app` is undefined). Clear it first: `Remove-Item Env:ELECTRON_RUN_AS_NODE; .\node_modules\electron\dist\electron.exe .`
10. **Design review without win-helper:** `electron . --gallery=C:\path\gallery.png` renders every notch state offscreen with mock data (no API server, no firewall prompt) into `gallery-1.png`, `gallery-2.png`, … `electron . --control=notch` opens the Control Center on a section.
12. **Flutter splash / any Text outside a Scaffold** must sit under `Material` (or a `DefaultTextStyle`), otherwise Flutter draws a yellow double underline. Animations that must show every phase on low-end phones use a frame clock (`advanceIntroClock`) instead of wall-clock time.
11. **Screen recording** runs in the notch renderer (MediaRecorder). Other windows toggle it via `bubob:recording:toggle`; state comes back in `snapshot.recording`.

---

## 5. Dev, Verification & Sync Workflow (see also section 0)

### First-Time Setup After `git clone`
```powershell
git clone https://github.com/zandyka/bubob.git
cd bubob
npm --prefix desktop install
dotnet build win-helper/WinHelper.csproj -c Release
cd mobile; flutter pub get; cd ..
```

### Verification Commands (Run Before Every Push)
```powershell
# Desktop (TypeScript, Vitest, Electron + Vite build)
npm --prefix desktop run typecheck
npm --prefix desktop test
npm --prefix desktop run build

# Windows Helper (only if C# files changed)
dotnet build win-helper/WinHelper.csproj -c Release

# Android Flutter (only if mobile/ files changed)
cd mobile
flutter analyze
flutter test
# Optional: flutter build apk --release
```

### Push Changes Back for Owner's Main Laptop
```powershell
git status
git add .
git commit -m "feat/fix/ui: concise summary"
git push origin main
```
