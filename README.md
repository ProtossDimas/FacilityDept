# Warehouse Control System

Sistem manajemen warehouse berbasis web: stok material & tools, pengambilan/pengembalian, transfer gudang, stock opname, asset register, maintenance alat, kebutuhan proyek, RAB & forecast, scan barcode/QR, serta login dengan persetujuan superadmin.

- **Frontend:** `index.html` (HTML/CSS/JS murni)
- **Backend:** `functions/[[catchall]].js` (Cloudflare Pages Function)
- **Database:** Google Spreadsheet (`Database_Warehouse_Control.xlsx` sebagai template)
- **Deploy:** GitHub → Cloudflare Pages

## Struktur repo

```
.
├── index.html
├── README.md
├── logo.jpg                  ← logo Anda (tampil di pojok kiri atas header)
├── lib/                      ← pemindai kamera, PDF, Excel (sudah termasuk, tanpa CDN)
│   ├── html5-qrcode.min.js
│   ├── jspdf.umd.min.js
│   ├── jspdf.plugin.autotable.min.js
│   └── xlsx.full.min.js
└── functions/
    └── [[catchall]].js      ← nama file persis begini, termasuk kurung siku
```

`Database_Warehouse_Control.xlsx` tidak perlu masuk repo. Cukup di-upload ke Google Drive (Langkah 2).

---

## Langkah 1 — Buat Service Account Google

Service account adalah "akun robot" yang dipakai function untuk membaca/menulis spreadsheet.

1. Buka <https://console.cloud.google.com> dan buat project baru (atau pakai yang ada).
2. Menu **APIs & Services → Library**, cari **Google Sheets API**, klik **Enable**.
3. Menu **IAM & Admin → Service Accounts → Create service account**. Isi nama bebas (mis. `warehouse-sync`), lalu **Done** (peran/role tidak perlu diisi).
4. Klik service account yang baru dibuat → tab **Keys → Add key → Create new key → JSON**. File JSON akan terunduh.
5. Buka file JSON itu dan catat dua nilai:
   - `client_email` (bentuknya `warehouse-sync@nama-project.iam.gserviceaccount.com`)
   - `private_key` (teks panjang diawali `-----BEGIN PRIVATE KEY-----`)

> File JSON ini rahasia. **Jangan** di-commit ke GitHub dan jangan dibagikan.

## Langkah 2 — Siapkan Spreadsheet

1. Upload `Database_Warehouse_Control.xlsx` ke Google Drive.
2. Klik kanan file → **Open with → Google Sheets**.
3. Di Google Sheets: **File → Save as Google Sheets** (wajib, agar menjadi Google Sheets asli dan bukan .xlsx).
4. Klik **Share**, tambahkan `client_email` dari Langkah 1 sebagai **Editor**, lalu kirim.
5. Salin **ID spreadsheet** dari URL:
   `https://docs.google.com/spreadsheets/d/`**`ID_ADA_DI_SINI`**`/edit`

Biarkan semua tab kosong. Data diisi oleh aplikasi. Jangan ubah nama tab, nama kolom header (baris 1), atau menyisipkan baris di atas header.

## Langkah 3 — Push ke GitHub

1. Buat repository baru (boleh private).
2. Masukkan `index.html`, `README.md`, `logo.jpg`, folder `lib/` (4 file), dan folder `functions/` dengan file `[[catchall]].js` di dalamnya.
3. Commit dan push ke branch `main`.

## Langkah 4 — Hubungkan ke Cloudflare Pages

1. Di dashboard Cloudflare: **Workers & Pages → Create → Pages → Connect to Git**, pilih repo tadi.
2. Pengaturan build:
   - **Framework preset:** None
   - **Build command:** kosongkan
   - **Build output directory:** `/` (atau kosongkan)
3. Klik **Save and Deploy**. Cloudflare otomatis mengenali folder `functions/`.

> Label menu Cloudflare bisa sedikit berbeda antar versi dashboard, tetapi alurnya sama.

## Langkah 5 — Isi Environment Variables

Di proyek Pages: **Settings → Variables and Secrets → Add**. Simpan semuanya dengan tipe **Secret**.

| Nama | Isi |
|---|---|
| `SPREADSHEET_ID` | ID spreadsheet dari Langkah 2 |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` | `client_email` dari file JSON |
| `GOOGLE_PRIVATE_KEY` | `private_key` dari file JSON, salin utuh dari `-----BEGIN` sampai `END PRIVATE KEY-----` (boleh dengan `\n` apa adanya) |
| `SESSION_SECRET` | String acak panjang, mis. hasil `openssl rand -hex 32` |
| `ADMIN_USERNAME` | Username akun **superadmin** |
| `ADMIN_PASSWORD` | Password akun **superadmin** (gunakan yang kuat) |

Setelah menyimpan, lakukan **redeploy** (Deployments → titik tiga → Retry deployment, atau push commit baru). Variabel hanya berlaku untuk deployment baru. Jika memakai Preview deployment, isi variabel yang sama untuk environment Preview.

## Langkah 6 — Login pertama

1. Buka URL `https://nama-proyek.pages.dev`.
2. Login dengan `ADMIN_USERNAME` dan `ADMIN_PASSWORD`.
3. Status di bawah menu sebelah kiri akan menampilkan **Tersinkron ✓**. Jika tab di spreadsheet belum lengkap, aplikasi membuatnya sendiri.

---

## Urutan mengisi data (pertama kali)

1. **Master Gudang**, **Master Personel**, **Master Supplier**, **Master Proyek**.
2. **Master Barang & Harga**: satu kode untuk satu jenis dan spesifikasi barang. Pilih jenis *Consumable* (habis pakai) atau *Reusable* (alat).
3. **Saldo Awal**: satu baris per kombinasi barang dan gudang.
4. **Asset Register**: satu baris per unit alat Reusable, dengan Asset ID unik (mis. `AST-0001`).
5. Setelah itu catat transaksi harian: Barang Masuk, Pengambilan, Pengembalian, Transfer.

Aturan penting:
- Pengambilan ditolak jika stok tidak cukup. Alat Reusable wajib Asset ID, satu baris per unit.
- Pengembalian hanya menambah stok jika statusnya *Masuk stok*.
- Transfer hanya mengubah stok setelah statusnya *Diterima*.
- Transaksi tidak dihapus. Gunakan status *Batal* agar tetap terlacak.

## Scan barang & cetak label

1. Menu **Cetak Label**: cetak barcode (Code 39) untuk barang dan Asset ID, lalu tempel ke fisik barang.
2. Menu **Scan Barang**: klik **Buka kamera** dan arahkan ke label, atau gunakan scanner USB/Bluetooth di kolom input lalu tekan Enter.
3. Hasil scan menampilkan stok, status alat, dan riwayat. Dari sana tersedia tombol **Tambah stok**, **Pengambilan**, dan **Pengembalian**.

Catatan:
- Kamera jalan di Windows, Android, iPhone/iPad (Safari atau Chrome), dan HarmonyOS/Huawei (Huawei Browser atau Chrome). Wajib HTTPS (Cloudflare Pages sudah HTTPS) dan izin kamera dari browser.
- Jika kamera langsung diblokir (mis. dibuka dari dalam aplikasi chat/media sosial), pakai tombol **Foto barcode**: ambil foto label lalu aplikasi membacanya. Scanner USB/Bluetooth juga tetap bisa.
- Cetak label dengan lebar minimal sekitar 5 cm dan tinta/kontras jelas supaya mudah terbaca kamera.
- Gunakan kode yang hanya berisi `A-Z`, `0-9`, dan `- . $ / + %`. Karakter lain (mis. `_`) tidak bisa dibuatkan barcode.

## Logo

Taruh file `logo.jpg` di root repo (sejajar `index.html`). Logo tampil di pojok kiri atas header. Jika file belum ada, otomatis tampil kotak merah sebagai pengganti. Tinggi logo disesuaikan ke 32 px, jadi pakai gambar yang lebar-tinggi proporsional.

## Notifikasi & peringatan

Ikon lonceng di header (dengan angka) dan kartu **Peringatan** di Dashboard menampilkan alarm otomatis, diurutkan dari yang paling mendesak. Klik satu peringatan untuk langsung membuka menu terkait.

| Tingkat | Peringatan |
|---|---|
| Kritis (merah) | Stok minus; stok habis (barang ber-minimum); alat lewat tempo pengembalian; alat hilang; servis alat terlambat |
| Peringatan (kuning) | Perlu restock (stok ≤ minimum); selisih opname belum disetujui; stok kurang untuk kebutuhan proyek ≤ 7 hari; servis alat ≤ 7 hari; alat rusak berat berstatus Tersedia; maintenance berjalan > 14 hari; transfer berstatus Dikirim ≥ 2 hari |
| Info (abu-abu) | Lembar opname belum diisi ≥ 3 hari; gudang belum pernah / > 90 hari tidak di-opname; barang aktif belum punya harga |

Peringatan dihitung ulang setiap kali data berubah. Notifikasi hanya tampil saat aplikasi dibuka (belum ada push ke HP). Batas angka (7 hari, 14 hari, 90 hari, dst.) bisa diubah di fungsi `alerts()` pada `index.html`.

## Ubah qty cepat lewat scan

Setelah scan barang **Consumable**, muncul panel *Ubah qty cepat*: pilih gudang, atur qty dengan tombol − / +, pilih personel (dan proyek bila perlu), lalu klik **+ Tambah qty** atau **− Kurangi qty**.

- Tambah qty tercatat sebagai transaksi **Barang Masuk**, kurangi qty sebagai **Pengambilan** (status Dipakai). Jadi stok, riwayat, dan peringatan ikut terhitung otomatis.
- Pengurangan ditolak bila stok di gudang itu tidak cukup.
- Tombol **Scan berikutnya** membuka kamera lagi untuk barang selanjutnya.
- Isi **Master Personel** dulu, karena pengambil/penerima wajib terdaftar.
- Alat Reusable (scan Asset ID) tetap memakai tombol Pengambilan/Pengembalian per unit.

## Stock opname

1. Menu **Stock Opname → Buat lembar opname**, masukkan kode gudang.
2. Isi kolom **Stok Fisik** langsung di tabel. Selisih dihitung otomatis.
3. Buka tiap baris, isi *Disetujui Oleh* dan ubah status menjadi *Disetujui*. Selisih yang disetujui masuk ke penyesuaian stok, dan baris tersebut terkunci.
4. Gunakan **Cetak** untuk lembar kerja, dan **CSV** untuk arsip.

## Akun & role

| Role | Hak akses |
|---|---|
| **superadmin** | Akun dari `ADMIN_USERNAME`. Semua fitur, plus kelola pengguna dan setujui permintaan akun. |
| **admin** | Semua fitur data, termasuk Restore JSON, Reset, dan Data contoh. Tidak bisa kelola akun. |
| **staff** | Transaksi dan melihat data. Tidak ada Restore/Reset. |

Membuat akun:
1. Calon pengguna klik **Belum punya akun? Ajukan akun baru** di halaman login, isi nama, username, dan password (min 8 karakter).
2. Permintaan masuk ke tab `regs`. Selama belum disetujui, pemohon belum bisa login.
3. Superadmin buka **Kelola Pengguna**, pilih role, lalu klik **Setujui** atau **Tolak**.
4. Superadmin juga bisa **Buat akun langsung**. Memakai username yang sudah ada berarti mereset password akun itu.

Jika superadmin lupa password: ubah `ADMIN_PASSWORD` di Cloudflare lalu redeploy.

## Ekspor data & backup

- Setiap menu data (transaksi, master, monitoring stok, RAB & forecast) punya tombol **Excel** dan **PDF** untuk mengunduh isinya. Dashboard tidak punya tombol ekspor.
- Menu Audit Log sudah dihapus dari web, tetapi setiap perubahan tetap dicatat otomatis di tab `log` pada spreadsheet (jangan dihapus).
- Google Sheets menyimpan riwayat versi (File → Version history) sebagai lapisan backup, dan lembar spreadsheet itu sendiri adalah salinan data lengkap.
- Admin/superadmin masih punya **Restore JSON**, **Muat data contoh**, dan **Reset semua** di grup *Admin* pada menu kiri. Reset langsung menimpa isi spreadsheet.

## Agar data tidak bentrok

- Setiap perubahan menimpa satu tab penuh (*last write wins*). Hindari mengedit spreadsheet manual saat aplikasi dipakai.
- Data dimuat ulang otomatis dari spreadsheet setiap kali Anda kembali ke tab/aplikasi. Jika dua orang bekerja bersamaan, simpan pekerjaan lalu pindah tab sebentar untuk menyegarkan.
- Boleh menambah tab laporan sendiri di spreadsheet, asalkan namanya tidak sama dengan tab yang dipakai aplikasi.
- Tab `users` dan `regs` berisi hash password. Batasi siapa yang boleh membuka spreadsheet.

## Keamanan yang disarankan

- Aktifkan **Rate limiting rule** di Cloudflare (**Security → WAF → Rate limiting rules**) untuk path `/api/login` dan `/api/register`, karena form pengajuan akun terbuka untuk umum.
- Pakai password superadmin yang panjang dan unik.
- Jangan commit file JSON service account atau file `.dev.vars` ke GitHub (tambahkan ke `.gitignore`).

## Uji di komputer sendiri (opsional)

1. Buat file `.dev.vars` di root proyek:
   ```
   SPREADSHEET_ID=...
   GOOGLE_SERVICE_ACCOUNT_EMAIL=...
   GOOGLE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
   SESSION_SECRET=...
   ADMIN_USERNAME=...
   ADMIN_PASSWORD=...
   ```
2. Jalankan `npx wrangler pages dev .` lalu buka alamat yang ditampilkan.

## Troubleshooting

| Pesan / gejala | Penyebab & solusi |
|---|---|
| `Environment variable belum diisi: ...` | Variabel belum diisi atau belum redeploy. Cek Langkah 5. |
| `Auth Google gagal ...` | `GOOGLE_PRIVATE_KEY` salah salin. Salin ulang utuh dari file JSON, lalu redeploy. |
| `Sheets 403 ...` | Spreadsheet belum di-share ke `client_email` sebagai Editor, atau Google Sheets API belum di-Enable. |
| `Sheets 404 ...` | `SPREADSHEET_ID` salah, atau file masih berformat .xlsx dan belum disimpan sebagai Google Sheets. |
| `Sheets 400 ... Unable to parse range` | Nama tab diubah. Kembalikan ke nama aslinya (lihat tab README di spreadsheet). |
| Login berhasil lalu langsung keluar | Akses lewat HTTP atau domain yang tidak HTTPS. Gunakan alamat `https://`. |
| `Gagal sinkron: ...` di sidebar | Cek pesan error-nya (biasanya salah satu di atas). Perubahan akan dicoba kirim ulang pada penyimpanan berikutnya. |
| Kamera tidak muncul | Izinkan akses kamera di browser, pastikan alamat `https://`, buka di browser biasa (bukan di dalam aplikasi lain), atau pakai tombol Foto barcode / scanner USB. |
| Tombol Excel/PDF/Kamera error `Gagal memuat /lib/...` | Folder `lib/` belum ikut di-commit ke GitHub. |
| Tidak bisa membuat key service account | Kebijakan organisasi Google Cloud memblokirnya. Minta admin organisasi mengizinkan pembuatan key. |
| Pemohon akun bilang tidak bisa login | Periksa apakah permintaannya sudah disetujui di Kelola Pengguna. |

## Daftar tab spreadsheet

`items`, `wh`, `proj`, `ppl`, `sup`, `open`, `in`, `out`, `ret`, `trf`, `opn`, `ast`, `mnt`, `req`, `log`, `users`, `regs`
