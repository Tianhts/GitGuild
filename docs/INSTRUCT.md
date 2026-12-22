# Runbook pengembangan GitGuild

Jalankan perintah dari root repo. Contoh memakai PowerShell dan `npm.cmd`. Di Linux atau macOS, gunakan `npm` dan path executable sesuai sistem.

## Mulai dari checkout

### Frontend dan replay

Gunakan Node.js 22 versi 22.12 atau lebih baru, npm, dan Git. Pasang versi dependensi dari lockfile, lalu jalankan Vite.

```powershell
npm.cmd ci
npm.cmd run dev
```

Buka alamat yang dicetak Vite, biasanya `http://localhost:5173`. Pilih satu demo, jalankan replay, dan unduh blueprint setelah Architect selesai. Tiga demo di `public/demo/` merupakan fixture sintetis yang siap dipakai tanpa API key. Gunakan **Impor replay** untuk memeriksa output audit lokal.

### Audit repo dari browser

Pasang toolchain Rust agar Cargo tersedia, lalu jalankan `npm.cmd ci` dan `npm.cmd run dev` dari root repo. Buka alamat lokal yang dicetak Vite.

1. Klik **Analisis repo**.
2. Pilih **URL GitHub** dan masukkan URL HTTPS halaman utama repo publik, misalnya `https://github.com/owner/repo`. Audit mengambil snapshot branch default. Untuk arsip yang sudah ada, pilih **Upload ZIP** dan pilih berkas maksimal **25 MiB**. Di GitHub, unduh arsip dari **Code → Download ZIP**. [Panduan arsip GitHub](https://docs.github.com/en/repositories/working-with-files/using-files/downloading-source-code-archives)
3. Konfirmasi bahwa Anda memiliki izin untuk menganalisis repo, lalu klik **Mulai analisis**. Setelah selesai, GitGuild memuat replay dari kelima meja secara otomatis.

Server pengembangan menerima permintaan audit dari browser lokal dan menjalankan CLI Rust untuk Anda. Audit berjalan tanpa akun atau API key. Mode URL membutuhkan koneksi ke GitHub. Berkas sementara dibersihkan setelah audit, dan hasil replay tampil di tab yang sedang digunakan. Unduh laporan atau blueprint dari UI untuk menyimpan hasilnya.

Input arsip dibatasi 5.000 entri dan 32 MiB setelah dibuka. Pipeline Rust kemudian menerapkan batas inventaris audit. Versi hosting statis menyediakan demo dan **Impor replay**. Untuk menyimpan berkas `events.jsonl` dan state langsung di disk, gunakan CLI Rust.

### CLI Rust

Dengan toolchain Rust, jalankan audit terhadap direktori lokal yang diizinkan. Pilih direktori keluaran di luar target audit dan di luar `public/`.

```powershell
cargo run --locked -p gitguild-cli -- audit --path src --repo-id local/gitguild-src --output-dir .qa/runs
```

CLI mencetak path ke `.qa/runs/<run_id>/events.jsonl`. Impor berkas itu lewat **Impor replay** untuk melihat sepuluh event dari lima meja. `analysis_state.json` dan `MISSION_CHALLENGE.md` berada dalam direktori run yang sama. Tanpa `--output-dir`, CLI memakai subdirektori `GitGuild` di folder sementara sistem. Audit lokal berjalan tanpa `.env` dan memakai aturan deterministik untuk misi. [Panduan backend Rust](RUST_BACKEND.md)

## Tes sebelum review

Pilih cakupan sesuai perubahan. Kode replay, UI, dan konfigurasi frontend diperiksa dengan perintah berikut.

```powershell
npm.cmd test
npm.cmd run build
npm.cmd run test:e2e:install
npm.cmd run test:e2e
```

Perintah instalasi browser diperlukan pada setup awal. Detail browser, trace, dan screenshot ada di [panduan Playwright](PLAYWRIGHT.md).

Untuk backend atau kontrak lintas lapisan, jalankan suite Cargo.

```powershell
cargo test --workspace --locked
```

Jika payload berubah, tambahkan atau perbarui fixture sintetis yang dapat dibaca keduanya dan uji sampai nilai yang diharapkan muncul pada panel. Gunakan ID di [registry pekerja](../src/agents.js) dan nama field di [kontrak event](DATA_CONTRACT.md).

## Perbarui snapshot pasar

Market Radar memakai snapshot ilustratif dari `data/hn_jobs_snapshot.json` yang dibundel saat kompilasi. Gunakan `--snapshot <PATH>` untuk memilih snapshot lokal lain. Snapshot harus memiliki tanggal, jenis snapshot, sumber, daftar lowongan dengan `text`, dan `sample_size` yang sama dengan jumlah entri. Untuk `snapshot_kind: "curated"`, beri setiap entri `source_url` berawalan HTTPS. Catat periode dan cara memilih sampel agar pembaca dapat menafsirkan hasil pencocokan. Demo browser memiliki data sintetisnya sendiri.

## Build dan verifikasi hosting

`npm.cmd run build` menghasilkan aset statis di `dist/`. Uji build lokal dengan Playwright. Untuk Cloudflare Pages, cocokkan perintah build dan direktori keluaran dengan pengaturan proyek, lalu periksa status dan log build di Cloudflare. Workflow `deploy.yml` di repo saat ini mencatat sinyal melalui output teks. `wrangler.json` di checkout saat ini berisi fragmen non-JSON sehingga perlu diperbaiki sesuai konfigurasi proyek sebelum dipakai Wrangler. [Konfigurasi Git Cloudflare Pages](https://developers.cloudflare.com/pages/configuration/git-integration/)

Gunakan fixture ilustratif untuk publikasi demo. Simpan audit nyata di direktori keluaran lokal dan review file yang akan masuk ke `public/`, karena Vite menyertakan isinya ke build statis.

## Pemecahan masalah

| Gejala | Pemeriksaan |
| --- | --- |
| Form audit meminta server pengembangan | Jalankan `npm.cmd run dev` dan akses alamat localhost yang dicetak Vite. Di hosting statis, putar demo atau pilih **Impor replay** |
| GitHub atau ZIP gagal dibuka | Cek URL HTTPS repo publik dan koneksi, atau unduh kembali ZIP. Pastikan arsip sesuai batas ukuran yang ditampilkan |
| Browser menolak berkas replay | Cek versi, pasangan `agent_id` dan `stage`, satu `run_id` dan `repo` per file, serta JSON yang valid di setiap baris |
| Hanya dua meja memiliki data | Replay itu mungkin berasal dari CLI lama. Jalankan audit dengan CLI terbaru dan impor berkas dari direktori run yang dicetak |
| Muncul panel fallback | WebGL gagal dibuat. Gunakan panel replay untuk memeriksa data, lalu ikuti panduan diagnostik browser di [Playwright](PLAYWRIGHT.md) |
| Direktori run gagal dibuat | Periksa izin tulis, ruang disk, dan lokasi `--output-dir`. Pilih direktori induk di luar target audit dan `public/` |
