# Lilibrowser

Browser desktop untuk membuka aplikasi lokal, membaca dokumentasi, dan menginspeksi halaman dalam sesi sementara.

## Aplikasi desktop portabel

Untuk membuat paket, jalankan perintah berikut di sistem operasi target dengan Node.js 22.12 atau lebih baru.

```sh
npm ci
npm run package
```

Hasil build ada di `dist/Lilibrowser-<platform>-<arsitektur>/`.

| Sistem | Cara membuka paket |
| --- | --- |
| Windows | Buka `Lilibrowser.exe` dan simpan bersama file lainnya di folder paket. |
| macOS | Buka `Lilibrowser.app` seperti aplikasi desktop biasa. |
| Linux | Jalankan file `Lilibrowser` dari folder paket. Desktop perlu mendukung sandbox Chromium. |

Paket membawa Electron dan Chromium. Pengguna yang menerima paket lengkap bisa membukanya tanpa Node.js, npm, atau Google Chrome. Build ini membuat paket portabel untuk pengujian. Installer serta penandatanganan dan notarization untuk distribusi publik belum tersedia.

## Menjalankan untuk pengembangan

Butuh Node.js 22.12+ dan desktop yang mendukung sandbox Chromium.

```sh
npm ci
npm start
```

Di macOS, jalankan **Lilibrowser.app** dari hasil `npm run package` agar Dock menampilkan nama **Lilibrowser**. Saat menjalankan `npm start`, Dock membaca nama dari bundle pengembangan Electron.

Electron mengunduh runtime resmi saat pertama kali dipanggil. Pada Linux, gunakan konfigurasi sandbox Chromium yang didukung oleh distribusi. Jika sandbox gagal diinisialisasi, selesaikan prasyarat OS sebelum membuka situs.

- Ketik alamat seperti `localhost:3000` atau `localhost:5173` langsung di bilah alamat. Untuk server di perangkat lain, ketik alamat lengkap seperti `http://192.168.1.10:3000`. Untuk nama domain biasa tanpa skema, Lilibrowser mencoba HTTPS.
- Pilih **Commands → Open DevTools** atau tekan **F12** pada tab berisi halaman untuk membuka atau menutup Chromium DevTools di panel kanan. Klik kanan halaman lalu pilih **Inspect element** untuk menyorot elemen. Geser pembatas panel atau fokuskan pembatas dan gunakan tombol panah. Panel menutup saat pindah tab atau workspace.
- Pilih **Commands → Open Split View** untuk menampilkan dua tab di workspace yang sama. Jika baru ada satu tab, Lilibrowser membuat tab kosong di pane kanan. Klik judul pane untuk memilih target bilah alamat dan DevTools. Memilih tab lain mengganti isi pane aktif. Pilih **Commands → Exit Split View** untuk kembali ke satu pane tanpa menutup tab.
- Pilih **Commands → Responsive Mode** untuk menguji viewport per tab. Pilih preset atau masukkan lebar dan tinggi, lalu klik **Apply**. Gunakan **Rotate** untuk menukar dimensinya. Pratinjau menyesuaikan ruang yang tersedia dan tetap memakai ukuran CSS yang dipilih.
- Ketik kata kunci di bilah alamat untuk mencari di web lewat Google. Untuk mencari teks di halaman aktif, pilih **Commands → Find in Page** atau tekan **Ctrl/⌘+F**. Gunakan **Enter** untuk hasil berikutnya, **Shift+Enter** untuk sebelumnya, dan **Esc** untuk menutup.
- **Ctrl/⌘+L** memilih alamat, **Ctrl/⌘+T** membuat tab, dan **Ctrl/⌘+W** menutup tab.
- Klik nama workspace di sebelah **Commands** untuk membuka **Workspace Settings** di panel kanan. Pilih **New workspace** untuk memulai sesi yang terisolasi. Pilih workspace dari daftar di menu yang sama, atau pilih **Rename workspace** untuk mengubah nama workspace aktif. Gunakan **Background** untuk memilih warna tab baru dan bilah bawah workspace. Nama dan warna berlaku selama workspace masih terbuka. Maksimal sepuluh workspace sementara dengan 12 tab per workspace. Klik nama workspace di title bar untuk berpindah, atau tekan **Ctrl/⌘+Shift+1–9**. Gunakan **Ctrl/⌘+Shift+0** untuk workspace ke-10.
- **Commands → Workspace Settings → Clear site data** menampilkan origin untuk dikonfirmasi, lalu membersihkan penyimpanan situs dan memuat ulang tab aktif. Cookie mengikuti cakupan domain Chromium, termasuk cookie yang dipakai bersama oleh beberapa port atau subdomain. Tab yang pernah memuat origin tersebut, termasuk di iframe, dibuat ulang saat dipilih kembali. Riwayat navigasi dan penyimpanan sementara per tab dimulai ulang untuk tab yang dibuat ulang.
- Klik kanan link lalu pilih **Open Link in New Tab**, klik tengah, atau gunakan **Ctrl+klik** (⌘+klik di macOS) untuk membuka tab latar belakang.
- Unduhan dari halaman aktif membuka dialog simpan. Pilih lokasi file atau batalkan. Mengakhiri workspace membatalkan unduhan yang belum selesai. File yang sudah disimpan tetap ada di lokasi pilihanmu. Buka **Commands → Downloads** untuk memantau progres, membatalkan unduhan, atau memperlihatkan file yang selesai di folder. Daftarnya hanya berlaku selama workspace dibuka.
- **Commands → Workspace Settings → End workspace** menutup tab dan menghapus data workspace aktif. Workspace lain tetap tersedia.

## Izin kamera dan mikrofon

Situs HTTPS dan localhost bisa meminta kamera atau mikrofon dari halaman utama. Dialog menampilkan alamat situs dan perangkat yang diminta. Pilihan berlaku untuk origin tersebut di workspace privat yang aktif. Izin sistem operasi tetap berlaku.

Pilih **Commands → Reset Camera & Microphone Permissions** untuk mencabut pilihan situs aktif dan menghentikan capture. Halaman situs yang sedang dibuka dimuat ulang.

## Project Presets dan Command Palette

Tekan **Ctrl/⌘+K** atau klik **Commands** untuk mencari tool, mengaktifkan Split View, atau pindah workspace. Pilih **New project preset**, masukkan nama dan URL, lalu simpan. Centang **Split View** untuk membuka dua URL pertama berdampingan. Untuk mengubah atau menghapus preset, cari **Edit** diikuti nama preset.

Memilih preset membuka workspace privat baru. Preset hanya menyimpan nama, URL yang kamu masukkan, dan pilihan Split View di komputer ini. Cookie, penyimpanan situs, dan riwayat tab tidak ikut disimpan. Tab lain dimuat saat dipilih.

## Tools lokal

Pilih **Commands → Open Tools** untuk membuka panel kanan di samping halaman aktif. Geser pembatas untuk menyesuaikan lebarnya. Klik **×** pada judul panel untuk menutup. DevTools dan Tools bergantian memakai panel kanan. Panel Tools tetap terbuka saat pindah tab dan ditutup saat pindah workspace. Panel berisi **JSON Formatter** (format atau minify), **Password Generator** (pilih panjang dan jenis karakter), dan **URL Encoder / Decoder** (untuk komponen seperti nilai query), **Timestamp Converter** (jam live, Unix, UTC, waktu lokal, dan ISO 8601 dua arah), **Text & JSON Diff**, **JWT Inspector**, dan **Base64 / Base64URL**, dan **Local Clock** yang menampilkan jam sistem sampai detik. JSON Diff mengabaikan spasi serta urutan key objek. JWT Inspector menampilkan header, payload, dan waktu klaim. Signature JWT tidak diverifikasi. Input dan hasil diproses di jendela aplikasi, tanpa dikirim ke server atau disimpan ke disk. Tombol **Copy** menyalin hasil ke clipboard saat kamu memintanya.

## Authenticator 2FA

Pilih **Commands → Authenticator (2FA)** untuk membuka panel di samping halaman aktif. Geser pembatas untuk mengubah lebar panel atau klik **×** untuk menutupnya. Di panel, pilih **Add account**. Masukkan nama akun dan setup key Base32 yang diberikan situs, atau tempel tautan `otpauth://totp/…`. Klik **Copy** untuk menyalin kode yang berlaku saat itu. Kode standar 6 digit berganti setiap 30 detik.

Vault disimpan terenkripsi di komputer ini memakai penyimpanan kredensial sistem operasi. Dibutuhkan Keychain (macOS), DPAPI (Windows), atau keyring yang didukung (Linux). Vault terpisah dari workspace privat dan tetap tersedia setelah aplikasi ditutup. Simpan recovery code dari setiap layanan untuk berjaga-jaga. Versi ini mendukung input manual dan tautan TOTP. Pemindaian QR, impor massal, dan sinkronisasi belum tersedia.

## Pintasan keyboard

| Aksi | Pintasan |
| --- | --- |
| Muat ulang | `Ctrl/⌘ + R` atau `F5` |
| Muat ulang tanpa cache | `Ctrl/⌘ + Shift + R` atau `Shift + F5` |
| Kembali atau maju | `Alt + ← / →`, atau `⌘ + [ / ]` di macOS |
| Tab berikutnya atau sebelumnya | `Ctrl + Tab` atau `Ctrl + Shift + Tab` |
| Pilih tab berdasarkan posisi | `Ctrl/⌘ + 1–8`, atau `Ctrl/⌘ + 9` untuk tab terakhir |

## Pemeriksaan

```sh
npm run check
npm run smoke
```

Smoke test menjalankan UI desktop dengan server HTTP fixture di loopback. Gunakan desktop dan sandbox yang sama dengan cara menjalankan aplikasi. Uji memeriksa navigasi, DevTools, pemisahan konteks, tab, dan reset data situs. Opsional, atur `LILI_SCREENSHOT` ke path PNG yang bisa ditulis untuk menyimpan tangkapan layar halaman awal.

[Analisis MVP, desain UX, dan kriteria rilis](docs/mvp.md)
