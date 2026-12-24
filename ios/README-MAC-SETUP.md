# Bubob iOS (Pure SwiftUI) — Panduan Setup di Mac untuk iPhone XS Max

Aplikasi ini adalah companion **native SwiftUI** untuk **Bubob di Windows**.
- **Tanpa Flutter SDK**, **tanpa CocoaPods**, **tanpa dependency eksternal** — cukup **Xcode** di Mac!
- **Mac hanya dipakai untuk build & sign ke iPhone.** Setelah terinstall di iPhone XS Max, iPhone langsung terhubung ke **PC Windows** lewat:
  1. **Wi-Fi lokal** (`http://<ip-windows>:47821`) saat 1 jaringan — ultra cepat (Live Mic, Trackpad, Upload Foto, Live Screen).
  2. **Internet Relay E2E (Supabase)** otomatis aktif dalam ~2,5 detik saat beda jaringan (4G/5G / Wi-Fi lain).

---

## 1. Tarik Repo di Mac

Buka Terminal di Mac:

```bash
git clone https://github.com/zandyka/bubob.git
cd bubob
```
*(Kalau sudah pernah clone, cukup `git pull origin main`.)*

---

## 2. Buka Project di Xcode

```bash
open ios/Bubob.xcodeproj
```

Atau klik ganda file `ios/Bubob.xcodeproj` di Finder.

---

## 3. Atur Signing (Boleh Pakai Apple ID Mac yang Berbeda!)

Apple ID di Mac **tidak harus sama** dengan Apple ID di iPhone XS Max:

1. Di panel kiri Xcode, klik ikon biru **Bubob** (paling atas).
2. Pilih Target **Bubob** → buka tab **Signing & Capabilities**.
3. Centang **Automatically manage signing**.
4. Di dropdown **Team**, pilih akun Apple ID yang login di Xcode Mac *(jika belum ada, klik **Add an Account...** dan login dengan Apple ID Mac)*.
5. Jika muncul error *"Bundle Identifier is not available"*, ubah **Bundle Identifier** menjadi unik, misalnya:
   `com.namakamu.bubob`

---

## 4. Siapkan iPhone XS Max & Jalankan

1. Colokkan **iPhone XS Max** ke Mac via kabel Lightning → klik **Trust** di iPhone jika diminta.
2. Aktifkan **Developer Mode** di iPhone (wajib untuk iOS 16+):
   - Buka **Settings → Privacy & Security → Developer Mode** → nyalakan → restart iPhone.
3. Di toolbar atas Xcode, pilih target device **iPhone XS Max** kamu.
4. Tekan tombol **Play (▶)** atau `Cmd + R`.
5. Saat pertama kali dibuka di iPhone, jika muncul *"Untrusted Developer"*:
   - Buka **Settings → General → VPN & Device Management** → ketuk Apple ID developer dari Mac → tekan **Trust**.

> **Catatan Free Apple ID:** Aplikasi yang di-sign dengan Apple ID gratis berlaku **7 hari**; setelah 7 hari tinggal colok ke Mac dan tekan `Cmd + R` (tanpa hapus app — data pairing tetap tersimpan).

---

## 5. Verifikasi Crypto Interop (Opsional, 2 Detik)

Tekan `Cmd + U` di Xcode untuk menjalankan `BubobTests` (`RelayInteropTests.swift`).
Test ini mendekripsi payload asli yang dienkripsi oleh **Bubob Windows Desktop** (`ChaCha20-Poly1305` + `RFC 1950 zlib`) untuk memastikan 100% kompatibel dengan Supabase Relay Windows kamu.

---

## 6. Pairing iPhone XS Max ke PC Windows

1. Pastikan **Bubob** sedang berjalan di PC Windows kamu (`Start-Bubob.vbs`).
2. Di PC Windows, buka **Notch → Control Center → Phone** hingga tampil **QR Code** (+ PIN 6 digit).
3. Di iPhone XS Max, buka aplikasi **Bubob** → ketuk **Scan QR dari Windows** → arahkan kamera ke layar PC Windows.
4. Izinkan akses **Local Network** dan **Camera** saat iOS meminta.
5. Selesai! iPhone langsung tersambung ke PC Windows (dan konfigurasi Supabase Relay otomatis ikut tersimpan untuk koneksi beda jaringan).
