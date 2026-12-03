# Lilibrowser

Browser desktop untuk membuka aplikasi lokal, membaca dokumentasi, dan menginspeksi halaman dalam sesi sementara.

## Menjalankan

Butuh Node.js 22.12+ dan desktop yang mendukung sandbox Chromium.

```sh
npm ci
npm start
```

Electron mengunduh runtime resmi saat pertama kali dipanggil. Pada Linux, gunakan konfigurasi sandbox Chromium yang didukung oleh distribusi. Jika sandbox gagal diinisialisasi, selesaikan prasyarat OS sebelum membuka situs.

- Gunakan pintasan **localhost:3000**, **localhost:5173**, atau ketik port lain di bilah alamat. Aplikasi dev perlu berjalan di mesin yang sama dengan Lilibrowser.
- Gunakan **DevTools** atau **F12** pada tab berisi halaman untuk membuka atau menutup Chromium DevTools di panel kanan. Panel menutup saat pindah tab atau workspace.
- **Ctrl/⌘+L** memilih alamat, **Ctrl/⌘+T** membuat tab, dan **Ctrl/⌘+W** menutup tab.
- Buka **Private → New workspace** untuk memulai sesi yang terisolasi. Pilih workspace dari daftar di menu yang sama. Maksimal enam workspace sementara dengan 12 tab per workspace.
- **Private → Clear site data** menampilkan origin untuk dikonfirmasi, lalu membersihkan penyimpanan situs dan memuat ulang tab aktif. Cookie mengikuti cakupan domain Chromium, termasuk cookie yang dipakai bersama oleh beberapa port atau subdomain. Tab yang pernah memuat origin tersebut, termasuk di iframe, dibuat ulang saat dipilih kembali. Riwayat navigasi dan penyimpanan sementara per tab dimulai ulang untuk tab yang dibuat ulang.
- **Private → End workspace** menutup tab dan menghapus data workspace aktif. Workspace lain tetap tersedia.

## Pemeriksaan

```sh
npm run check
npm run smoke
```

Smoke test menjalankan UI desktop dengan server HTTP fixture di loopback. Gunakan desktop dan sandbox yang sama dengan cara menjalankan aplikasi. Uji memeriksa navigasi, DevTools, pemisahan konteks, tab, dan reset data situs. Opsional, atur `LILI_SCREENSHOT` ke path PNG yang bisa ditulis untuk menyimpan tangkapan layar halaman awal.

[Analisis MVP, desain UX, dan kriteria rilis](docs/mvp.md)
