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

1. Tempel URL HTTPS halaman utama repo publik di kolom **URL repo GitHub publik** di bagian atas kantor, misalnya `https://github.com/owner/repo`.
2. Klik **Analisis repo**, konfirmasi izin, lalu klik **Mulai analisis**. Setelah selesai, GitGuild memuat replay dari kelima meja secara otomatis.

Server pengembangan mengunduh snapshot branch default yang tersedia di GitHub, lalu menjalankan CLI Rust. Isi audit mengikuti commit yang telah dipublikasikan di branch tersebut. Audit berbasis aturan berjalan tanpa akun atau API key. Berkas sementara dibersihkan setelah audit. Unduh laporan atau blueprint dari tab hasil untuk menyimpannya. [Panduan arsip GitHub](https://docs.github.com/en/repositories/working-with-files/using-files/downloading-source-code-archives)

Unduhan arsip dibatasi 25 MiB, serta 5.000 entri dan 32 MiB setelah dibuka. Pipeline Rust kemudian menerapkan batas inventaris audit. Versi hosting statis menyediakan demo dan **Impor replay**. Untuk menyimpan berkas `events.jsonl` dan state langsung di disk, gunakan CLI Rust.

### Ringkasan Gemini di audit browser

Salin `.env.example` ke `.env.local` di root GitGuild jika file tersebut belum ada. Isi `GEMINI_API_KEY` dengan key Anda dan `GEMINI_MODEL` dengan ID model yang tersedia di proyek AI Studio. Mulai ulang `npm.cmd run dev`, lalu centang **Ringkasan Gemini** di dialog audit. Gunakan konfigurasi server dengan nama variabel sesuai contoh agar credential tetap di server lokal. [Konfigurasi Gemini](https://ai.google.dev/gemini-api/docs/api-key)

Gemini menerima metrik agregat dan prioritas yang sudah dipilih Rust. Ringkasannya muncul di Gap Analyst ketika respons valid. Audit dengan temuan credential atau cakupan kosong tetap memakai aturan lokal. Galat jaringan atau kuota juga mengembalikan hasil aturan dan blueprint. [Kontrak replay](DATA_CONTRACT.md)

### CLI Rust

Dengan toolchain Rust, jalankan audit terhadap direktori lokal yang diizinkan. Pilih direktori keluaran di luar target audit dan di luar `public/`.

```powershell
cargo run --locked -p gitguild-cli -- audit --path src --repo-id local/gitguild-src --output-dir .qa/runs
```

CLI mencetak path ke `.qa/runs/<run_id>/events.jsonl`. Impor berkas itu lewat **Impor replay** untuk melihat sepuluh event dari lima meja. `analysis_state.json` dan `MISSION_CHALLENGE.md` berada dalam direktori run yang sama. Tanpa `--output-dir`, CLI memakai subdirektori `GitGuild` di folder sementara sistem. Audit lokal berjalan tanpa `.env` dan memakai aturan deterministik untuk misi. [Panduan backend Rust](RUST_BACKEND.md)

#### Ringkasan Gemini dari CLI

Isi `GEMINI_API_KEY` dan `GEMINI_MODEL` di `.env.local`, lalu sertakan `--env-file`. Jalankan dari checkout GitGuild dengan Node.js 22.12 atau lebih baru. Adapter Gemini dipakai bersama oleh CLI dan server pengembangan. Variabel proses, jika ada, didahulukan dari nilai dalam file.

```powershell
cargo run --locked -p gitguild-cli -- audit --path crates/gitguild-cli/src --env-file .env.local --output-dir .qa/runs
```

`--env-file .env.local` juga dapat ditulis sebelum `audit`. Gunakan `--offline` untuk menjalankan aturan lokal ketika opsi konfigurasi diberikan. Saat ada temuan Sentry atau bukti belum cukup, CLI tetap memakai aturan. Cek `generation_mode` pada `synthesis` di `analysis_state.json`. Nilai `gemini` menandakan ada `ai_explanation` yang sudah divalidasi. Saat permintaan gagal, nilai tetap `template` dan `fallback_reason` menjelaskan penyebabnya. Data yang sama tersedia di event Gap Analyst.

Jika perintah atau panel Gap Analyst menampilkan masalah koneksi, periksa akses HTTPS dari mesin yang menjalankan audit. Jalankan probe ini tanpa API key.

```powershell
curl.exe --max-time 10 -sS -o NUL -w '%{http_code}' https://generativelanguage.googleapis.com/
```

Kode HTTP menunjukkan host dapat dijangkau dari `curl`. Nilai `000` disertai pesan galat berarti probe belum menerima respons HTTP. Ulangi audit setelah koneksi tersedia untuk memeriksa akses key, model, dan kuota.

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

`npm.cmd run build` menghasilkan aset statis di `dist/`. Uji build lokal dengan `npm.cmd run preview` atau Playwright. **Verify frontend** di GitHub menguji build. Setelah push ke `main`, **Check Cloudflare production** memeriksa apakah [gitguild.pages.dev](https://gitguild.pages.dev/) sudah menyajikan SHA commit tersebut. Tab **Deployments** proyek `gitguild` di Cloudflare Pages menyimpan status dan log penerbitan.

Di **Settings → Build**, cocokkan pengaturan proyek Git-integrated dengan checkout ini. [Integrasi Git Cloudflare](https://developers.cloudflare.com/pages/configuration/git-integration/) · [Pengaturan build](https://developers.cloudflare.com/pages/configuration/build-configuration/)

| Pengaturan | Nilai |
| --- | --- |
| Git repository | `Tianhts/GitGuild` |
| Production branch | `main`, dengan automatic production deployments aktif |
| Root directory | Kosong agar build berjalan dari root repo |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Node.js | Ikuti `.node-version`. Jika ada override `NODE_VERSION` di Cloudflare, samakan dengan file tersebut |

Jika situs tampak tertinggal, cocokkan SHA pada deployment **Production** dengan commit terbaru di `main`. Jika commit sudah tercatat sebagai gagal, buka log build lalu ulangi deployment tersebut setelah memperbaiki penyebabnya. Jika commit belum tercatat, periksa akses integrasi Git, pengaturan branch produksi, dan build watch paths. Perubahan pada preview branch memiliki URL terpisah. [Troubleshooting build Cloudflare](https://developers.cloudflare.com/pages/configuration/git-integration/troubleshooting/)

Footer situs menampilkan **Build** dengan SHA pendek dan tautan ke commit GitHub. Untuk memeriksa SHA lengkap, bandingkan `sha` pada endpoint publik dengan `origin/main`. Build menggunakan SHA checkout Cloudflare Pages, GitHub Actions, atau Git lokal. Cloudflare bisa mengirim halaman `index.html` dengan HTTP 200 jika `/version.json` tidak tersedia. Jika log menyebut respons HTML, cocokkan commit deployment aktif dan periksa apakah build mengunggah `dist/version.json`. [Fallback halaman statis Cloudflare](https://developers.cloudflare.com/pages/configuration/serving-pages/#single-page-application-spa-rendering)

```powershell
git ls-remote origin refs/heads/main
curl.exe --fail --silent --show-error https://gitguild.pages.dev/version.json
```

Jika integrasi Git tidak memublikasikan build, **Actions → Check Cloudflare production → Run workflow** di branch `main` memiliki pilihan `publish` untuk mengunggah `dist/` ke proyek `gitguild`. Tambahkan `CLOUDFLARE_ACCOUNT_ID` dan `CLOUDFLARE_API_TOKEN` sebagai Actions secrets. Token memerlukan izin **Cloudflare Pages Edit** untuk akun proyek. Gunakan unggah manual saat build otomatis tidak sedang berjalan. [Panduan unggah Cloudflare](https://developers.cloudflare.com/pages/how-to/use-direct-upload-with-continuous-integration/)

Pada Cloudflare Pages, uji perubahan UI lewat demo dan **Impor replay**. Untuk melihat pesan fallback Gemini, impor replay dengan `fallback_reason` pada event Gap Analyst. Audit repo GitHub dan panggilan Gemini menggunakan `/api/audit` di server Vite lokal. Menjalankan alur itu di situs publik memerlukan backend yang dihosting.

Gunakan fixture ilustratif untuk publikasi demo. Simpan audit nyata di direktori keluaran lokal dan review file yang akan masuk ke `public/`, karena Vite menyertakan isinya ke build statis.

## Pemecahan masalah

| Gejala | Pemeriksaan |
| --- | --- |
| Form audit meminta server pengembangan | Jalankan `npm.cmd run dev` dan akses alamat localhost yang dicetak Vite. Di hosting statis, putar demo atau pilih **Impor replay** |
| Snapshot GitHub gagal diunduh | Cek URL HTTPS halaman utama repo, visibilitas publik, branch default, dan koneksi. Untuk repo yang melampaui batas arsip, pilih repo publik yang lebih kecil |
| Browser menolak berkas replay | Cek versi, pasangan `agent_id` dan `stage`, satu `run_id` dan `repo` per file, serta JSON yang valid di setiap baris |
| Hanya dua meja memiliki data | Replay itu mungkin berasal dari CLI lama. Jalankan audit dengan CLI terbaru dan impor berkas dari direktori run yang dicetak |
| Muncul panel fallback | WebGL gagal dibuat. Gunakan panel replay untuk memeriksa data, lalu ikuti panduan diagnostik browser di [Playwright](PLAYWRIGHT.md) |
| Direktori run gagal dibuat | Periksa izin tulis, ruang disk, dan lokasi `--output-dir`. Pilih direktori induk di luar target audit dan `public/` |
