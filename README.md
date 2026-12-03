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

Electron mengunduh runtime resmi saat pertama kali dipanggil. Pada Linux, gunakan konfigurasi sandbox Chromium yang didukung oleh distribusi. Jika sandbox gagal diinisialisasi, selesaikan prasyarat OS sebelum membuka situs.

- Gunakan pintasan **localhost:3000**, **localhost:5173**, atau ketik port lain di bilah alamat. Aplikasi dev perlu berjalan di mesin yang sama dengan Lilibrowser.
- Gunakan **DevTools** atau **F12** pada tab berisi halaman untuk membuka atau menutup Chromium DevTools di panel kanan. Klik kanan halaman lalu pilih **Inspect element** untuk menyorot elemen. Geser pembatas panel atau fokuskan pembatas dan gunakan tombol panah. Panel menutup saat pindah tab atau workspace.
- Klik **Responsive** untuk menguji viewport per tab. Pilih preset atau masukkan lebar dan tinggi, lalu klik **Apply**. Gunakan **Rotate** untuk menukar dimensinya. Pratinjau menyesuaikan ruang yang tersedia dan tetap memakai ukuran CSS yang dipilih.
- **Ctrl/⌘+L** memilih alamat, **Ctrl/⌘+T** membuat tab, dan **Ctrl/⌘+W** menutup tab.
- Buka **Private → New workspace** untuk memulai sesi yang terisolasi. Pilih workspace dari daftar di menu yang sama, atau pilih **Rename workspace** untuk mengubah nama workspace aktif. Nama berlaku selama workspace masih terbuka. Maksimal enam workspace sementara dengan 12 tab per workspace.
- **Private → Clear site data** menampilkan origin untuk dikonfirmasi, lalu membersihkan penyimpanan situs dan memuat ulang tab aktif. Cookie mengikuti cakupan domain Chromium, termasuk cookie yang dipakai bersama oleh beberapa port atau subdomain. Tab yang pernah memuat origin tersebut, termasuk di iframe, dibuat ulang saat dipilih kembali. Riwayat navigasi dan penyimpanan sementara per tab dimulai ulang untuk tab yang dibuat ulang.
- **Private → End workspace** menutup tab dan menghapus data workspace aktif. Workspace lain tetap tersedia.

## Pemeriksaan

```sh
npm run check
npm run smoke
```

Smoke test menjalankan UI desktop dengan server HTTP fixture di loopback. Gunakan desktop dan sandbox yang sama dengan cara menjalankan aplikasi. Uji memeriksa navigasi, DevTools, pemisahan konteks, tab, dan reset data situs. Opsional, atur `LILI_SCREENSHOT` ke path PNG yang bisa ditulis untuk menyimpan tangkapan layar halaman awal.

[Analisis MVP, desain UX, dan kriteria rilis](docs/mvp.md)
