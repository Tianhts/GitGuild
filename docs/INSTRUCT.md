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

### Pipeline Python lengkap

Gunakan Python 3.11+ dan Git. Buat lingkungan virtual jika belum ada.

```powershell
py -m venv backend/venv
.\backend\venv\Scripts\python.exe -m pip install -r backend/requirements.txt
```

Untuk audit lokal, pilih direktori sendiri dan tulis output ke luar direktori yang dipindai. Contoh ini membaca `src/`, sehingga `.qa/audit/` merupakan lokasi keluaran yang terpisah.

```powershell
.\backend\venv\Scripts\python.exe -B backend/pipeline.py --repo local/gitguild-src --local-path src --output .qa/audit/events.jsonl
```

Untuk repo publik GitHub milik sendiri atau yang diizinkan, ganti `OWNER/REPO` dengan identitas repo.

```powershell
.\backend\venv\Scripts\python.exe -B backend/pipeline.py --repo OWNER/REPO --confirm-ownership --output .qa/audit/events.jsonl
```

Run lengkap menghasilkan `events.jsonl`, `analysis_state.json`, dan `MISSION_CHALLENGE.md` dalam direktori keluaran. Buka JSONL melalui **Impor replay**. Cocokkan `run_id` untuk memastikan artefak berasal dari run yang sama, terutama setelah kegagalan.

Mode aturan aktif saat `GEMINI_API_KEY` atau `GEMINI_MODEL` kosong. Jika memakai Gemini, isi kedua variabel secara lokal lewat environment atau `backend/.env` berdasarkan [contoh konfigurasi](../backend/.env.example). Gunakan model yang tersedia pada proyek Anda. [Kuota AI Studio](https://aistudio.google.com/rate-limit)

### CLI Rust awal

Pakai toolchain Rust dan `Cargo.lock` untuk memeriksa implementasi awal. Jalankan audit dari direktori kerja terpisah karena `audit` membuat `public/events.jsonl` relatif terhadap direktori kerja.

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

Hasil percobaan ada di `.qa/rust-audit/public/events.jsonl` dan berisi empat event Profiler dan Sentry. Gunakan pipeline Python jika memerlukan hasil hingga Architect.

## Tes sebelum review

Pilih cakupan sesuai perubahan. Kode replay, UI, dan konfigurasi frontend diperiksa dengan perintah berikut.

```powershell
npm.cmd test
npm.cmd run build
npm.cmd run test:e2e:install
npm.cmd run test:e2e
```

Perintah instalasi browser diperlukan pada setup awal. Detail browser, trace, dan screenshot ada di [panduan Playwright](PLAYWRIGHT.md).

Untuk backend atau kontrak lintas lapisan, jalankan suite produsen yang relevan.

```powershell
cargo test --workspace --locked
.\backend\venv\Scripts\python.exe -B -m unittest discover -s backend/tests -v
```

Jika payload berubah, tambahkan atau perbarui fixture sintetis yang dapat dibaca keduanya dan uji sampai nilai yang diharapkan muncul pada panel. Gunakan ID di [registry pekerja](../src/agents.js) dan nama field di [kontrak event](DATA_CONTRACT.md).

## Perbarui snapshot pasar

Matcher Python membaca `backend/data/hn_jobs_snapshot.json`. Kumpulan lokal harus memiliki tanggal, jenis snapshot, sumber, daftar lowongan dengan `text`, dan `sample_size` yang sama dengan jumlah entri. Untuk `snapshot_kind: "curated"`, beri setiap entri `source_url` berawalan HTTPS. Catat periode dan cara memilih sampel agar pembaca dapat menafsirkan hasil pencocokan. Demo browser memiliki data sintetisnya sendiri.

## Build dan verifikasi hosting

`npm.cmd run build` menghasilkan aset statis di `dist/`. Uji build lokal dengan Playwright. Untuk Cloudflare Pages, cocokkan perintah build dan direktori keluaran dengan pengaturan proyek, lalu periksa status dan log build di Cloudflare. Workflow `deploy.yml` di repo saat ini mencatat sinyal melalui output teks. `wrangler.json` di checkout saat ini berisi fragmen non-JSON sehingga perlu diperbaiki sesuai konfigurasi proyek sebelum dipakai Wrangler. [Konfigurasi Git Cloudflare Pages](https://developers.cloudflare.com/pages/configuration/git-integration/)

Gunakan fixture ilustratif untuk publikasi demo. Simpan audit nyata di direktori keluaran lokal dan review file yang akan masuk ke `public/`, karena Vite menyertakan isinya ke build statis.

## Pemecahan masalah

| Gejala | Pemeriksaan |
| --- | --- |
| Browser menolak berkas replay | Cek versi, pasangan `agent_id` dan `stage`, satu `run_id` dan `repo` per file, serta JSON yang valid di setiap baris |
| Hanya dua meja memiliki data | Audit Rust awal baru mencakup Profiler dan Sentry. Pakai fixture lima meja atau pipeline Python untuk menguji output lengkap |
| Muncul panel fallback | WebGL gagal dibuat. Gunakan panel replay untuk memeriksa data, lalu ikuti panduan diagnostik browser di [Playwright](PLAYWRIGHT.md) |
| Gemini gagal atau model belum disetel | Lihat `generation_mode` pada hasil Gap Analyst. Run yang melanjutkan dengan aturan membawa `template` |
| Artefak lama terlihat setelah audit gagal | Cek `run_id` dan status event terakhir, lalu jalankan ke direktori keluaran baru |
