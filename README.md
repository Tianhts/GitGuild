# GitGuildd Office

Kantor IT dengan lima pekerja: Profiler → Secret Sentry → Market Radar → Gap Analyst → Mission Architect. Backend mengumpulkan bukti statis dan menghasilkan blueprint perbaikan; frontend memutar ulang hasilnya di kantor 3D.

Mulai dari [peta dokumentasi](docs/Alur.md), [runbook pengembangan](docs/INSTRUCT.md), [rencana backend Rust](docs/RUST_BACKEND.md), dan [panduan Playwright](docs/PLAYWRIGHT.md).

## Status migrasi Rust

Workspace `crates/` menyediakan audit lokal Rust dengan lima meja. Mulai audit lewat **Analisis repo**, buka hasil CLI lewat **Impor replay**, atau pilih salah satu dari tiga demo sintetis.

| Fungsi | Rust saat ini |
| --- | --- |
| Profiler | NLOC, estimasi CCN rata-rata/p90/maksimum, jumlah fungsi, stack, dan bukti berkas test/CI |
| Secret Sentry | Total temuan, detail dengan `[REDACTED]`, cakupan file lokal, serta indikator `.gitignore` dan file lisensi |
| Market Radar | Pencocokan bukti stack terhadap snapshot lokal bertanggal |
| Gap Analyst | Satu prioritas dan misi berbasis aturan |
| Mission Architect | Blueprint Markdown dengan langkah, path yang terverifikasi, dan kriteria selesai |
| Keluaran CLI | Sepuluh event v2, `analysis_state.json`, dan `MISSION_CHALLENGE.md` dalam satu direktori run |

Market Radar membundel snapshot ilustratif `data/hn_jobs_snapshot.json` saat kompilasi. Audit dari browser lokal mengambil snapshot repo GitHub publik dan menjalankan CLI Rust. Gap Analyst dapat menambahkan ringkasan Gemini setelah pengguna mengaktifkannya di dialog audit. [Konfigurasi Gemini](docs/INSTRUCT.md#ringkasan-gemini-di-audit-browser)

## Jalankan frontend

```powershell
npm.cmd ci
npm.cmd run dev
```

Buka alamat lokal yang dicetak Vite. Untuk audit, siapkan Cargo dari toolchain Rust. Tempel URL HTTPS repo GitHub publik di bagian atas kantor, klik **Analisis repo**, konfirmasi izin, lalu klik **Mulai analisis**. Rust memeriksa snapshot branch default yang tersedia di GitHub. Replay langsung dimuat di kantor 3D. [Langkah audit di browser](docs/INSTRUCT.md#audit-repo-dari-browser)

Audit ini berjalan di server pengembangan lokal tanpa akun. Di hosting statis, tersedia demo dan impor berkas replay.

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

```powershell
cargo run --locked -p gitguild-cli -- audit --path src --repo-id local/gitguild-src --output-dir .qa/runs
```

Pilih `events.jsonl` dari direktori run yang tercetak melalui **Impor replay**. Direktori itu juga berisi state JSON dan blueprint Markdown. Jalur CLI lokal memakai aturan. Opsi snapshot ada di runbook. [CLI Rust](docs/INSTRUCT.md#cli-rust)

## Alur dan kontrak audit lokal

```text
Folder lokal atau repo GitHub publik yang diizinkan
  → Meja 1: NLOC/CCN + bukti test/CI/dependensi
  → Meja 2: Secret Sentry → temuan tersamarkan + hygiene + batas cakupan
  → Meja 3: Market Radar → pencocokan kata kunci pada snapshot lokal
  → Meja 4: Gap Analyst → prioritas dan misi berbasis aturan
  → Meja 5: Mission Architect → langkah + path + kriteria selesai
  → events.jsonl + state + blueprint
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
- `duration_ms` mengatur durasi presentasi replay. Frontend membatasinya ke 600–8.000 ms per event.
- Produsen Rust menerbitkan satu direktori output per run. CLI mengembalikan exit code gagal untuk kesalahan argumen, snapshot, atau penyimpanan.
- UI mengisi teks hasil melalui `textContent`, bukan menyisipkan payload sebagai HTML.

State `2.0` membawa `metrics`, `stack`, `security`, `market`, `synthesis`, dan `mission`. Pipeline menjalankan tahap secara berurutan dan memakai hasil bertipe sebagai masukan tahap berikutnya.

Prioritas: **temuan keamanan → bukti test belum ada → fungsi CCN tinggi → konfigurasi CI belum ada → evaluasi teknologi → pemeliharaan**. Ketidakcocokan snapshot tidak menjadi kewajiban memasang Redis/Docker.

## Secret Sentry dan Mission Architect

Sentry memeriksa file teks yang terbaca di direktori kerja dalam batas inventaris. Cakupan dilaporkan sebagai `local_files`, dengan `tracked_files_only: false` dan `history_scanned: false`.

Pola yang dikenal mencakup token GitHub/OpenAI, AWS access key ID, Google API key, dan marker private key. Temuan adalah indikasi untuk ditinjau. Pemeriksaan `.gitignore` dan lisensi melaporkan keberadaan berkas.

Temuan publik hanya berisi tipe, path, nomor baris, severity, dan marker tetap **`[REDACTED]`**. Tidak ada nilai, cuplikan source, prefix, suffix, atau fingerprint credential. Semua string output, termasuk path/dependensi, disanitasi terhadap pola yang dikenal. Impor replay dengan pola credential mentah yang dikenal ditolak sebelum callback UI. Pemindai pola tetap memiliki false positive/negative; tidak ada klaim waktu scan universal atau jaminan repo aman.

Detail dibatasi 200 temuan dengan `total_findings` dan peringatan `findings_truncated`; UI menampilkan maksimum delapan detail dan total temuan. Temuan tervalidasi terpapar perlu dicabut/dirotasi di penyedia; menghapus file saja tidak membatalkan credential. Lihat [penjelasan remediasi GitHub](https://docs.github.com/en/code-security/concepts/secret-security/secret-scanning). Untuk riwayat, gunakan alat seperti [Gitleaks](https://github.com/gitleaks/gitleaks) secara lokal; alat tersebut belum diintegrasikan ke pipeline.

API key Firebase Web dapat berupa identitas proyek yang memang publik ketika dibatasi dengan tepat. Jangan menyamakan semua pola Google API key dengan secret bocor: periksa pembatasan API, Security Rules, dan jenis credential. [Dokumentasi Firebase](https://firebase.google.com/docs/projects/api-keys).

Architect menghasilkan panduan Markdown deterministik untuk dikerjakan developer. Langkah menunjuk file yang terbukti dibaca dengan `path_status: "existing"`, atau memakai `path_status: "not_applicable"` dan `path: null` untuk tindakan manual. Artefak memuat `run_id` dan dapat dicocokkan dengan state serta replay.

## Metrik dan batas audit lokal

Meja 1 menyimpan estimasi CCN rata-rata, p90, maksimum, jumlah fungsi dengan CCN >15, jumlah fungsi, NLOC, dan jumlah file. Gunakan metrik tersebut sebagai bukti dalam cakupan audit.

Test/CI berarti **bukti berkas ditemukan**, bukan test lulus atau CI sukses. Teknologi yang belum ditemukan berarti tidak ada bukti yang cocok pada berkas analisis, bukan bukti bahwa developer tidak menguasainya. Dependensi belum membuktikan teknologi digunakan dengan benar.

Audit membaca file target secara statis dan menerapkan batas berikut.

| Batas | Nilai |
| --- | --- |
| Entri yang dikunjungi | Maks. 5.000 |
| Ukuran satu berkas | Maks. 500 KiB |
| Total ukuran inspeksi | Maks. 25 MiB |
| Pengecualian | Symlink/junction, vendor, node_modules, build, generated/minified, virtualenv |

Ini pembatasan audit MVP, bukan isolasi OS untuk input yang sepenuhnya bermusuhan. Konsumsi RAM/FPS bergantung ukuran input, GPU, browser, dan kualitas render; belum ada klaim batas RAM universal.

## Snapshot pasar

`data/hn_jobs_snapshot.json` berisi **8 deskripsi sintetis** bertanggal 2026-11-28. Demo browser mempunyai angka contoh sendiri, juga diberi label ilustratif. Angka keduanya tidak boleh dipresentasikan sebagai temuan HN aktual.

Untuk memakai snapshot terkurasi, siapkan berkas JSON seperti berikut dan pilih dengan `--snapshot <PATH>`.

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
| Rust, Cargo, dan lockfile | CLI Rust menjalankan kelima meja untuk audit direktori lokal |
| Snapshot lowongan asli + URL + tanggal + metodologi | **Masih perlu dikurasi** sebelum membuat klaim pasar |
| Pengukuran di laptop/perangkat target | Perlu untuk menetapkan target FPS/RAM yang dapat dipertanggungjawabkan |
| Blender + GLB/glTF | Opsional untuk furnitur/karakter yang lebih realistis; scene saat ini dibuat dari geometri lokal |
| [Kenney Furniture Kit](https://kenney.nl/assets/furniture-kit) | Opsional; aset 3D berlisensi CC0, belum digunakan oleh scene ini |
| Gemini HTTP + akun AI Studio | Ringkasan Gap Analyst opsional dari server pengembangan lokal |
| Gitleaks / pemindai history yang teruji | Opsional untuk memeriksa riwayat; belum dijalankan Sentry MVP |
| Redis, database, WebSocket, VPS | Belum diperlukan untuk replay statis MVP |
| Akses repo privat/API metadata GitHub | Fitur berikutnya jika dibutuhkan; jangan menaruh token di browser |

Peningkatan visual mempertahankan kantor luas serta tema pengguna: lima karakter pekerja IT dengan headset/hoodie/kacamata, layar khusus tiap peran, lounge, server rack, papan alur, lighting tema gelap/terang, tone mapping ACES, output sRGB, antialiasing, dan DPR dibatasi. HD membatasi DPR hingga 2 dengan shadow map 2048; otomatis memakai shadow map 1024; hemat daya memakai DPR 1 dan mematikan shadow. Lihat [dokumentasi renderer Three.js](https://threejs.org/docs/pages/WebGLRenderer).

## Verifikasi dan build

```powershell
npm.cmd test
npm.cmd run test:e2e:install
npm.cmd run test:e2e
cargo test --workspace --locked
```

Pemasangan Chromium diperlukan saat setup awal. Suite Playwright menjalankan build Vite dan menguji lima meja, replay, impor v1 dan JSONL rusak, unduh blueprint, viewport ponsel, serta fallback WebGL. [Panduan pengujian dan artefak CI](docs/PLAYWRIGHT.md)

`npm.cmd run build` menghasilkan situs statis di `dist/`. Pengaturan hosting dan pemeriksaan status build Cloudflare Pages dijelaskan di [runbook](docs/INSTRUCT.md#build-dan-verifikasi-hosting).
