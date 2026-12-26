# Instruksi pengembangan backend Rust GitGuild

## Kondisi checkout

Commit `10224ff` menghapus `backend/` beserta template `.env.example` Python. Workspace Rust adalah titik pengembangan backend sekarang. CLI mendukung `scan-security --path` dan `audit --path` untuk direktori lokal. `generate.py` masih menunjuk pipeline yang telah dihapus dan masuk daftar migrasi pemanggil.

| Area | Kondisi Rust saat ini | Pekerjaan |
| --- | --- | --- |
| CLI dan artefak | `repository.rs` membuat inventaris. `publish.rs` menerbitkan sepuluh event v2, state JSON, dan Markdown dalam satu direktori run | Uji batas input serta jalur kegagalan I/O |
| Profiler | Menghasilkan `total_nloc`, jumlah file, estimasi CCN, serta bukti stack, test, dan CI | Tambah cakupan analisis per bahasa melalui fixture yang dapat diulang |
| Secret Sentry | Laporan `local_files` membawa total temuan, detail `[REDACTED]`, dan indikator `.gitignore` serta file lisensi | Tambahkan inventaris dari index Git jika audit membutuhkan cakupan file terlacak |
| Meja 3–5 | Market Radar memakai snapshot lokal bertanggal. Gap Analyst dan Architect menghasilkan misi dan langkah berbasis aturan | Jaga kompatibilitas payload melalui pengujian hasil Rust di browser |
| Konfigurasi dan integrasi | Snapshot dibundel dan dapat diganti dengan `--snapshot <PATH>`. Audit browser dapat mengambil repo GitHub publik dan menambahkan ringkasan Gemini atas permintaan pengguna | Perluas cakupan inspeksi bila audit memerlukan file terlacak atau riwayat Git |

Untuk mencoba CLI saat ini, ikuti [runbook](INSTRUCT.md#cli-rust). Jalankan pemeriksaan Cargo di bawah sebelum review perubahan.

## Pekerjaan berikutnya

Audit lima meja tersedia dari CLI dan dari [formulir URL repo GitHub publik](INSTRUCT.md#audit-repo-dari-browser). Saat memperluas cakupan inspeksi, uji keluaran JSONL melalui **Impor replay** dan hasil audit browser melalui jalur yang sama.

## Struktur Rust dan rencana modul

Pertahankan dua crate dalam workspace. `gitguild-cli` bergantung pada `gitguild-core`. Aturan audit dan tipe domain di core mendapat input eksplisit. Akses environment, filesystem, Git, HTTP, dan terminal berada di sisi CLI. Gunakan komposisi dengan `struct` dan `impl` untuk mengikat data serta perilaku, `enum` untuk pilihan tertutup, dan visibilitas privat untuk menjaga aturan tipe. [Enkapsulasi di Rust](https://doc.rust-lang.org/book/ch18-01-what-is-oo.html), [modul dan visibilitas](https://doc.rust-lang.org/book/ch07-02-defining-modules-to-control-scope-and-privacy.html)

| Lokasi | Tanggung jawab |
| --- | --- |
| `crates/gitguild-cli/src/main.rs` | Parse argumen, muat snapshot, susun konteks audit, dan petakan `Result` ke exit code |
| `crates/gitguild-cli/src/repository.rs` | Sediakan inventaris dan pembacaan berkas terbatas |
| `crates/gitguild-cli/src/publish.rs` | Validasi batas artefak, tulis keluaran ke staging, lalu publikasikan satu direktori run |
| `tools/local-audit/server.js` dan `tools/local-audit/gemini.js` | Server pengembangan mengunduh arsip, menjalankan CLI, dan menambahkan ringkasan Gemini ketika diminta |
| `crates/gitguild-core/src/schema.rs` | Tipe event, payload, status, dan state untuk kontrak replay. Pertahankan `schema_version: "2.0"` |
| `crates/gitguild-core/src/pipeline.rs` | Urutkan lima tahap. Kelola transisi `WORKING` ke `SUCCESS` atau `ERROR`, kumpulkan hasil bertipe, dan batasi ketergantungan tiap tahap |
| `crates/gitguild-core/src/{profiler,sentry,market,synthesis,mission}` | Logika untuk satu tahap. Pertahankan modul `sentry` yang sudah ada dan perbaiki kontrak keluarannya |

- Jadikan `Status`, `AgentId`, dan `Priority` enum dengan nama serialisasi sesuai [kontrak event](DATA_CONTRACT.md). Gunakan struct khusus untuk setiap hasil tahap. Hindari `serde_json::Value` sebagai state antar meja dan pusatkan konstruksi kombinasi `agent_id`, `desk_id`, `stage`, serta `payload` yang valid.
- Tahap menerima data yang diperlukan melalui referensi dan mengembalikan hasil baru. Orkestrator memiliki state per run. Contohnya Market Radar menerima bukti stack dan snapshot, lalu Gap Analyst menerima hasil Profiler, Sentry, dan Market Radar.
- Gunakan fungsi biasa untuk perhitungan deterministik. Pakai trait kecil atau fungsi yang dapat diinjeksi saat perlu mengganti I/O dalam tes, misalnya provider perumusan misi. Gunakan urutan tahap eksplisit. Hindari kerangka plugin dan antrean pekerja sampai ada kebutuhan nyata.
- Gunakan `Result` untuk error konfigurasi, input, tahap, dan penulisan artefak. Tambahkan konteks aman pada batas I/O. Hindari `unwrap()` dan `expect()` pada data dari argumen, repo, atau jaringan. Tetapkan satu tempat untuk penyaringan temuan dan redaksi seluruh keluaran.
- Pisahkan perubahan struktur dan fitur dalam pull request kecil. Jalankan format, lint, dan tes relevan tiap tahap. Tambahkan dependensi saat ada kebutuhan terukur. Pakai workspace serta `Cargo.lock` yang sudah ada.

## Konfigurasi Gemini

Gunakan `.env.example` sebagai template untuk `.env.local` di root GitGuild. `.gitignore` mengecualikan `.env.local` dari Git.

```dotenv
GEMINI_API_KEY=
GEMINI_MODEL=
```

| Sumber atau kondisi | Perilaku |
| --- | --- |
| Server pengembangan | Membaca `GEMINI_API_KEY` dan `GEMINI_MODEL` dari konfigurasi workspace GitGuild atau environment proses dan menampilkan opsi ringkasan bila keduanya terisi valid |
| Audit browser | Meminta ringkasan hanya ketika opsi **Ringkasan Gemini** dipilih. Key dikirim melalui header ke Gemini dan dikeluarkan dari environment proses anak Rust |
| Audit CLI | Menghasilkan artefak dengan aturan lokal. `--env-file <PATH>` meminta ringkasan opsional lewat adapter Node.js yang sama dengan server pengembangan. `--offline` memakai aturan lokal |
| Tes | Pakai fixture sintetis dan respons model tiruan |

Pilih ID model dari proyek AI Studio Anda, lalu mulai ulang server pengembangan setelah mengubah konfigurasi. Gunakan nama variabel sesuai template. Vite mengekspos variabel `VITE_*` ke bundle klien. Panduan pemakaian tersedia di runbook. [Konfigurasi audit browser](INSTRUCT.md#ringkasan-gemini-di-audit-browser) · [Environment Vite](https://vite.dev/guide/env-and-mode.html)

## Urutan implementasi dan kriteria selesai

### 1. CLI, inventaris, dan direktori output

`audit --path` menerima `--repo-id` sebagai label target lokal dan `--output-dir` sebagai direktori induk artefak. Jika tidak ditentukan, keluaran berada di subdirektori `GitGuild` dalam folder sementara sistem.

```powershell
cargo run --locked -p gitguild-cli -- audit --path src --repo-id local/gitguild-src --output-dir .qa/runs
```

Keluaran berada di `.qa/runs/<run_id>/`. Buka `events.jsonl` lewat **Impor replay**. Gunakan `--snapshot <PATH>` bila audit perlu memakai snapshot lokal selain snapshot bawaan.

Satu inventaris dipakai seluruh tahap. Inventaris menghasilkan path relatif dengan pemisah `/`, melewati symlink, junction, dan direktori dependensi yang dikenali, serta menerapkan batas 5.000 entri, 500 KiB per file dan 25 MiB total pembacaan. Audit membaca teks secara statis dan melaporkan peringatan cakupan bila entri terlewati.

Publisher memvalidasi direktori output di luar target audit dan `public/`. Publisher menulis keluaran pada direktori staging dan menerbitkan satu subdirektori per run setelah artefak selesai ditulis. Kegagalan argumen, snapshot, atau penyimpanan menghasilkan exit code gagal.

#### Pengujian CLI dan publikasi

- Audit atas fixture sintetis menghasilkan sepuluh event dari lima meja. Parser frontend menerima JSONL, **Impor replay** mengisi kelima panel, dan isi Markdown unduhan cocok dengan artefak CLI.
- Dua run dengan target dan induk output yang sama mendapatkan dua subdirektori yang berbeda. Uji membandingkan checksum `public/events.jsonl` sebelum dan sesudah audit.
- Path output yang berada di dalam target atau `public/`, target yang hilang, dan kegagalan tulis menghasilkan exit code gagal serta pesan aman. Direktori run yang sudah terbit tetap dapat dibaca setelah kegagalan.
- Satu inventaris memberikan cakupan yang sama untuk Profiler dan Sentry. Fixture dengan file yang melewati batas menghasilkan peringatan cakupan.

### 2. Profiler dan Sentry sesuai kontrak

Profiler mencatat NLOC, jumlah file dan fungsi yang dianalisis, rata-rata CCN, p90, maksimum, jumlah fungsi dengan CCN > 15, serta bukti test, CI, dan stack. Definisikan NLOC sebagai baris kode di luar baris kosong dan komentar. Tentukan bahasa yang didukung untuk CCN dan uji parser dengan fixture. Laporkan cakupan metrik per bahasa. Tetapkan p90 dengan interpolasi linier pada kumpulan CCN terurut untuk mengikuti hasil lama. Deteksi test/CI dari komponen path dan manifest yang dikenal, dengan tes pemisah Windows dan Linux. Bukti berkas dilaporkan sebagai konfigurasi yang teramati.

Sentry memeriksa file teks dalam inventaris `local_files`. Laporan membawa `tracked_files_only: false` dan `history_scanned: false`. Detail temuan memakai tipe, file relatif yang aman, baris, severity, dan marker `[REDACTED]`. Laporan menyertakan total dan batas detail serta indikator keberadaan `.gitignore` dan lisensi. Event `SUCCESS` menunjukkan inspeksi selesai walau ada temuan. Uji hasil dengan fixture bersih, temuan sintetis, serta batas inspeksi.

### 3. Tiga tahap lanjutan tanpa LLM

1. **Market Radar** membaca [snapshot repo](../data/hn_jobs_snapshot.json). Validasi skema, tanggal, ukuran sampel, dan URL sumber untuk data `curated`. Cocokkan istilah berdasarkan taksonomi yang juga dipakai Profiler. Hitung setiap skill maksimal sekali per deskripsi dan urutkan dengan tie-break stabil. Laporkan hasil sebagai kecocokan dalam snapshot bertanggal.
2. **Gap Analyst** memilih satu misi dengan prioritas `security`, `tests`, `complexity`, `ci`, `stack`, lalu `maintenance`. Prioritas `stack` memerlukan snapshot terkurasi. Cakupan sumber yang kosong mengarahkan pengguna meninjau cakupan. Hasil Rust menyertakan bukti dan `generation_mode: "template"`.
3. **Mission Architect** menghasilkan `MISSION_CHALLENGE.md` dengan langkah dan kriteria selesai. Path memakai `existing` ketika file terkait terbukti dibaca. Langkah lain memakai `not_applicable` dengan `path: null`. Markdown yang diunduh UI berasal dari payload Architect dan harus cocok dengan artefak CLI.

Kriteria selesai tahap ini adalah sepuluh event v2 untuk run lengkap yang mengisi kelima panel dan menghasilkan `events.jsonl`, `analysis_state.json`, serta `MISSION_CHALLENGE.md` dengan identitas run yang konsisten. Uji nilai tiap panel dan hasil unduhan, karena parser menerima sebagian payload demi kompatibilitas. Penerbit JSONL memeriksa batas impor UI 1 MiB dan membatasi detail secara eksplisit. Pertahankan replay v1 dan jalur fallback WebGL.

### 4. Repo GitHub publik yang diizinkan

Formulir menerima URL HTTPS halaman repo dan konfirmasi izin. Server pengembangan mengunduh arsip branch default ke direktori sementara, menjalankan audit statis, lalu mengirim replay. Data commit di luar snapshot membutuhkan perluasan inventaris tersendiri. [Batas audit browser](INSTRUCT.md#audit-repo-dari-browser)

### 5. Adapter Gemini opsional

Adapter di server pengembangan menggunakan HTTPS, header `x-goog-api-key`, timeout 15 detik, dan batas respons 32 KiB. Model menerima metrik agregat serta prioritas yang telah dipilih Rust. Respons valid masuk ke `ai_explanation`. Saat cakupan kurang, ada temuan keamanan, konfigurasi kurang, kuota habis, atau respons tidak valid, replay tetap memakai hasil aturan. Tes adapter memakai respons model tiruan. [Structured output Gemini](https://ai.google.dev/gemini-api/docs/structured-output)

## Gerbang review dan pengukuran

Perintah Rust dijalankan dari root repo. `--locked` menjaga resolusi dependensi yang tercatat. Gunakan `--offline` pada perintah Cargo ketika cache paket lokal sudah siap.

```powershell
cargo fmt --all -- --check
cargo clippy --workspace --all-targets --locked -- -D warnings
cargo test --workspace --locked
npm.cmd test
npm.cmd run build
npm.cmd run test:e2e
```

- Tambahkan pemeriksaan Cargo ke CI pada fase fondasi, dengan Rust stable dan `Cargo.lock`. Verifikasi Windows dan Linux untuk path, Git, serta artefak. Playwright tetap memverifikasi konsumen browser. Sertakan satu replay sintetis hasil producer Rust untuk alur end-to-end setelah kontrak lima meja selesai.
- Uji input kosong, file rusak atau terlalu besar, kegagalan izin, batas output, redaksi error, dan run berulang. Tambahkan skenario yang relevan saat tiap tahap diimplementasikan. Referensi perilaku Python lama dapat dibaca pada parent `10224ff` tanpa menghidupkan kembali runtime Python.
- Benchmark build Rust `--release` dengan fixture yang diketahui ukuran dan jumlah filenya. Catat median, p95, dan peak memori; ukur inventaris dan pipeline penuh. Ukur clone dan Gemini terpisah dari audit lokal. Mulai optimasi dari traversal berulang, pembacaan tanpa batas, dan regex yang dapat dipakai ulang. Tambahkan paralelisme hanya bila pengukuran menunjukkan kebutuhan.
