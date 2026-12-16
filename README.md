# Sistem Informasi Peringatan Dini Kebakaran Lahan Gambut (SIP-Gambut Sabangau)

Proyek Ujian Akhir Semester (UAS) Mata Kuliah **Sistem Informasi Kehutanan**  
Program Studi Teknologi Rekayasa Perangkat Lunak, Politeknik Pertanian Negeri Samarinda

* **Nama Mahasiswa**: Muhammad Tang
* **NIM**: H243600323 (Digit terakhir: `3`)
* **Konsep Tampilan**: **Peta Lokasi Pengamatan** (Sasaran Pengguna: **Manajer Wilayah**)
* **URL Aplikasi (Vercel)**: [https://uas-sip-gambut-323.vercel.app](https://uas-sip-gambut-323.vercel.app)

---

## 1. Gambaran Konsep & Fitur Utama
Aplikasi web statis ini mengolah 192 pengamatan harian sensor hidrologi dan meteorologi lahan gambut **Sabangau, Kalimantan Tengah** menjadi informasi spasial dan operasional bagi Manajer Wilayah:
1. **Peta Lokasi Pengamatan Interaktif (Leaflet.js)**: Menampilkan titik stasiun pengamatan di kawasan Taman Nasional Sebangau / LAHG CIMTROP (`-2.3186° LS, 113.9014° BT`) lengkap dengan *popup* status risiko harian, indikator warna, kepatuhan ambang PP No. 57 Tahun 2016 (`-0,40 m`), dan penggeser waktu (Hari ke-1 s.d. ke-192).
2. **Visualisasi Data & Penanda Kekosongan Sensor (W1)**: Tabel interaktif dan grafik deret waktu Chart.js yang menyoroti titik data hilang (*missing values*).
3. **Imputasi & Evaluasi Akurasi Mandiri (W2–W3)**: Implementasi **Interpolasi Linier** dan **Natural Cubic Spline** yang diuji melalui penyembunyian acak 10% data diketahui menggunakan metrik **RMSE** dan **MAPE**.
4. **Proyeksi 4 Langkah ke Depan (W4)**: Proyeksi Muka Air Tanah (`h = 1..4` hari) menggunakan **Regresi Linier dari $N$ titik terakhir**.
5. **Klasifikasi Risiko & Rekomendasi (W5)**: Pembagian empat kelas risiko (**Rendah, Sedang, Tinggi, Ekstrem**) berbasis ambang kritis `-0,40 m` beserta aksi lapangan.
6. **Fitur Bonus**: Unggah berkas CSV baru dan ekspor hasil imputasi serta status risiko ke format CSV.

---

## 2. Cara Menjalankan Secara Lokal
1. Kloning repositori ini:
   ```bash
   git clone [https://github.com/Mattangh/uas-sip-gambut-323.git](https://github.com/Mattangh/uas-sip-gambut-323.git)
   cd uas-sip-gambut-323
