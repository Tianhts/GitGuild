# GitGuildd Office

Kantor IT dengan lima pekerja: Profiler → Secret Sentry → Market Radar → Gap Analyst → Mission Architect. Backend mengumpulkan bukti statis dan menghasilkan blueprint perbaikan; frontend memutar ulang hasilnya di kantor 3D.

Mulai dari [peta dokumentasi](docs/Alur.md), [runbook pengembangan](docs/INSTRUCT.md), dan [panduan Playwright](docs/PLAYWRIGHT.md).

## Status migrasi Rust

**Diverifikasi 2026-12-14: `backend/` belum boleh dihapus jika pipeline lima pekerja masih diperlukan.** Workspace `crates/` adalah implementasi Rust awal, belum pengganti lengkap backend Python.

| Fungsi | Backend Python | Rust saat ini |
| --- | --- | --- |
| Profiler | CCN rata-rata/p90/maksimum, NLOC, fungsi, stack, test/CI | Jumlah file/baris serta deteksi test/CI dasar; CCN dan stack belum ada |
| Secret Sentry | Laporan temuan, hygiene, batas inspeksi, scope, dan redaksi | Pencocokan beberapa pola serta jumlah temuan; belum setara |
| Market Radar | Matcher snapshot bertanggal | Belum diimplementasikan |
| Gap Analyst / Gemini | Aturan prioritas, Gemini opsional, cache/fallback | Belum diimplementasikan; klien HTTP Gemini belum ada |
| Mission Architect | Blueprint Markdown dengan path dan kriteria selesai | Belum diimplementasikan |
| Keluaran | 10 event, state JSON, `MISSION_CHALLENGE.md` | 4 event untuk Profiler dan Sentry; payload belum sesuai field panel UI |

Uji fixture Rust menghasilkan `total_lines`/`total_files`, sedangkan UI membaca `total_nloc`/`total_files_analyzed` dan distribusi CCN. Sentry Rust hanya mengirim `findings_count`; UI memerlukan laporan temuan dan scope. Fixture workflow juga belum terdeteksi oleh Rust pada Windows. Parsing JSONL saja belum membuktikan kesetaraan fungsi.

`cargo test --workspace --offline` lulus satu unit test; backend Python lulus 43 test. Audit percobaan dijalankan di direktori `.qa/` terpisah karena perintah Rust `audit` saat ini menimpa `public/events.jsonl` relatif terhadap direktori kerja. Data replay publik proyek tidak diubah oleh verifikasi ini.

Salinan snapshot di `data/hn_jobs_snapshot.json` identik dengan `backend/data/hn_jobs_snapshot.json`, tetapi matcher Python masih membaca salinan di `backend/data/`. `generate.py` juga masih memanggil `backend/pipeline.py`. Pertahankan file tersebut sampai semua pemanggil dan lima tahap berhasil dipindahkan serta diuji dengan kontrak UI yang sama.

Python tidak wajib untuk memanggil API AI. Alasan mempertahankan backend di checkout ini adalah migrasinya belum lengkap. Penanganan galat juga harus ditulis eksplisit pada kedua bahasa: `unwrap()`/`expect()` di Rust dapat panic, sedangkan backend Python saat ini sudah memiliki validasi Pydantic dan fallback.

## Jalankan frontend

```powershell
npm.cmd ci
npm.cmd run dev
```

Buka alamat lokal yang dicetak Vite. Pada PowerShell yang membatasi skrip, gunakan `npm.cmd`.

- Demo publik dapat dibuka tanpa akun atau login; header/sidebar tidak menampilkan avatar pengguna.
- Tiga demo dengan masing-masing 10 event tersedia: Python API (prioritas keamanan), TypeScript service (test), dan Go service (CI).
- Seluruh demo adalah **data sintetis/ilustratif**, bukan audit terhadap proyek nyata atau statistik pasar kerja aktual.
- Putar/jeda, ulangi, geser posisi event, dan ubah kecepatan replay.
- Klik kartu meja untuk memfokuskan kamera. Geser kantor untuk orbit, scroll untuk zoom, tombol rumah untuk reset.
- Setiap pekerja memiliki satu monitor dengan layar depan dan casing belakang. Tampilan peran menerima hasil event replay; saat direset, data layar ikut dibersihkan.
- Tombol HD beralih antara otomatis, HD, dan hemat daya. Pengaturan menyediakan kamera mengikuti pipeline; perpindahan otomatis ini mati secara default.
- Impor `events.jsonl` lokal tanpa mengunggahnya ke server. Unduh laporan JSON atau `MISSION_CHALLENGE.md`; blueprint juga dapat disalin.
- Replay versi tiga meja tetap dapat dibaca. Dua tahap yang belum direkam ditandai **Tidak direkam**, tanpa menciptakan temuan keamanan atau blueprint palsu.
- Jika WebGL tidak tersedia, replay dan hasil analisis tetap berfungsi.

Frontend memakai `src/main.js`. `base.css` menyimpan layout dasar, `style.css` mempertahankan tema gelap/terang pengguna, dan `workspace.css` mengatur UI lima pekerja. File Vue bawaan template belum digunakan oleh workspace ini.

## Jalankan backend

Python **3.11+** dan Git diperlukan. Versi dependensi dipin dari lingkungan yang diuji; tidak diperbarui secara massal tanpa verifikasi.

```powershell
py -m venv backend/venv
.\backend\venv\Scripts\python.exe -m pip install -r backend/requirements.txt
if (-not (Test-Path -LiteralPath 'backend/.env')) { Copy-Item backend/.env.example backend/.env }
```

Jika `.env` sudah ada, pertahankan isinya. Template tidak memerlukan API key.

Audit direktori yang sudah tersedia. **Output harus di luar direktori target**; contoh ini membaca `backend/` dan menulis ke `.qa/`:

```powershell
.\backend\venv\Scripts\python.exe -B backend/pipeline.py --repo local/devradar --local-path backend --output .qa/events.jsonl
```

Audit repositori publik milik sendiri atau yang Anda diizinkan memeriksa; ganti `YOUR_USERNAME/YOUR_REPO` dengan repo yang sesuai:

```powershell
.\backend\venv\Scripts\python.exe -B backend/pipeline.py --repo YOUR_USERNAME/YOUR_REPO --confirm-ownership
```

Untuk contoh audit lokal, impor `.qa/events.jsonl` melalui **Impor replay**. Output remote secara default di `public/`, sehingga dapat dipilih melalui **Hasil pipeline lokal**. Repo publik diambil sekali melalui shallow clone HTTPS dan inventori yang sama dipakai Profiler/Sentry/Architect. Implementasi ini tidak memerlukan PyGithub atau token GitHub. Repo privat belum didukung. `generate.py` menjadi pintasan CLI pipeline; tidak menimpa source atau `.env`.

Direktori output berisi `events.jsonl`, `analysis_state.json`, dan `MISSION_CHALLENGE.md`. Nama berkas event tidak boleh berbenturan dengan dua artefak lain. Repo target tidak ditulis, dependensinya tidak dipasang, dan PR tidak dibuat. Jika seluruh DevRadar dipilih sebagai target lokal, pilih output di direktori lain, bukan `public/` di dalam target.

Gemini hanya aktif bila **keduanya** dikonfigurasi di `backend/.env`:

```dotenv
GEMINI_API_KEY=
GEMINI_MODEL=
```

Pilih model yang tersedia pada akun Anda dan periksa [kuota aktif AI Studio](https://aistudio.google.com/rate-limit). Tidak ada jaminan semua model memiliki kuota gratis; batas berlaku per proyek dan model. Ketentuan data berbeda menurut tier; periksa [harga dan penggunaan data Gemini](https://ai.google.dev/gemini-api/docs/pricing). Jangan menaruh key dalam variabel `VITE_*` atau folder `public/`.

Simpan konfigurasi Gemini di `backend/.env` lokal yang diabaikan Git. `backend/.env.example` menyediakan nama variabel untuk setup.

LLM hanya menerima metrik agregat, prioritas yang telah dipilih, dan nama skill dari taksonomi; isi source, manifes, nama repo, path, temuan credential, serta pesan commit tidak dikirim. Kekuatan, gap, prioritas, langkah blueprint, dan path berasal dari aturan. Prioritas keamanan selalu memakai template. Jika SDK, koneksi, kuota, model, atau validasi output gagal, template menghasilkan misi. Cache misi disimpan lokal di `backend/.cache/missions/`.

## Alur dan kontrak

```text
Repo publik yang diizinkan / direktori lokal
  → Meja 1: Lizard + bukti test/CI/dependensi + pola commit
  → Meja 2: Secret Sentry → temuan tersamarkan + hygiene + batas cakupan
  → Meja 3: Market Radar → pencocokan kata kunci pada snapshot lokal
  → Meja 4: Gap Analyst → prioritas deterministik / perumusan Gemini opsional
  → Meja 5: Mission Architect → langkah + path + kriteria selesai
  → events.jsonl + analysis_state.json + MISSION_CHALLENGE.md
  → ReplayEngine → callback → UI dan Three.js
```

`ReplayEngine` tidak mengimpor Three.js, GSAP, atau DOM. Sumber event bisa diganti dengan adapter lain tanpa mengubah scene.

Contoh satu baris event versi 2.0:

```json
{"schema_version":"2.0","run_id":"run-unique","repo":"owner/name","event_id":"run-unique:1","ts":1795827600,"agent_id":"profiler","desk_id":1,"stage":"STATIC_AUDIT","status":"WORKING","duration_ms":2200,"bubble_text":"Memeriksa bukti statis...","payload":{}}
```

- Status: `WORKING`, `SUCCESS`, `ERROR`.
- Identitas memakai `agent_id`; `desk_id` hanya posisi presentasi. `src/agents.js` menjadi registry frontend.
- Stage: `STATIC_AUDIT`, `SECURITY_SCAN`, `MARKET_MATCH`, `SYNTHESIS`, `MISSION_BLUEPRINT`.
- Event v1 dipetakan berdasarkan identitas: Profiler → meja 1, Market → meja 3, Gap Analyst → meja 4. Versi sumber dan posisi lama tetap disimpan sebagai metadata migrasi.
- `run_id` dan `repo` konsisten dalam satu replay; `event_id` unik.
- `duration_ms` mengatur durasi presentasi replay, bukan selisih timestamp. Frontend membatasinya ke 600–8.000 ms per event. `audit_duration_ms` pada payload menyimpan waktu audit sesungguhnya.
- Backend memvalidasi event dengan Pydantic lalu mengganti output secara atomik. Error menghasilkan event `ERROR` dengan informasi aman untuk ditampilkan.
- UI mengisi teks hasil melalui `textContent`, bukan menyisipkan payload sebagai HTML.

State `2.0` membawa `metrics`, `stack`, `security`, `market`, `synthesis`, dan `mission`. Model dibekukan, koleksi tahap memakai tuple/mapping immutable, dan tahap berikutnya membuat state baru. Eksekusi berurutan; persoalan utama yang diselesaikan adalah konsistensi kontrak, bukan race condition paralel.

Prioritas: **temuan keamanan → bukti test belum ada → fungsi CCN tinggi → konfigurasi CI belum ada → evaluasi teknologi → pemeliharaan**. Ketidakcocokan snapshot tidak menjadi kewajiban memasang Redis/Docker.

## Secret Sentry dan Mission Architect

Sentry memeriksa current files dalam batas inspeksi. Pada repo Git, hanya file yang terlacak di index ikut diperiksa; `.env` lokal yang untracked tidak dipindai. Pada folder tanpa Git, scope `local_files_tracking_unavailable` ditampilkan eksplisit. Git history tidak dipindai.

Pola yang dikenal mencakup token GitHub/OpenAI, AWS access key ID, Google API key, dan marker private key. Nama file konfigurasi/private key juga menjadi indikasi untuk ditinjau, bukan bukti credential aktif. `.gitignore` hanya diperiksa keberadaannya; lisensi hanya diidentifikasi dari teks, tanpa validasi legal atau kepemilikan.

Temuan publik hanya berisi tipe, path, nomor baris, severity, dan marker tetap **`[REDACTED]`**. Tidak ada nilai, cuplikan source, prefix, suffix, atau fingerprint credential. Semua string output, termasuk path/dependensi, disanitasi terhadap pola yang dikenal. Impor replay dengan pola credential mentah yang dikenal ditolak sebelum callback UI. Pemindai pola tetap memiliki false positive/negative; tidak ada klaim waktu scan universal atau jaminan repo aman.

Detail dibatasi 200 temuan dengan `total_findings` dan peringatan `findings_truncated`; UI menampilkan maksimum delapan detail dan total temuan. Temuan tervalidasi terpapar perlu dicabut/dirotasi di penyedia; menghapus file saja tidak membatalkan credential. Lihat [penjelasan remediasi GitHub](https://docs.github.com/en/code-security/concepts/secret-security/secret-scanning). Untuk riwayat, gunakan alat seperti [Gitleaks](https://github.com/gitleaks/gitleaks) secara lokal; alat tersebut belum diintegrasikan ke pipeline.

API key Firebase Web dapat berupa identitas proyek yang memang publik ketika dibatasi dengan tepat. Jangan menyamakan semua pola Google API key dengan secret bocor: periksa pembatasan API, Security Rules, dan jenis credential. [Dokumentasi Firebase](https://firebase.google.com/docs/projects/api-keys).

Architect menghasilkan panduan Markdown deterministik, bukan menerapkan patch. Setiap langkah memiliki `path_status`: `existing` (bukti inventori), `create` (usulan file baru), atau `not_applicable` (tindakan manual, `path: null`). Path absolut/traversal ditolak. File di luar cakupan tidak boleh diklaim baru hanya karena tidak ada di inventori. Artefak memuat `run_id`; jika run gagal sebelum Architect selesai, UI tidak menawarkan blueprint lama. Artefak lama di disk tetap mempunyai identitas run lama dan tidak dihapus otomatis.

## Apa yang benar-benar diukur

Meja 1 menyimpan rata-rata CCN, p90, maksimum, jumlah fungsi CCN >15, jumlah fungsi, NLOC, dan jumlah file. CCN rendah pada sampel kecil tidak otomatis berarti kualitas kode tinggi.

Test/CI berarti **bukti berkas ditemukan**, bukan test lulus atau CI sukses. Teknologi yang belum ditemukan berarti tidak ada bukti yang cocok pada berkas analisis, bukan bukti bahwa developer tidak menguasainya. Dependensi belum membuktikan teknologi digunakan dengan benar.

Audit tidak mengimpor atau menjalankan kode target, tidak memasang dependensi target, dan tidak menjalankan hook/submodule. Batas implementasi:

| Batas | Nilai |
| --- | --- |
| Riwayat clone | 200 commit, satu branch, tanpa tag/submodule |
| Timeout clone | 60 detik |
| Budget clone terpantau | 100 MiB; pemantauan berkala, bukan kuota filesystem keras |
| File yang diperiksa | Maks. 5.000 |
| Ukuran satu berkas | Maks. 500 KiB |
| Total ukuran inspeksi | Maks. 25 MiB |
| Pengecualian | Symlink/junction, vendor, node_modules, build, generated/minified, virtualenv |

Ini pembatasan audit MVP, bukan isolasi OS untuk input yang sepenuhnya bermusuhan. Konsumsi RAM/FPS bergantung ukuran input, GPU, browser, dan kualitas render; belum ada klaim batas RAM universal.

## Snapshot pasar

`backend/data/hn_jobs_snapshot.json` berisi **8 deskripsi sintetis** bertanggal 2026-11-28. Demo browser mempunyai angka contoh sendiri, juga diberi label ilustratif. Angka keduanya tidak boleh dipresentasikan sebagai temuan HN aktual.

Untuk beralih ke data nyata, ganti snapshot dengan entri terkurasi:

```json
{
  "snapshot_date": "2026-11-28",
  "snapshot_kind": "curated",
  "sample_size": 1,
  "source": "Deskripsi sumber dan cara memilih lowongan",
  "jobs": [
    {"text": "Teks lowongan yang diizinkan untuk digunakan", "source_url": "https://example.com/job/123"}
  ]
}
```

Jumlah sampel harus sesuai jumlah entri. Setiap entri `curated` wajib memiliki URL sumber HTTPS. Matcher menghitung jumlah deskripsi yang cocok per skill, maksimal sekali per deskripsi. Persentase berarti proporsi dalam snapshot, bukan proporsi seluruh pasar atau jaminan persyaratan wajib.

## Tools: sudah cukup dan masih kurang

| Tool/kebutuhan | Status dan kegunaan |
| --- | --- |
| Three.js, OrbitControls, CSS2DRenderer | Tersedia; kantor 3D dan label tajam |
| GSAP | Tersedia; transisi kamera |
| Vite + lockfile npm | Tersedia; build statis, dependensi dipin |
| Python, Git, Lizard, Pydantic, dotenv | Pipeline MVP; Git/Python perlu tersedia di mesin penghasil event |
| Snapshot lowongan asli + URL + tanggal + metodologi | **Masih perlu dikurasi** sebelum membuat klaim pasar |
| Pengukuran di laptop/perangkat target | Perlu untuk menetapkan target FPS/RAM yang dapat dipertanggungjawabkan |
| Blender + GLB/glTF | Opsional untuk furnitur/karakter yang lebih realistis; scene saat ini dibuat dari geometri lokal |
| [Kenney Furniture Kit](https://kenney.nl/assets/furniture-kit) | Opsional; aset 3D berlisensi CC0, belum digunakan oleh scene ini |
| `google-genai` + akun AI Studio | Opsional; bukan syarat menjalankan demo/pipeline |
| Gitleaks / pemindai history yang teruji | Opsional untuk memeriksa riwayat; belum dijalankan Sentry MVP |
| Redis, database, WebSocket, VPS | Belum diperlukan untuk replay statis MVP |
| Akses repo privat/API metadata GitHub | Fitur berikutnya jika dibutuhkan; jangan menaruh token di browser |

Peningkatan visual mempertahankan kantor luas serta tema pengguna: lima karakter pekerja IT dengan headset/hoodie/kacamata, layar khusus tiap peran, lounge, server rack, papan alur, lighting tema gelap/terang, tone mapping ACES, output sRGB, antialiasing, dan DPR dibatasi. HD membatasi DPR hingga 2 dengan shadow map 2048; otomatis memakai shadow map 1024; hemat daya memakai DPR 1 dan mematikan shadow. Lihat [dokumentasi renderer Three.js](https://threejs.org/docs/pages/WebGLRenderer).

## Verifikasi dan build

```powershell
npm.cmd test
npm.cmd run test:e2e:install
npm.cmd run test:e2e
.\backend\venv\Scripts\python.exe -B -m unittest discover -s backend/tests -v
```

Pemasangan Chromium diperlukan saat setup awal. Suite Playwright menjalankan build Vite dan menguji lima meja, replay, impor v1 dan JSONL rusak, unduh blueprint, viewport ponsel, serta fallback WebGL. [Panduan pengujian dan artefak CI](docs/PLAYWRIGHT.md)

`npm.cmd run build` menghasilkan situs statis di `dist/`. Pengaturan hosting dan pemeriksaan status build Cloudflare Pages dijelaskan di [runbook](docs/INSTRUCT.md#build-dan-verifikasi-hosting).
