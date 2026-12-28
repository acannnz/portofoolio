# Rencana: Adegan 3D Interaktif untuk arcand.my.id

## 1. Tujuan

Satu adegan 3D realistis yang ringan di HP kelas menengah, dengan satu interaksi: pengunjung men-drag lentera ke dudukannya, lampu menyala, lalu tautan portofolio muncul.

**Konsep: "Pelataran Senja".** Pelataran batu di tepi kolam, dua pilar batu polos, kabut tipis, matahari rendah. Konsep ini orisinal. Jangan meniru aset, teks, atau tata letak genesis.ceo.

**Di luar cakupan versi 1:** suara, banyak adegan, fisika, WebGPU, temporal upscaling.

## 2. Target yang harus tercapai

| Ukuran | Target |
|---|---|
| Total transfer saat pertama dibuka | maks. 1,5 MB |
| FPS di HP menengah | rata-rata min. 30 |
| FPS di laptop | 60 |
| Draw call | maks. 60 |
| Segitiga | maks. 150 ribu |
| Tanpa WebGL | poster statis dan semua tautan tetap berfungsi |

## 3. Keputusan teknis

| Bagian | Pilihan | Alasan |
|---|---|---|
| Build | Vite + TypeScript | Hasilnya file statis, bisa dipasang di hosting apa pun |
| 3D | Three.js, `WebGLRenderer` | Dukungan HP luas. Kunci versinya di `package.json` |
| Bentuk | Procedural lewat kode | Tidak ada file model yang diunduh pengunjung |
| Cahaya pantulan | Di-bake dengan Blender Cycles | Inti dari tampilan realistis |
| Cahaya matahari | Realtime + shadow map | Bayangan lentera ikut bergerak saat di-drag |
| Performa | Resolusi adaptif (pixel ratio) | Jauh lebih sederhana daripada temporal upscaling |
| Lokasi | Halaman terpisah `/lab/` | Situs utama tidak terganggu |

## 4. Struktur folder

```
lab-3d/
  CATATAN_PROGRES.md
  RENCANA_3D.md
  index.html              # teks, tautan, poster (ada tanpa JS)
  src/
    main.ts               # renderer, loop, deteksi WebGL
    scene/geometry.ts     # pelataran, pilar, UV lightmap
    scene/materials.ts    # tekstur noise dan material PBR
    scene/water.ts
    scene/lighting.ts     # matahari, environment, kabut
    interaction/drag.ts
    perf/adaptive.ts
  tools/
    export-glb.ts         # geometri statis -> GLB, hanya untuk bake
    bake.py               # Blender headless -> lightmap
  public/
    poster.webp
    lightmap.webp
```

## 5. Tahapan

Kerjakan berurutan. Jangan lanjut sebelum kriteria selesai terpenuhi.

### Tahap 0: Fondasi
- Setup Vite, TypeScript, Three.js.
- `index.html` berisi judul, tautan portofolio, dan poster sementara.
- Three.js dimuat dengan dynamic import setelah halaman tampil.
- **Selesai jika:** kubus tampil, dan halaman tetap berguna saat WebGL dimatikan.

### Tahap 1: Bentuk (blockout)
- Pelataran dari lempeng batu, dua pilar, dudukan lentera, bidang air.
- Random memakai seed tetap, supaya bentuk selalu identik dengan hasil bake.
- Gabungkan mesh statis yang materialnya sama. Pakai `InstancedMesh` untuk benda berulang yang tidak memakai lightmap.
- Kamera terpisah untuk portrait dan landscape.
- **Selesai jika:** komposisi sudah enak dilihat dengan material abu-abu polos.

### Tahap 2: Material dan suasana
- Tekstur batu (warna, roughness, normal) dibuat dari noise saat loading, 512 px di HP dan 1024 px di laptop.
- Matahari `DirectionalLight` + shadow map, environment langit sederhana, kabut.
- Tone mapping ACES atau AgX, output sRGB.
- **Selesai jika:** batu kasar dan logam terlihat jelas berbeda saat terkena matahari.

### Tahap 3: Bake cahaya (tahap tersulit)
1. Di `geometry.ts`, beri setiap permukaan statis area sendiri di UV kedua (`uv1`), tanpa tumpang tindih, dengan jarak antararea min. 4 px.
2. `export-glb.ts` mengekspor mesh statis. Lentera **tidak** ikut.
3. `bake.py` mengimpor GLB, menyamakan arah matahari dan langit, lalu bake Cycles tipe Diffuse:
   - Matahari: hanya **indirect**, karena cahaya langsungnya realtime.
   - Langit: direct + indirect.
   - Kontribusi **Color dimatikan**.
   - Karena pengaturannya berbeda, bake dua kali lalu jumlahkan.
4. Denoise, simpan ke `lightmap.webp` 1024 px. Catat faktor skala bila nilai terangnya dikompres.
5. Pasang sebagai `lightMap` dengan `channel = 1`.

Jebakan yang perlu dicek:
- Mulai dengan `lightMapIntensity = Math.PI` dikali faktor skala, lalu cocokkan dengan render Blender.
- Environment map juga menambah cahaya diffuse. Pastikan langit tidak terhitung dua kali pada mesh berlightmap.
- Cek `flipY` dan color space lightmap. Bake satu kotak uji dulu sebelum seluruh adegan.
- Geometri berubah berarti harus bake ulang.

**Selesai jika:** sudut dan celah terlihat gelap alami, tanpa garis sambungan atau bercak.

### Tahap 4: Air
- Satu bidang dengan shader: dua normal noise bergerak, fresnel, kilau matahari, warna kabut.
- Jangan pakai pantulan planar di versi HP, karena adegan harus dirender dua kali.
- **Selesai jika:** air terlihat hidup dan FPS masih sesuai target.

### Tahap 5: Interaksi
- Drag memakai Pointer Events + raycast ke bidang tak terlihat, untuk mouse dan sentuhan.
- Lentera menempel otomatis saat dekat dudukan, lampu menyala, tautan muncul.
- Sediakan tombol "Lewati" dan dukungan keyboard.
- Hormati `prefers-reduced-motion`.
- **Selesai jika:** bisa diselesaikan dengan jempol di HP, dan tautan tetap bisa dicapai tanpa drag.

### Tahap 6: Performa dan polesan
- Batas pixel ratio 1,5 di HP dan 2 di laptop. Turunkan bertahap saat frame time tinggi, naikkan perlahan saat stabil.
- Bloom kecil hanya di laptop, atau di HP bila FPS cukup.
- Hentikan render saat tab tidak aktif.
- Tangani `webglcontextlost` dengan menampilkan poster.
- Ganti poster dengan screenshot adegan jadi.
- **Selesai jika:** semua target di bagian 2 lolos di HP sungguhan, bukan hanya emulator.

### Tahap 7: Deploy
- Set `base: '/lab/'` di Vite, unggah isi `dist/`.
- Aktifkan Brotli atau gzip, dan cache panjang untuk aset ber-hash.
- Tambahkan gambar Open Graph dan tautan dari halaman utama.

## 6. Prompt untuk Claude Code

**Prompt pertama:**

```
Baca RENCANA_3D.md sampai habis. Buat CATATAN_PROGRES.md berisi checklist
Tahap 0-7. Lalu kerjakan HANYA Tahap 0. Setelah selesai, jalankan build,
laporkan ukuran bundle gzip, catat keputusan di CATATAN_PROGRES.md, lalu
berhenti dan tunggu saya cek.
```

**Prompt tahap berikutnya (ganti N):**

```
Baca CATATAN_PROGRES.md dan RENCANA_3D.md. Kerjakan HANYA Tahap N.
Ambil screenshot ukuran 390x844 dan 1440x900, nilai hasilnya terhadap
kriteria selesai, dan perbaiki bila belum lolos. Jangan menambah dependency
tanpa bertanya. Perbarui CATATAN_PROGRES.md, lalu berhenti.
```

**Prompt khusus sebelum Tahap 3:**

```
Buktikan dulu alur bake dengan adegan uji: satu lantai dan satu kotak.
Ekspor GLB, bake di Blender headless, pasang lightmap, lalu bandingkan
screenshot Three.js dengan render Blender. Jangan sentuh adegan utama
sebelum uji ini cocok.
```

## 7. Rencana cadangan

Jika Tahap 3 macet, pakai ambient occlusion yang di-bake per vertex ditambah `HemisphereLight`. Hasilnya kurang realistis, tetapi tahap lain tetap bisa jalan dan bake bisa menyusul.
