# Catatan Progres: Adegan 3D portofolio (`/lab/`)

Rencana lengkap ada di [RENCANA_3D.md](RENCANA_3D.md).

## Perubahan konsep (2026-12-28, keputusan Candra)

Konsep portofolio **tetap robot mecha** seperti halaman utama sekarang. Yang berubah hanya aset dan metodenya: dari urutan gambar (`public/frames` 16 MB + `public/pilot` 13 MB) ke adegan 3D realtime. Konsep "Pelataran Senja" di RENCANA_3D.md tidak dipakai. Target ukuran, FPS, tahapan, dan aturan teknis di rencana itu tetap berlaku.

Padanan yang diusulkan (belum disetujui):

| Pelataran Senja | Versi mecha |
|---|---|
| Pelataran batu | Atap gedung |
| Pilar, kolam, matahari senja | Kota neon malam, lantai basah |
| Lentera dan dudukannya | Inti energi dan soket di dada mecha |
| Lampu menyala, tautan muncul | Mecha aktif, pelat zirah lepas, proyek muncul |

## Checklist

- [x] Tahap 0: Fondasi (2026-12-28)
- [ ] Tahap 1: Bentuk (blockout). Versi pelataran selesai 2026-12-28, perlu diulang untuk mecha
- [ ] Tahap 2: Material dan suasana
- [ ] Tahap 3: Bake cahaya (mulai dari uji satu lantai + satu kotak)
- [ ] Tahap 4: Air
- [ ] Tahap 5: Interaksi
- [ ] Tahap 6: Performa dan polesan
- [ ] Tahap 7: Deploy

## Cara menjalankan

- `npm run dev:lab`: server pengembangan di http://localhost:5174/lab/
- `npm run build:lab`: cek tipe, lalu build ke `public/lab/`
- `npm run build`: situs utama + lab sekaligus (dipakai CI dan server)

## Tahap 0: Fondasi

**Kriteria selesai:** kubus tampil, dan halaman tetap berguna saat WebGL dimatikan. Lolos.

**Keputusan:**
- Dependency lab digabung ke `package.json` di root, bukan `package.json` sendiri. Perintah deploy yang sekarang (`npm ci && npm run build`) jadi tidak perlu diubah.
- Hasil build masuk ke `public/lab/` (tidak di-commit), disajikan sebagai file statis tanpa rute Laravel.
- Versi dikunci: three 0.188.0, @types/three 0.188.0, TypeScript 7.1.2.
- `main.ts` hanya mendeteksi WebGL 2 lalu memuat `stage.ts` (berisi Three.js) setelah halaman selesai dimuat. Tanpa WebGL 2, Three.js tidak diunduh sama sekali.
- Poster sementara berupa SVG gambar tangan. Diganti `poster.webp` dari screenshot adegan di Tahap 6.
- Halaman diberi `noindex` selama belum jadi. Hapus di Tahap 7.
- Tautan di `lab-3d/index.html` ditulis langsung. Kalau kontak di `config/portfolio.php` berubah, ubah juga di sini.

**Ukuran (gzip):**

| Berkas | Ukuran |
|---|---|
| HTML + CSS + JS awal + poster | sekitar 3,5 KB |
| Three.js + kubus (dimuat belakangan) | sekitar 131 KB |
| **Total** | **sekitar 134 KB** dari batas 1,5 MB |

**Uji:** 390x844 dan 1440x900 di browser aplikasi (kubus tampil, konsol bersih, tidak ada scroll horizontal), Edge headless dengan `--disable-3d-apis` (poster dan 4 tautan tampil), `php artisan test` 8 lulus. Belum diuji di HP sungguhan.

## Tahap 1: Bentuk (blockout), versi pelataran

**Status:** digantikan konsep mecha. Yang bisa dipakai ulang: `chamferedBox`, random ber-seed, penggabungan mesh, dan `camera.ts`.

**Kriteria selesai:** komposisi sudah enak dilihat dengan material abu-abu polos. Lolos menurut penilaian screenshot, menunggu penilaian Candra.

**Isi adegan** (`src/scene/geometry.ts`):
- Pelataran 18 x 14 m dari lempeng tak seragam, dengan celah dan sedikit kemiringan.
- Bibir kolam dari balok tebal, dan undakan lebar yang turun ke air di antara pilar.
- Dua pilar persegi polos dari balok bertumpuk, dan dudukan lentera segi delapan dengan cekungan di atasnya.
- Bidang air datar. Lentera belum dibuat: masuk di Tahap 2 (material logam) dan dipakai di Tahap 5. Posisinya sudah disiapkan di `LANTERN_SEAT`.

**Keputusan:**
- Random memakai seed tetap (mulberry32). `geometry.ts` tidak menyentuh DOM, jadi bisa dijalankan di Node untuk ekspor bake di Tahap 3. Dibangun dua kali di Node: hasilnya identik.
- Semua batu digabung jadi satu mesh. `InstancedMesh` belum dipakai karena semua benda berulang (lempeng) adalah batu statis yang nanti memakai lightmap.
- Undakan dibuat landai dan dalam, karena undakan curam tidak terlihat dari kamera.
- Kamera (`src/scene/camera.ts`) selalu menghadap lurus dan digeser dengan lens shift, supaya pilar tetap tegak lurus. Portrait dan landscape punya pengaturan sendiri, dan lebar pandang dijaga agar kedua pilar selalu masuk layar.
- Belum ada animasi, jadi adegan hanya digambar ulang saat ukuran layar berubah.

**Ukuran:** 2 draw call (batas 60), 7.426 segitiga (batas 150 ribu), total transfer sekitar 138 KB gzip.

**Uji:** 390x844, 768x1024, dan 1440x900 di browser aplikasi, `npm run build` lolos, `php artisan test` 8 lulus. Belum diuji di HP sungguhan.
