# Bubob — agent instructions

**Before doing anything, read [`context.md`](context.md), section 0 first.**

- The owner works across **three machines** (Windows Main PC, Windows Secondary Laptop, and **Mac for Xcode/iOS build**) and usually writes in Bahasa Indonesia; reply in Bahasa Indonesia.
- Detect which machine you are on first (§0.1):
  - **macOS (`uname -s` == `Darwin`)** → **Mac Xcode Builder** (build, test, fix Swift errors, and deploy `ios/Bubob.xcodeproj` to the owner's **iPhone XS Max**; remember runtime server stays on the **Windows PC**, NOT the Mac!).
  - **Windows** → use `flutter --version` and `dotnet --list-sdks` to distinguish **Main Windows PC** vs **Secondary Windows Laptop**.
- When the owner says `"pull"`, `"pull dan sinkronisasi"`, `"sync"`, `"update"`, `"tarik"`, or `"eksekusi"`:
  - On **macOS**, run the entire **Mac Pull, Build & Deploy playbook in `context.md` §0.2b** automatically without asking for steps: protect local changes → `git pull --rebase origin main` → verify & test `ios/Bubob.xcodeproj` (`xcodebuild` / `ios/mac-sync-and-run.sh`) → fix any Swift compile/test issues → build & install to connected iPhone XS Max (or open Xcode if Apple ID Team isn't selected yet) → work **§0.5 pending-verification checklist** → commit + push fixes → report in Bahasa Indonesia.
  - On **Windows Main PC**, run the entire **Windows Pull & Sync playbook in `context.md` §0.2** without asking for steps.
- After finishing any task: commit and push to `origin/main`. Never commit secrets, Supabase keys or URLs, `.env` or `*.apk`.
