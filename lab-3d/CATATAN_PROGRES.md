# Catatan Progres: Adegan 3D portofolio (`/lab/`)

Rencana lengkap ada di [RENCANA_3D.md](RENCANA_3D.md).

## Perubahan konsep (2026-12-28, keputusan Candra)

Konsep portofolio **tetap robot mecha** seperti halaman utama sekarang. Yang berubah hanya aset dan metodenya: dari urutan gambar (`public/frames` 16 MB + `public/pilot` 13 MB) ke adegan 3D realtime. Konsep "Pelataran Senja" di RENCANA_3D.md tidak dipakai. Target ukuran, FPS, tahapan, dan aturan teknis di rencana itu tetap berlaku.

**Bentuk mecha (keputusan terakhir Candra 2026-12-28):** manusia berbaju zirah hitam pas badan, **helm terpasang dari awal sampai akhir, wajah tidak pernah ditampilkan**. Ini menggantikan keputusan sebelumnya yang memakai wajah Candra. Lihat "Helm tetap dan pembukaan baru" di bawah.

Padanan elemennya:

| Pelataran Senja | Versi mecha |
|---|---|
| Pelataran batu | Atap gedung |
| Pilar, kolam, matahari senja | Kota neon malam, lantai basah |
| Lentera dan dudukannya | Inti energi dan soket di dada mecha |
| Lampu menyala, tautan muncul | Mecha aktif, pelat zirah lepas, proyek muncul |

## Checklist

- [x] Tahap 0: Fondasi (2026-12-28)
- [x] Tahap 1: Bentuk. Diganti total oleh film scroll di bawah
- [x] Tahap 2: Material dan suasana (senja sampai malam)
- [x] Tahap 3: Bake cahaya atap
- [x] Tahap 4: Air (genangan dengan pantulan planar)
- [x] Tahap 5: Interaksi (scroll enam babak). Menunggu penilaian Candra
- [x] Tahap 6: Performa dan polesan. Lancar di HP Candra (2026-12-29, dilihat langsung, FPS tidak diukur)
- [x] Tahap 7: Deploy sebagai halaman utama arcand.my.id (2026-12-29)

## Cara menjalankan

- `npm run dev:lab`: server pengembangan di http://localhost:5174/lab/
- `npm run build:lab`: cek tipe, lalu build ke `public/lab/`
- Karakter diubah: `build_pilot.py -- --save lab-3d/preview/pilot.blend`, lalu `blender -b --factory-startup -P lab-3d/tools/finish_pilot.py` (bake AO, ekspor `public/pilot.glb`)
- Atap diubah: `blender -b --factory-startup -P lab-3d/tools/bake_roof.py` (menulis `roof.glb`, `roof-dusk.webp`, `roof-night.webp`; `-- --draft` untuk cepat)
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

## Film scroll enam babak (2026-12-28)

**Permintaan Candra:** seestetik mungkin, setiap scroll komponennya berganti, latar dan robotnya ikut membawa komponen, selevel situs pemenang penghargaan. Keputusan visual diserahkan ke pembuat.

| Waktu | Babak | Yang membawa isi |
|---|---|---|
| 0 | Awal | Karakter duduk di tepi atap, berdiri, lepas landas; nama raksasa di antara gedung runtuh ke kabut |
| 1 | Tentang | Karakter mendarat sambil terseret, bangkit, kamera mendekat |
| 2 | Keahlian | Enam pelat zirah lepas satu per satu, tiap pelat membawa satu keahlian |
| 3 | Karya | Kamera terbang di jalan raya, drone mengangkat layar proyek dari kabut; senja jadi malam |
| 4 | Perjalanan | Di atas atap-atap gedung malam |
| 5 | Kontak | Kembali ke atap, garis cahaya zirah menyala |

**Susunan kode:**
- `src/script.ts`: jadwal cerita (satu angka waktu, satu satuan per babak). Tanpa Three.js supaya berkas awal tetap kecil.
- `src/story.ts`: scroll menjadi waktu cerita, teks yang tampil, garis ke pelat, tautan bab, fokus keyboard.
- `src/director.ts`: kunci kamera (`WIDE`, `TALL`), malam, putaran badan, pelat, layar.
- `src/stage.ts`: renderer, urutan gambar, tingkat kualitas otomatis. `window.lab.freeze(t)` dan `lab.measure(t, tier)` hanya ada di mode dev.
- `src/world/`: langit, kota, atap, karakter, huruf nama, layar, debu, cermin, pascaproses.

**Keputusan:**
- Scroll asli browser, tanpa scroll-jacking. Tautan bab melompat, bukan meluncur, supaya tidak menyapu semua babak.
- `prefers-reduced-motion`: gambar dan teks berpindah antar-momen diam (`RESTS`).
- Tanpa WebGL 2, atau konteks hilang di tengah jalan: kelas `cinema` dilepas dan halaman menjadi halaman biasa di atas `poster.webp`.
- Matahari di `shared.ts` (`SUN`) harus sama dengan `tools/bake_roof.py`. Kalau diubah, bake ulang.
- Layar klinik memakai peta modul, bukan tangkapan layar klien.
- Angka FPS dari panel browser yang tersembunyi tidak sahih (rAF ditahan, bahkan saat adegan beku). Pakai `lab.measure`.

**Ukuran:** sekitar 1,17 MB dengan gzip dari batas 1,5 MB: `pilot.glb` 645 KB, JS 180 KB, lightmap 102 KB, `roof.glb` 93 KB, gambar proyek 77 KB, poster 39 KB. Angka ini menganggap server mengompres `.glb`; tanpa itu sekitar 1,65 MB, **melewati batas**. Cek di Tahap 7.

**Beban:** laptop 36 sampai 45 draw call dan sampai sekitar 207 ribu segitiga saat bayangan dan cermin digambar bersamaan (di atas batas 150 ribu). HP sekitar 33 draw call dan 105 ribu segitiga di babak terakhir. Waktu per frame di RTX 3050: 2,5 sampai 7,3 ms pada 2070x1293.

## Helm tetap dan pembukaan baru (disetujui Candra 2026-12-28)

**Permintaan Candra:** jangan pakai wajah, helm saja. Gerakan jangan kaku: duduk di pinggir atap, berdiri, terbang seperti Iron Man, terseret, mendarat, lalu zirahnya terbongkar.

**Urutan waktu** (`src/script.ts`): duduk sampai 0,20 (`RISE`), lepas landas 0,535 (`LIFT`), menyentuh atap 0,90 (`TOUCH`), berhenti terseret 1,02 (`STOP`), pelat lepas mulai 2,06, pelat kembali 2,70, terbang lagi 2,95.

**Berkas baru:**
- `src/acting.ts`: semua pose dan jadwalnya, semburan jet, terang visor.
- `src/flight.ts`: semua lintasan terbang (dulu `src/opening.ts`, hanya pembuka). Lihat "Gerakan mengikuti fisika".
- `src/world/rig.ts`: rangka 15 tulang, IK kaki dan tangan.
- `src/follow.ts`: pegas per bagian badan supaya lengan dan kepala menyusul gerakan badan.
- `src/curve.ts`: spline kunci gerak yang tidak pernah melewati sasaran.
- `src/world/debris.ts`: percikan dan debu, satu draw call. `src/world/trail.ts`: jejak cahaya jet.

**Keputusan:**
- Sendi tidak bergerak serempak: tiap sendi punya keterlambatan sendiri (`late`), lalu pegas. Itulah yang menghilangkan kesan robot.
- Waktu cerita mengikuti scroll lewat pegas halus dengan batas kecepatan. Scroll halamannya sendiri tetap asli.
- `pilot.glb` berisi node `body`, `helmet`, dan enam `plate_*`. Kode wajah, kulit, rambut, tekstur wajah, dan `tools/paint_face.py` sudah dihapus.
- AO di-bake dua kali: `ao` saat pelat terpasang, `shade` saat pelat lepas. Tanpa yang kedua, badan di bawah pelat menjadi lubang hitam.
- Layar proyek meredup saat kamera lewat dekat, supaya halaman putih tidak memenuhi pandangan.
- Di mode dev: `lab.walk(dari, sampai, kecepatan, fungsi)` menjalankan cerita frame demi frame, dipakai untuk rekaman dan cek gerakan.

**Pratinjau:** `lab-3d/preview/pembuka_baru.mp4` (tidak di-commit).

**Ukuran:** sekitar 1,06 MB dengan gzip, ditambah font Google sekitar 0,1 MB, dari batas 1,5 MB: `pilot.glb` 542 KB, JS 201 KB, lightmap 105 KB, `roof.glb` 97 KB, gambar proyek 79 KB, poster 31 KB. Kalau server tidak mengompres `.glb`, totalnya sekitar 1,78 MB, **melewati batas**. Cek di Tahap 7.

**Beban (1440x900, kualitas tertinggi, seluruh halaman digulir):** paling banyak 50 draw call dan 144.530 segitiga. Sebelumnya bayangan dan pantulan genangan bisa digambar di frame yang sama (sampai 202 ribu); sekarang bergantian. HP (390x844): 36 draw call, 94 ribu segitiga.

**Uji (2026-12-28):**
- Gulir penuh di Edge headless pada RTX 3050: sekitar 160 fps; satu frame lambat per putaran (57 sampai 155 ms).
- 390x844, 768x1024, 1024x768, 1440x900, 1920x1080: tampilan benar, tanpa scroll horizontal, konsol bersih (selain `favicon.ico` 404 di server dev).
- `prefers-reduced-motion` dan tanpa WebGL (Edge `--disable-3d-apis`): teks dan tautan tampil.
- `npm run build` lolos, `php artisan test` 8 lulus.
- **Belum diuji:** HP sungguhan, laptop tanpa kartu grafis, Safari dan Firefox.

## Gerakan mengikuti fisika (disetujui Candra 2026-12-29)

**Keluhan Candra:** gerakan masih acak dan tidak sesuai jalurnya, tangan bergerak tidak jelas dan tembus badan, terbangnya tidak realistis.

**Penyebab:** pose tangan memakai jadwal sendiri yang lepas dari terbangnya, lengan mengembang mengikuti kecepatan scroll, arah badan berubah-ubah, dan tidak pernah ada pengecekan tembus (tangan masuk dada sampai 19 cm saat berdiri).

**Perbaikan:**
- `src/flight.ts`: satu lintasan halus untuk pembuka, kota, dan pulang. Arah badan dihitung dari gaya dorong = percepatan + gravitasi + hambatan udara. Cepat berarti rebah searah jalur, pelan berarti tegak, berhenti berarti kaki dulu. Hanya tikungan yang membuatnya miring.
- Pose di udara (`HANGING`, `DARTING`, `BRAKING`) dicampur dari keadaan terbangnya. Tangan menunjuk layar proyek hanya saat ia diam di depannya.
- Dihapus: gerakan tangan tanpa alasan, tangan di pinggang, tangan bersilang, goyangan karena scroll.
- Berdiri dari duduk: tangan kiri menekan lutut, tangan kanan menumpu di atap.
- `src/director.ts`: kamera berhenti di tiap layar lalu lewat di sisi terbukanya, tidak menembus layar.
- Kilatan putih dan bintik hitam: shader jet dan jejak cahaya memangkatkan angka negatif di tepi antialias (sampai jutaan kali terlalu terang). Nilainya sekarang dibatasi.

**Cara cek:** `preview/tembus.js` (tidak di-commit) mencari titik tangan dan lengan bawah yang masuk ke badan. Jalankan setiap kali pose diubah.

**Uji:** tembus paling dalam 1,8 cm, sesaat, waktu lengan bawah kiri menekan paha saat berdiri (sebelumnya 19 cm). Selebihnya di bawah 1,5 cm, termasuk saat menyapa. 164 fps di Edge headless (RTX 3050), 50 draw call, 144.530 segitiga. `npm run build` lolos, `php artisan test` 8 lulus. Tampilan 1440x900 dan 390x844 dilihat. **Belum diuji:** HP sungguhan, laptop tanpa kartu grafis, Safari dan Firefox.

## Tahap 7: halaman utama (dipilih Candra 2026-12-29)

- `routes/web.php`: `/` menyajikan `public/lab/index.html`. Kalau build itu tidak ada (misalnya saat server sedang build ulang), halaman lama (`resources/js/Pages/Home.jsx`) tampil sebagai cadangan. Studi kasus di `/projects/...` tetap memakai Inertia.
- `noindex` dihapus; ditambah canonical ke `https://arcand.my.id/`, data berbagi tautan, dan `public/bagikan.jpg` (1200x630, dari adegan pembuka). Tautan "Portofolio utama" dihapus.
- `vite.config.ts` menulis `pilot.glb.gz` dan `roof.glb.gz`; nginx menyajikannya lewat `gzip_static`.
- Berkas di `lab-3d/public` dipanggil lewat `asset()` (`src/asset.ts`) dengan `?v=` dari isi berkas, karena server menyimpan `.webp` di cache selamanya.
- Situs langsung dicek 2026-12-29 di 1440x900 dan 390x844: tanpa error, total 1.175 KB. Candra mencobanya di HP: lancar. **Belum diuji:** laptop tanpa kartu grafis, Safari, dan Firefox.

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
- **Catatan wajah, kulit, dan rambut di bawah ini sudah tidak berlaku** (helm selalu terpasang).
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

## Tahap 1: Bentuk (blockout) mecha berhelm (sudah diganti seluruhnya; `src/scene/` dihapus)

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
