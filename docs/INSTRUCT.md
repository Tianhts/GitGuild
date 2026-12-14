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

### CLI Rust awal

Checkout ini menyediakan CLI Rust untuk audit lokal. Perintah `audit` masih menulis ke `public/events.jsonl` relatif terhadap direktori kerja, jadi jalankan dari direktori percobaan di luar target audit. Pakai toolchain Rust dan `Cargo.lock`.

```powershell
$projectRoot = (Get-Location).Path
$auditDir = Join-Path $projectRoot '.qa/rust-audit'
New-Item -ItemType Directory $auditDir -Force | Out-Null
Push-Location $auditDir
try {
    cargo run --manifest-path (Join-Path $projectRoot 'Cargo.toml') --locked -p gitguild-cli -- audit --path (Join-Path $projectRoot 'src')
} finally {
    Pop-Location
}
```

Hasil percobaan ada di `.qa/rust-audit/public/events.jsonl` dan berisi empat event dasar Profiler dan Sentry. Gunakan fixture sintetis di `public/demo/` untuk memeriksa lima meja. CLI saat ini menerima path lokal dan berjalan tanpa `.env`. Tahap audit lengkap, prosedur konfigurasi, dan kriteria selesai tercatat di [panduan pengembangan backend Rust](RUST_BACKEND.md).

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

`data/hn_jobs_snapshot.json` adalah snapshot ilustratif untuk pengembangan Market Radar Rust. Kumpulan lokal harus memiliki tanggal, jenis snapshot, sumber, daftar lowongan dengan `text`, dan `sample_size` yang sama dengan jumlah entri. Untuk `snapshot_kind: "curated"`, beri setiap entri `source_url` berawalan HTTPS. Catat periode dan cara memilih sampel agar pembaca dapat menafsirkan hasil pencocokan. Demo browser memiliki data sintetisnya sendiri.

## Build dan verifikasi hosting

`npm.cmd run build` menghasilkan aset statis di `dist/`. Uji build lokal dengan Playwright. Untuk Cloudflare Pages, cocokkan perintah build dan direktori keluaran dengan pengaturan proyek, lalu periksa status dan log build di Cloudflare. Workflow `deploy.yml` di repo saat ini mencatat sinyal melalui output teks. `wrangler.json` di checkout saat ini berisi fragmen non-JSON sehingga perlu diperbaiki sesuai konfigurasi proyek sebelum dipakai Wrangler. [Konfigurasi Git Cloudflare Pages](https://developers.cloudflare.com/pages/configuration/git-integration/)

Gunakan fixture ilustratif untuk publikasi demo. Simpan audit nyata di direktori keluaran lokal dan review file yang akan masuk ke `public/`, karena Vite menyertakan isinya ke build statis.

## Pemecahan masalah

| Gejala | Pemeriksaan |
| --- | --- |
| Browser menolak berkas replay | Cek versi, pasangan `agent_id` dan `stage`, satu `run_id` dan `repo` per file, serta JSON yang valid di setiap baris |
| Hanya dua meja memiliki data | Audit Rust awal mencakup Profiler dan Sentry. Pakai fixture sintetis lima meja untuk menguji replay lengkap |
| Muncul panel fallback | WebGL gagal dibuat. Gunakan panel replay untuk memeriksa data, lalu ikuti panduan diagnostik browser di [Playwright](PLAYWRIGHT.md) |
| Berkas audit terpotong atau tertimpa | Jalankan CLI awal dari direktori percobaan baru. Gunakan fixture demo saat memeriksa alur replay hingga Architect |
