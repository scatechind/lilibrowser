# Lilibrowser MVP

## Kebutuhan pengguna

Target awalnya developer web yang bolak-balik antara aplikasi lokal, dokumentasi, dan inspector. Masalah utamanya memulai pengujian tanpa membawa cookie proyek sebelumnya, melihat tab yang relevan saat debugging, dan mengulang pengujian dari keadaan bersih. Alur penerimaan MVP adalah buka server lokal → inspeksi DOM atau jaringan → buka dokumentasi di tab lain → akhiri sesi → ulangi dengan data kosong.

## Referensi

Ini studi fitur berdasarkan dokumentasi dan proyek hulu. Tidak ada uji penggunaan langsung atau benchmark lintas browser dalam iterasi ini. Cloud dapat menjangkau halaman proyek GitHub, sedangkan beberapa situs dokumentasi resmi dibatasi oleh proxy.

| Referensi | Pola yang dipakai untuk keputusan |
| --- | --- |
| [Chrome DevTools](https://developer.chrome.com/docs/devtools/overview) dan [repositori frontend](https://github.com/ChromeDevTools/devtools-frontend) | Inspector DOM, jaringan, konsol, dan emulasi perangkat tersedia melalui DevTools Chromium. Tim dapat memakai workflow yang sudah dikenal. |
| [Zen Browser](https://github.com/zen-browser/desktop) | Sidebar memudahkan pemindaian judul tab. MVP mengangkat tab vertikal dengan satu workspace sementara. |
| [Brave Shields](https://brave.com/shields/) dan [repositori Brave](https://github.com/brave/brave-browser) | Proteksi yang aktif secara default dan mudah dilihat memberi pengguna gambaran tentang sesi yang sedang dipakai. Filter tracker dan fingerprinting membutuhkan cakupan pengujian tersendiri. |
| [Ungoogled Chromium](https://github.com/ungoogled-software/ungoogled-chromium) | Mengurangi ketergantungan layanan eksternal. Antarmuka Lilibrowser memakai aset lokal tanpa akun atau layanan sinkronisasi. |

## Fitur MVP

| Fitur | Alasan dan kriteria penerimaan |
| --- | --- |
| Sesi sementara dan reset | Developer bisa mengulang pengujian onboarding atau login dari keadaan bersih. Setiap workspace memakai partisi sementara sendiri. End workspace menutup tab dan membersihkan partisi aktif. Clear site data menghapus penyimpanan untuk origin aktif dan memuat ulang tabnya, dengan cookie mengikuti aturan cakupan domain Chromium. |
| Navigasi HTTP dan HTTPS | Developer dapat membuka localhost, server LAN, dan situs HTTP lain dengan skema eksplisit. Domain biasa memakai HTTPS secara default. Skema file, JavaScript, URL berkredensial, dan redirect tingkat atas di luar kebijakan ditolak. |
| Tab dan riwayat dalam tab | Judul tetap terbaca saat berpindah antara aplikasi, dokumentasi, dan fixture. Tab kosong dibuat tanpa halaman web, tab tertutup melepas WebContents, dan satu sesi menampung hingga 12 tab. |
| DevTools native dan keyboard | Chromium sudah menyediakan konsol, Network, Elements, dan device emulator. F12 membuka DevTools dalam panel kanan di dalam jendela browser. Keyboard juga menangani alamat dan siklus buka/tutup tab. |
| Quick launch serta salin alamat | Akses localhost:3000, localhost:5173, dan MDN mengurangi ketikan berulang. URL dapat disalin untuk dibagikan dengan tindakan eksplisit. |
| Pencarian dari alamat | Teks pencarian yang dikirim pengguna diteruskan ke Google. Tidak ada request autocomplete saat mengetik. |

Yang berada di luar iterasi ini mencakup allowlist izin, ekstensi, pemblokiran tracker, popup login, ekspor HAR khusus, dan sync. Pemeriksaan sertifikat tetap mengikuti Chromium. Login yang membutuhkan popup dan perangkat yang membutuhkan izin bisa gagal dengan kebijakan MVP.

## Desain UI/UX

Bilah bawah setinggi 56 px memuat navigasi, tab, alamat, dan tombol Commands. Command Palette membuka Tools, DevTools, pengaturan tampilan, Find in Page, Authenticator, dan kontrol workspace. Halaman web menggunakan seluruh ruang di atasnya. Saat tab kosong, kolom alamat berpindah ke tengah. Status pemuatan terlihat di tab dan alamat. Kegagalan navigasi tetap menyisakan kontrol browser serta tombol percobaan ulang.

Latar gading dan aksen hijau tua membedakan tab aktif serta fokus keyboard. Judul tab diringkas dengan ellipsis, kontrol ikon punya label aksesibel, fokus keyboard terlihat, dan status tindakan seperti salin alamat diumumkan lewat area status. Reset meminta konfirmasi di bilah bawah agar halaman yang sedang dikerjakan tetap terlihat selama pengguna memutuskan.

## Privasi dan arsitektur

- Renderer halaman web berjalan dalam WebContentsView terpisah. Node integration mati, context isolation dan sandbox diminta, dan halaman tidak mendapat preload milik UI.
- IPC menerima perintah hanya dari frame utama halaman UI lokal. Antarmuka memuat aset lokal dengan Content Security Policy. Judul halaman dirender sebagai teks.
- Kamera dan mikrofon dapat disetujui atas permintaan halaman utama per origin dan workspace. Izin lain dan popup ditolak. Unduhan dari halaman yang sedang ditampilkan memakai dialog simpan. Browsing memakai partisi nonpersisten tanpa disk cache. Tidak ada telemetri yang ditambahkan oleh aplikasi.
- Situs tujuan dan penyedia pencarian masih menerima lalu lintas pengguna dan bisa menggunakan pelacakan. MVP belum menyediakan filter tracker, anti-fingerprinting, audit komunikasi Chromium, atau perlindungan terhadap situs yang sudah dikompromikan.

## Pengujian dan kriteria rilis

`npm run check` menjalankan pemeriksaan sintaks dan unit test kebijakan URL. `npm run smoke` memeriksa alur nyata di Electron dengan fixture loopback. Sandbox OS tidak dapat diinisialisasi di container Cloud ini. Smoke test Cloud dilakukan dengan sandbox OS dinonaktifkan untuk fixture lokal saja. Sebelum distribusi, ulangi dengan sandbox aktif pada desktop target dan uji akses situs HTTPS publik, penolakan sertifikat yang tidak sah, serta navigasi keyboard.

Antarmuka tidak memakai framework UI atau font jarak jauh. Tab kosong tidak mengalokasikan WebContents untuk situs. Electron tetap membawa Chromium dan Node, sehingga ukuran instalasi dan penggunaan RAM perlu diukur. Kriteria pembandingan ialah median waktu cold start dan total memori proses pada idle, satu tab, dan lima tab dengan fixture identik. Gunakan beberapa putaran pada mesin yang sama, dengan browser pembanding dan kondisi cache yang dicatat. MVP belum punya hasil benchmark yang mendukung klaim lebih ringan.
