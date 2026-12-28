# Catatan Progres: Adegan 3D portofolio (`/lab/`)

Rencana lengkap ada di [RENCANA_3D.md](RENCANA_3D.md).

## Perubahan konsep (2026-12-28, keputusan Candra)

Konsep portofolio **tetap robot mecha** seperti halaman utama sekarang. Yang berubah hanya aset dan metodenya: dari urutan gambar (`public/frames` 16 MB + `public/pilot` 13 MB) ke adegan 3D realtime. Konsep "Pelataran Senja" di RENCANA_3D.md tidak dipakai. Target ukuran, FPS, tahapan, dan aturan teknis di rencana itu tetap berlaku.

**Bentuk mecha (direvisi Candra 2026-12-28):** manusia berbaju zirah pas badan seperti karakter lama di situs, **wajah terlihat memakai wajah Candra**, dibentuk di Blender. Robot berhelm tertutup tidak dipakai lagi. Render depan, samping, dan wajah harus disetujui Candra dulu sebelum modelnya dipasang ke halaman.

Padanan elemennya:

| Pelataran Senja | Versi mecha |
|---|---|
| Pelataran batu | Atap gedung |
| Pilar, kolam, matahari senja | Kota neon malam, lantai basah |
| Lentera dan dudukannya | Inti energi dan soket di dada mecha |
| Lampu menyala, tautan muncul | Mecha aktif, pelat zirah lepas, proyek muncul |

## Checklist

- [x] Tahap 0: Fondasi (2026-12-28)
- [ ] Tahap 1: Bentuk (blockout). Atap, kota, kamera, dan manusia berbaju zirah sudah terpasang; menunggu penilaian Candra di halaman
- [ ] Tahap 2: Material dan suasana (arah gambar menunggu pilihan Candra, lihat "Standar kualitas")
- [ ] Tahap 3: Bake cahaya (mulai dari uji satu lantai + satu kotak)
- [ ] Tahap 4: Air
- [ ] Tahap 5: Interaksi
- [ ] Tahap 6: Performa dan polesan
- [ ] Tahap 7: Deploy

## Cara menjalankan

- `npm run dev:lab`: server pengembangan di http://localhost:5174/lab/
- `npm run build:lab`: cek tipe, lalu build ke `public/lab/`
- `blender -b --factory-startup -P lab-3d/tools/build_pilot.py -- --export lab-3d/public/pilot.glb`: bangun ulang karakter (hanya bila bentuknya diubah, sekitar 70 detik)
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

## Standar kualitas (2026-12-28)

- Candra kecewa: hasil 3D jauh di bawah contoh (genesis.ceo). Patokannya: cahaya path tracing yang di-bake, permukaan bertekstur, kabut dengan matahari rendah. Yang ditiru kualitasnya saja, bukan aset, teks, atau tata letaknya.
- Penyebabnya: gedung dan atap masih kotak polos tanpa bake, dan karakter digarap jauh lebih lama daripada lingkungannya.
- Contoh malam neon realtime tanpa bake dibuat lalu dihentikan, tidak di-commit.
- `tools/target.py` merender gambar target di Cycles: atap beton basah saat senja, kota berkabut, zirah hitam (warna pilihan Candra). Versi `back` (membelakangi kamera) dan `front`. Dipakai sebagai patokan; belum ada di halaman.
- Pindah ke browser: bake cahaya beton ke lightmap, tekstur beton, langit dan kabut dengan rumus yang sama, genangan memakai pantulan environment. Halaman dibandingkan dengan gambar target sebelum ditunjukkan.

## Karakter baru (bentuk disetujui Candra 2026-12-28)

- `lab-3d/tools/build_pilot.py` membentuk karakternya, `lab-3d/tools/sdf.py` berisi alat bentuknya (signed distance field dari numpy, dijadikan mesh lewat OpenVDB bawaan Blender).
- Lihat gambarnya: `blender -b --factory-startup -P lab-3d/tools/build_pilot.py -- --preview lab-3d/preview` (tambah `--draft` untuk cepat, `--head face face_turn` untuk kepala saja). Render memakai CUDA; OptiX gagal di laptop ini.
- Buka di Blender: `-- --save lab-3d/preview/pilot.blend`, lalu File > Append > Collection > Pilot.
- `lab-3d/preview/` tidak di-commit: berisi render, file Blender, serta foto dan ukuran wajah acuan.
- `--head` membangun kepala saja, `--body` badan saja. Sudut tambahan: `back`, `fist`, `fist_inside`, `boots`, `face_side`, dan `match` (0,25 mm per piksel di wajah, untuk ditumpuk dengan foto acuan).
- Status (2026-12-28): bentuk disetujui, diekspor ke `public/pilot.glb`, dan terpasang di halaman dengan material abu-abu.
- Wajah disamakan dengan foto depan (posisi mata, alis, hidung, mulut, rahang, telinga, garis rambut). Kedalaman wajah dan bentuk samping masih perkiraan karena tidak ada foto samping.
- Rambut berupa satu massa yang disisir helai demi helai, sisi menipis. Gradasi abu-abunya disimpan di atribut verteks `shade`.
- Pelat dada, bahu, lengan, paha, dan betis dipisah dengan celah sungguhan. Garis alur tipis dan undakan tidak dipakai lagi karena rusak saat segitiganya dikurangi.
- Jumlah segitiga: 61.303 (sebelumnya 139.862, target sekitar 60 ribu). Caranya: bagian yang tertutup dibuang (sisi dalam pelat tetap, baju di bawah pelat tetap, kulit di bawah rambut) dan arah normal diambil dari bentuk aslinya. Baju di bawah pelat yang bisa lepas (`plate_*`) tetap utuh.
- Ekspor memakai penulis GLB sendiri, `lab-3d/tools/glb.py`: posisi 16-bit dan normal 8-bit (`KHR_mesh_quantization`), langsung dibaca GLTFLoader tanpa decoder atau dependency baru. Kalau pantulan logam di Tahap 2 terlihat bergaris, naikkan normal ke 16-bit di `FLOAT_TO`.
- Node di GLB: `body`, `head` (titik putar di leher), serta `plate_chest`, `plate_shoulder`, `plate_forearm` masing-masing `_L` dan `_R` (titik putar di tengah pelat). Lengan masih menyatu dengan `body`.
- Mesh dari `sdf.py` dulu menghadap ke dalam. Tidak terlihat di Blender, tetapi di three.js karakternya tampak terbalik. Sudah diperbaiki.
- **Belum ada:** soket inti energi di dada, padahal Tahap 5 membutuhkannya. Bentuknya ditanyakan dulu ke Candra.
- Ukuran halaman sekarang: 19 draw call, 70.311 segitiga; Three.js + adegan 162 KB gzip dan `pilot.glb` 599 KB gzip (865 KB tanpa kompresi). Total sekitar 767 KB gzip dari batas 1,5 MB.
- Uji: 390x844, 768x1024, 1440x900, 1920x1080 di browser aplikasi; Edge headless tanpa WebGL (poster dan tautan tampil); build lolos; `php artisan test` 8 lulus. FPS dan HP sungguhan belum diuji.
- Robot berhelm (`mecha.glb`, `tools/build_mecha.py`) sudah dihapus; masih ada di riwayat git (commit 0156bdc).

## Tahap 1: Bentuk (blockout) mecha berhelm (mecha-nya diganti, atap dan kotanya tetap)

**Kriteria selesai:** komposisi sudah enak dilihat dengan material abu-abu polos. Lolos menurut penilaian screenshot, menunggu penilaian Candra.

**Isi adegan:**
- `tools/build_mecha.py`: mecha setinggi sekitar 2 m, dibentuk lewat skrip Blender. Terdiri dari 11 bagian terpisah dengan titik putar di sendi: badan, kepala, lengan, soket inti, serta pelat bahu, lengan bawah, dan dada yang nanti bisa lepas.
- `src/scene/rooftop.ts`: lantai atap, pembatas, unit pendingin, ruang tangga, pipa, dan landasan bundar. Digabung jadi satu mesh.
- `src/scene/city.ts`: gedung dan papan neon di kedua sisi jalan raya, memakai `InstancedMesh` (tidak akan memakai lightmap).
- `src/scene/camera.ts`: kamera rendah supaya mecha tampak tinggi, dengan pengaturan terpisah untuk portrait dan landscape.

**Keputusan:**
- Berbeda dari rencana awal, mecha adalah file model (`mecha.glb`), bukan bentuk dari kode di browser. Bentuk zirah terlalu rumit untuk dibuat saat halaman dibuka. File GLB ikut di-commit, jadi server dan CI tidak butuh Blender.
- Atap dan kota tetap procedural dengan seed tetap. Dibangun dua kali: hasilnya identik.
- Kabut abu-abu dipasang lebih awal supaya jarak antargedung terbaca. Disetel ulang di Tahap 2.
- Belum ada animasi, jadi adegan hanya digambar ulang saat ukuran layar berubah.
- Blockout versi pelataran batu sudah dihapus; masih ada di riwayat git (commit b4b09ff).

**Ukuran:** 19 draw call (batas 60), 20.780 segitiga (batas 150 ribu), total sekitar 294 KB gzip (batas 1,5 MB): Three.js + adegan 158 KB, mecha 130 KB. Angka mecha hanya tercapai kalau server mengompres `.glb`; tanpa itu 284 KB. Cek di Tahap 7.

**Uji:** 390x844, 768x1024, 1440x900, dan 1920x1080 di browser aplikasi; Edge headless tanpa WebGL (poster dan tautan tampil); build lolos; `php artisan test` 8 lulus. FPS dan HP sungguhan belum diuji.
