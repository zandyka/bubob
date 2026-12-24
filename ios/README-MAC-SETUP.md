# Bubob iOS (Pure SwiftUI) — Panduan Setup & Agent Handoff di Mac

Aplikasi ini adalah companion **native SwiftUI** untuk **Bubob di Windows**.
- **Tanpa Flutter SDK**, **tanpa CocoaPods**, **tanpa dependency eksternal** — cukup **Xcode** di Mac!
- **Mac hanya dipakai untuk build, test & sign ke iPhone XS Max.** Setelah terinstall, iPhone langsung terhubung ke **PC Windows** dengan **Smart Wi-Fi Priority**:
  1. **Wi-Fi Lokal (`<20ms`)** selalu diutamakan saat 1 jaringan Wi-Fi (dengan `NWPathMonitor` — otomatis promosi balik ke Wi-Fi Lokal begitu nyambung Wi-Fi rumah).
  2. **Supabase Relay E2E** aktif seketika (`0ms` delay) saat pindah ke jaringan seluler 4G/5G atau Wi-Fi luar.

---

## Cara Paling Cepat (Pakai AI Agent di Mac)

Repo ini sudah membawa instruksi otomatis di [`AGENTS.md`](../AGENTS.md), [`GEMINI.md`](../GEMINI.md), dan [`context.md`](../context.md) (§0.2b & §0.5).

Di Mac, cukup buka repo ini di IDE / AI Agent kamu lalu ketik:
> **`pull dan sinkronisasi terus eksekusi`**

AI Agent di Mac akan otomatis:
1. Mendeteksi bahwa ia berjalan di **macOS** (`Darwin` + Xcode).
2. `git pull --rebase origin main`.
3. Menjalankan compile + unit test `BubobTests` via `./ios/mac-sync-and-run.sh test` (dan langsung memperbaiki bila ada warning/error Swift kecil dari Windows).
4. Mendeteksi **iPhone XS Max** yang tercolok USB, lalu langsung build & install via `./ios/mac-sync-and-run.sh deploy` (atau membuka `ios/Bubob.xcodeproj` di Xcode bila Apple ID Team belum dipilih).
5. Commit & push balik bila ada perbaikan Swift ke `origin/main`.

---

## Cara Manual di Mac (Terminal / Xcode)

### 1. Tarik Repo Terbaru
```bash
git clone https://github.com/zandyka/bubob.git
cd bubob
# atau jika sudah clone:
git pull --rebase origin main
```

### 2. Test Compile & Crypto Interop (Opsional)
```bash
chmod +x ios/mac-sync-and-run.sh
./ios/mac-sync-and-run.sh test
```
Test `RelayInteropTests` mendekripsi payload asli dari **Bubob Windows Desktop** (`ChaCha20-Poly1305` + `RFC 1950 zlib`) serta memverifikasi logika **Smart Wi-Fi Priority**.

### 3. Atur Signing di Xcode (Boleh Pakai Apple ID Mac yang Berbeda!)
```bash
open ios/Bubob.xcodeproj
```
1. Klik proyek biru **Bubob** (kiri atas) → Target **Bubob** → tab **Signing & Capabilities**.
2. Centang **Automatically manage signing**.
3. Di **Team**, pilih Apple ID yang login di Xcode Mac *(tidak harus sama dengan Apple ID di iPhone XS Max!)*.
4. Jika muncul *"Bundle Identifier is not available"*, ubah ke misal `com.namakamu.bubob`.

### 4. Jalankan ke iPhone XS Max
1. Colokkan **iPhone XS Max** via kabel Lightning → ketuk **Trust** di iPhone.
2. Aktifkan **Developer Mode** di iPhone: **Settings → Privacy & Security → Developer Mode** → nyalakan → restart.
3. Pilih **iPhone XS Max** di toolbar atas Xcode → tekan **Play (▶)** (`Cmd + R`), atau dari Terminal:
   ```bash
   ./ios/mac-sync-and-run.sh deploy
   ```
4. Jika pertama kali muncul *"Untrusted Developer"*:
   - **Settings → General → VPN & Device Management** → pilih akun Apple ID Mac → ketuk **Trust**.

### 5. Pairing iPhone XS Max ke PC Windows
1. Pastikan **Bubob** jalan di **PC Windows** (`Start-Bubob.vbs`).
2. Di PC Windows, buka **Control Center → Phone** hingga tampil **QR Code**.
3. Di iPhone XS Max, buka **Bubob → Scan QR Code dari PC Windows**.
4. **Wajib izinkan** popup **Local Network** & **Camera** agar koneksi **Wi-Fi Lokal** langsung bekerja cepat tanpa jatuh ke Relay!
