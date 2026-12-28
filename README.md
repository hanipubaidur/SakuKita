# SakuKita

Aplikasi statis HTML, CSS, dan JavaScript untuk tabungan pasangan dan cashflow. Tidak membutuhkan npm atau proses build. Demo lokal menyimpan perubahan hanya di browser perangkat tersebut.

## Menyiapkan Google Sheets

1. Buat Google Sheets baru. Dari menu **Extensions → Apps Script**, tempel seluruh isi `apps-script/Code.gs` ke `Code.gs` dan simpan.
2. Buka **Project Settings → Script properties → Add script property**. Isi nama `ACCESS_TOKEN` dan buat nilai passcode yang panjang dan sulit ditebak. Passcode tidak dimasukkan ke repository.
3. Kembali ke editor Apps Script, pilih fungsi `setupSheets`, lalu klik **Run**. Berikan izin akses spreadsheet saat diminta. Fungsi ini membuat tab dan header yang diperlukan.
4. Deploy lewat **Deploy → New deployment → Web app**. Pilih **Execute as: Me** dan **Who has access: Anyone**, lalu deploy dan selesaikan izin Google. Salin URL deployment yang berakhir `/exec`.
5. Buka situs, masukkan URL dan passcode. URL spreadsheet dapat disimpan dari **Pengaturan → Profil & target**.

## GitHub Pages

1. Buat repository GitHub dan push `index.html`, `css/`, `js/`, serta `apps-script/` (README ini opsional). Semua asset frontend memakai relative path agar dapat berjalan di subpath repository.
2. Pada repository, buka **Settings → Pages**. Di **Build and deployment**, pilih **Deploy from a branch**, branch `main`, dan folder `/(root)`, lalu **Save**.
3. Setelah GitHub Pages selesai menerbitkan situs, buka URL yang ditampilkan GitHub. Pilih **Lihat Demo (Mode Lokal)** atau masukkan konfigurasi Apps Script.

## Catatan penggunaan dan keamanan

- Browser mengirim POST dengan `Content-Type: text/plain;charset=utf-8`; Apps Script memeriksa passcode pada setiap permintaan dan memakai script lock untuk operasi data.
- Akses publik `Anyone` diperlukan agar situs GitHub Pages dapat terhubung. Jaga passcode seperti kredensial: siapa pun yang memilikinya dapat membaca dan mengubah data spreadsheet. Simpan backup JSON berkala.
- Setoran di tab Tabungan tercatat sebagai transfer pada Cashflow. Menghapus pos yang mempunyai setoran ditolak sampai setoran dihapus lebih dahulu.
- `setupSheets()` menyimpan ID spreadsheet ke Script Properties sebagai `BOOK_ID`. Jika properti itu terhapus, jalankan fungsi setup kembali dari spreadsheet terkait.
- Jika API membalas `Invalid argument: id`, buka Apps Script dari spreadsheet yang benar, jalankan `setupSheets()`, lalu buka **Deploy → Manage deployments → Edit → New version → Deploy**.
- Versi starter menyimpan satu catatan Apps Script untuk satu spreadsheet. Untuk memakai pasangan berbeda dengan project Apps Script yang sama, buat deployment/project terpisah.
- Untuk fitur kategori tabungan dan rekening, perbarui seluruh isi `apps-script/Code.gs` di editor Apps Script, jalankan `setupSheets()` sekali, lalu **Deploy → Manage deployments → Edit → New version → Deploy**. Header baru yang diperlukan: `Savings_Goals` menambahkan `goal_type`, `default_account_owner`, `default_account_name`; `Savings_Deposits` menambahkan `account_owner`, `account_name`. Setup menyisipkan/menambahkan kolom dan mempertahankan baris lama; goal lama diklasifikasikan sebagai `Nikah`.

## Sumber dana (API 3)

Perbarui Code.gs, jalankan setupSheets() untuk menambahkan kolom funding_source di Savings_Deposits, lalu pilih Terapkan ? Kelola deployment ? pensil ? Versi baru ? Terapkan pada deployment aktif agar URL tetap sama.

Tabungan ? Setor memilih uang pribadi (personal). Cashflow ? Transfer ke tabungan memilih saldo bersama (shared). Keduanya menambah tabungan, hanya shared mengurangi saldo tersedia dan masuk rasio menabung dari pemasukan bersama. Setoran lama tanpa sumber tetap dihitung sebagai shared. Ubah lewat Tabungan ? Riwayat Setoran ? pensil ? Sumber dana.
