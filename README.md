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
- Gunakan **DevTools** atau **F12** pada tab berisi halaman untuk membuka Chromium DevTools.
- **Ctrl/⌘+L** memilih alamat, **Ctrl/⌘+T** membuat tab, dan **Ctrl/⌘+W** menutup tab.
- Buka **Private** di bilah bawah. **End session** menutup seluruh tab, menghapus data sesi, dan membuka tab kosong dengan partisi baru.

## Pemeriksaan

```sh
npm run check
npm run smoke
```

Smoke test menjalankan UI desktop dengan server HTTP fixture di loopback. Gunakan desktop dan sandbox yang sama dengan cara menjalankan aplikasi. Uji memeriksa navigasi, DevTools, pemisahan konteks, tab, dan reset data situs. Opsional, atur `LILI_SCREENSHOT` ke path PNG yang bisa ditulis untuk menyimpan tangkapan layar halaman awal.

[Analisis MVP, desain UX, dan kriteria rilis](docs/mvp.md)
