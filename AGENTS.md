# Bubob — agent instructions

**Before doing anything, read [`context.md`](context.md), section 0 first.**

- The owner works on two laptops and usually writes in Bahasa Indonesia; reply in Bahasa Indonesia.
- When the owner says "pull", "pull dan sinkronisasi", "sync", "update" or "tarik", run the whole **Pull & Sync playbook in `context.md` §0.2** without asking for steps: protect local changes → stop Bubob processes → `git pull --rebase` → rebuild only what changed (desktop / win-helper / mobile) → work the **§0.4 pending-verification checklist** → start Bubob → commit + push fixes → report.
- Use `flutter --version` and `dotnet --list-sdks` to tell which laptop you are on (§0.1).
- After finishing any task: commit and push to `origin/main`. Never commit secrets, Supabase keys or URLs, `.env` or `*.apk`.
