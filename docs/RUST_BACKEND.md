# Instruksi pengembangan backend Rust GitGuild

## Kondisi checkout

Commit `10224ff` menghapus `backend/` beserta template `.env.example` Python. Workspace Rust adalah titik pengembangan backend sekarang. CLI mendukung `scan-security --path` dan `audit --path` untuk direktori lokal. `generate.py` masih menunjuk pipeline yang telah dihapus dan masuk daftar migrasi pemanggil.

| Area | Kondisi Rust saat ini | Pekerjaan |
| --- | --- | --- |
| CLI dan artefak | `main.rs` menangani argumen, traversal, audit, dan serialisasi. `audit` menimpa `public/events.jsonl` relatif ke direktori kerja | Pisahkan tugas CLI, gunakan direktori output lokal per run, tangani galat I/O dan batas input |
| Profiler | Menghitung baris dan file dengan `total_lines` dan `total_files`. Deteksi CI/test memakai substring path | Gunakan field `total_nloc` dan `total_files_analyzed`, bukti path lintas OS, kompleksitas per fungsi, dan deteksi stack |
| Secret Sentry | Event `SUCCESS` membawa `findings_count`. Mask di pemindai masih mempertahankan prefiks credential | Tulis laporan lengkap dengan `[REDACTED]`, cakupan, `.gitignore`, dan lisensi. Pertahankan `SUCCESS` saat inspeksi selesai dengan temuan |
| Meja 3–5 | `AuditPipeline` lima meja tersedia di core. Perintah `audit` masih menjalankan dua meja. Loader Market Radar mengharapkan benchmark per bahasa, sementara snapshot berisi daftar `jobs` | Selaraskan input snapshot dan payload tiap tahap dengan kontrak v2 sebelum menghubungkan pipeline lima meja ke CLI |
| Konfigurasi dan integrasi | CLI belum membaca `.env`, mengambil repo publik, memanggil Gemini, atau menulis state JSON dan Markdown | Bangun run lokal tanpa key, lalu tambahkan adapter remote dan Gemini |

Pada `f87bdc6`, `cargo test --workspace --locked --offline` lulus 5 tes. `cargo fmt --all -- --check` masih melaporkan perbedaan format. Clippy dengan `-D warnings` melaporkan dua fungsi dengan terlalu banyak argumen dan dua konstruktor tanpa `Default`. Selesaikan temuan ini sebelum mengaktifkan CI Rust. Untuk mencoba CLI saat ini, ikuti [runbook](INSTRUCT.md#cli-rust-awal).

## Pekerjaan berikutnya

Mulai dari [output audit lokal dan inventaris](#1-cli-inventaris-dan-direktori-output). Saat dijalankan dari root GitGuild, CLI saat ini membuka `public/events.jsonl` dengan `File::create`, sehingga replay yang dilacak Git bisa tertimpa. Kerjakan jalur output terlebih dahulu, lalu satukan pembacaan file agar Profiler dan Sentry memakai data dan batas inspeksi yang sama.

Setelah audit lokal menghasilkan replay yang dapat diimpor dari direktori khusus, selaraskan payload Profiler dan Sentry. Lanjutkan dengan loader snapshot Market Radar dan kontrak Gap Analyst serta Architect. Hubungkan `AuditPipeline` ke CLI setelah ketiga tahap menghasilkan payload yang diterima UI. Konfigurasi Gemini menyusul setelah run lima meja berbasis template lulus pengujian.

## Struktur Rust yang dituju

Pertahankan dua crate dalam workspace. `gitguild-cli` bergantung pada `gitguild-core`. Aturan audit dan tipe domain di core mendapat input eksplisit. Akses environment, filesystem, Git, HTTP, dan terminal berada di sisi CLI. Gunakan komposisi dengan `struct` dan `impl` untuk mengikat data serta perilaku, `enum` untuk pilihan tertutup, dan visibilitas privat untuk menjaga aturan tipe. [Enkapsulasi di Rust](https://doc.rust-lang.org/book/ch18-01-what-is-oo.html), [modul dan visibilitas](https://doc.rust-lang.org/book/ch07-02-defining-modules-to-control-scope-and-privacy.html)

| Lokasi yang direncanakan | Tanggung jawab |
| --- | --- |
| `crates/gitguild-cli/src/main.rs` | Parse argumen, muat konfigurasi sekali, rakit dependensi, jalankan perintah, petakan `Result` ke exit code |
| `crates/gitguild-cli/src/config.rs` | Validasi argumen dan dotenv ke konfigurasi bertipe. Berikan credential hanya ke adapter Gemini |
| `crates/gitguild-cli/src/repository/` | Validasi target, sediakan inventaris dan pembacaan berkas terbatas, tambahkan pengambilan repo publik saat dibutuhkan |
| `crates/gitguild-cli/src/publish.rs` | Validasi batas artefak, tulis keluaran ke staging, lalu publikasikan satu direktori run |
| `crates/gitguild-cli/src/gemini.rs` | Adapter opsional untuk klien HTTP dan cache misi |
| `crates/gitguild-core/src/schema.rs` | Tipe event, payload, status, dan state untuk kontrak replay. Pertahankan `schema_version: "2.0"` |
| `crates/gitguild-core/src/pipeline.rs` | Urutkan lima tahap. Kelola transisi `WORKING` ke `SUCCESS` atau `ERROR`, kumpulkan hasil bertipe, dan batasi ketergantungan tiap tahap |
| `crates/gitguild-core/src/{profiler,sentry,market,synthesis,mission}` | Logika untuk satu tahap. Pertahankan modul `sentry` yang sudah ada dan perbaiki kontrak keluarannya |

- Jadikan `Status`, `AgentId`, dan `Priority` enum dengan nama serialisasi sesuai [kontrak event](DATA_CONTRACT.md). Gunakan struct khusus untuk setiap hasil tahap. Hindari `serde_json::Value` sebagai state antar meja dan pusatkan konstruksi kombinasi `agent_id`, `desk_id`, `stage`, serta `payload` yang valid.
- Tahap menerima data yang diperlukan melalui referensi dan mengembalikan hasil baru. Orkestrator memiliki state per run. Contohnya Market Radar menerima bukti stack dan snapshot, lalu Gap Analyst menerima hasil Profiler, Sentry, dan Market Radar.
- Gunakan fungsi biasa untuk perhitungan deterministik. Pakai trait kecil atau fungsi yang dapat diinjeksi saat perlu mengganti I/O dalam tes, misalnya provider perumusan misi. Gunakan urutan tahap eksplisit. Hindari kerangka plugin dan antrean pekerja sampai ada kebutuhan nyata.
- Gunakan `Result` untuk error konfigurasi, input, tahap, dan penulisan artefak. Tambahkan konteks aman pada batas I/O. Hindari `unwrap()` dan `expect()` pada data dari argumen, repo, atau jaringan. Tetapkan satu tempat untuk penyaringan temuan dan redaksi seluruh keluaran.
- Pisahkan perubahan struktur dan fitur dalam pull request kecil. Jalankan format, lint, dan tes relevan tiap tahap. Tambahkan dependensi saat ada kebutuhan terukur. Pakai workspace serta `Cargo.lock` yang sudah ada.

## Rancangan `.env`

Tambahkan `.env.example` di root GitGuild pada tahap konfigurasi dengan dua nilai kosong. Blok ini adalah spesifikasi template. `.gitignore` sudah mengabaikan `.env` dan `.env.*` serta mengizinkan `.env.example`.

```dotenv
GEMINI_API_KEY=
GEMINI_MODEL=
```

| Sumber atau kondisi | Perilaku yang dituju |
| --- | --- |
| Environment proses | Prioritas tertinggi per variabel. Nilai kosong dari environment proses menonaktifkan nilai dari file untuk variabel tersebut |
| `--env-file <PATH>` | Opsi lokal yang menunjuk file konfigurasi tepercaya. Resolusi path relatif dari direktori pemanggilan CLI. File eksplisit yang hilang, gagal dibaca, atau sintaksnya rusak menghasilkan galat konfigurasi yang sudah disanitasi |
| Nilai bawaan | Kedua nilai kosong dan perumusan memakai template. CLI tidak mencari `.env` otomatis di checkout repo target, direktori induk, atau folder hasil clone |
| Key atau model kosong | Jalankan template. Jika hanya satu yang tersedia, beri ringkasan konfigurasi aman dan lanjutkan audit |
| `--offline` | Terima target lokal saja. Jalankan perumusan template dan lewati semua panggilan jaringan |
| CI | Pakai fixture sintetis dan fake provider. Job `cargo test` dapat berjalan tanpa key atau akun AI Studio |

Setelah loader tersedia, salin contoh root ke `.env` lokal dan pilih dengan `--env-file .env`. Gunakan variabel proses untuk eksekusi terkelola. Panggil loader sekali di CLI dan teruskan nilai yang sudah divalidasi. Parser dotenv cukup membaca pasangan key-value tanpa menjalankan file sebagai skrip dan tanpa mengubah environment global. Gunakan allowlist nama variabel. Jangan masukkan key ke argumen proses, URL, log, `Debug`, state, artefak, atau proses anak Git.

Kunci tetap berada di mesin penghasil audit. Vite memasukkan variabel berprefiks `VITE_` ke bundle klien, sehingga jangan gunakan prefiks tersebut untuk credential. Publikasi statis memakai fixture ilustratif. Clone publik dirancang tanpa token GitHub. Pertimbangkan `GITHUB_TOKEN` hanya bila kelak ada integrasi GitHub API yang jelas. [Environment Vite](https://vite.dev/guide/env-and-mode.html)

Pilihan model dibaca dari `GEMINI_MODEL`. Pastikan model tersedia dan kuotanya memadai pada proyek AI Studio sebelum mengaktifkan integrasi. Riwayat Git menunjukkan `backend/.env` pernah dilacak. Bila pernah berisi credential aktif, cabut atau rotasi di penyedianya. [Key Gemini](https://ai.google.dev/gemini-api/docs/api-key), [kuota AI Studio](https://aistudio.google.com/rate-limit), [penanganan credential bocor](https://docs.github.com/en/code-security/concepts/secret-security/secret-scanning)

## Urutan implementasi dan kriteria selesai

### 1. CLI, inventaris, dan direktori output

Pertahankan nama `audit --path` dan `scan-security --path`. Beri `audit` opsi `--repo-id` untuk label target lokal dan `--output-dir` untuk direktori induk artefak yang wajib ditentukan. Contoh berikut menunjukkan perintah setelah PR fondasi selesai.

```powershell
cargo run --locked -p gitguild-cli -- audit --path src --repo-id local/gitguild-src --output-dir .qa/runs
```

Keluaran awal berada di `.qa/runs/<run_id>/events.jsonl` dan dibuka lewat **Impor replay**. Letakkan validasi argumen dan exit code di CLI, pembacaan file terbatas di modul `repository`, serta penulisan berkas di `publish.rs`. Jalankan tahap ini dengan data lokal dan tanpa kredensial. Migrasikan `generate.py` setelah jalur Rust yang setara teruji.

Satu inventaris dipakai seluruh tahap. Normalisasi path ke format relatif dengan pemisah `/`. Tolak traversal path dan lewati symlink, junction, direktori dependensi, serta generated/minified yang dikenali. Gunakan 5.000 file yang dikunjungi, 500 KiB per file, dan 25 MiB total pembacaan sebagai batas awal. Cek anggaran sebelum alokasi dan saat membaca. Urutkan hasil secara deterministik, catat file yang dilewati, dan bedakan peringatan cakupan dari kegagalan fatal. CLI membaca berkas dan metadata Git tanpa menjalankan kode atau instalasi dari target.

Validasi output di luar target audit dan `public/`. Gunakan ID unik untuk setiap run, dan gunakan ID tersebut sebagai nama subdirektori output. Tulis berkas lengkap pada direktori staging di filesystem yang sama, validasi, lalu rename ke direktori tujuan yang baru. Bila tahap gagal, simpan replay parsial yang valid dengan `ERROR` bila memungkinkan dan tandai state parsial bila ditulis. Buat Markdown hanya pada hasil Architect yang berhasil. Galat penulisan menghasilkan exit code gagal. Uji dua run berdekatan, path yang bentrok, dan kegagalan setelah berkas dipersiapkan.

#### Kriteria selesai PR pertama

- Audit atas fixture sintetis menghasilkan empat event dari dua meja. Parser frontend menerima JSONL, dan **Impor replay** dapat membukanya.
- Dua run dengan target dan induk output yang sama mendapatkan dua subdirektori yang berbeda. Uji membandingkan checksum `public/events.jsonl` sebelum dan sesudah audit.
- Path output yang berada di dalam target atau `public/`, target yang hilang, dan kegagalan tulis menghasilkan exit code gagal serta pesan aman. Direktori run yang sudah terbit tetap dapat dibaca setelah kegagalan.
- Satu inventaris memberikan cakupan yang sama untuk Profiler dan Sentry. Fixture dengan file yang melewati batas menghasilkan peringatan cakupan.

### 2. Profiler dan Sentry sesuai kontrak

Profiler mencatat NLOC, jumlah file dan fungsi yang dianalisis, rata-rata CCN, p90, maksimum, jumlah fungsi dengan CCN > 15, serta bukti test, CI, dan stack. Definisikan NLOC sebagai baris kode di luar baris kosong dan komentar. Tentukan bahasa yang didukung untuk CCN dan uji parser dengan fixture. Laporkan cakupan metrik per bahasa. Tetapkan p90 dengan interpolasi linier pada kumpulan CCN terurut untuk mengikuti hasil lama. Deteksi test/CI dari komponen path dan manifest yang dikenal, dengan tes pemisah Windows dan Linux. Bukti berkas dilaporkan sebagai konfigurasi yang teramati.

Sentry memeriksa file working tree yang terdaftar di index saat Git tersedia dan mencatat scope lokal untuk folder di luar Git. `.env` lokal yang tidak terlacak dikecualikan pada repo Git. Temuan menyimpan tipe, file relatif yang aman, baris, severity, dan marker tetap `[REDACTED]`. Laporkan cakupan, total dan batas detail, `.gitignore`, indikasi lisensi, dan `history_scanned: false`. Temuan memakai `SUCCESS`. `ERROR` berarti tahap gagal melakukan inspeksinya. Tes satu fixture bersih, satu dengan temuan sintetis, satu tanpa `.gitignore`, dan satu dengan target yang sebagian terlewati. Periksa bahwa stdout, stderr, JSONL, state, dan Markdown bebas nilai credential dan potongannya.

### 3. Tiga tahap lanjutan tanpa LLM

1. **Market Radar** membaca [snapshot repo](../data/hn_jobs_snapshot.json). Validasi skema, tanggal, ukuran sampel, dan URL sumber untuk data `curated`. Cocokkan istilah berdasarkan taksonomi yang juga dipakai Profiler. Hitung setiap skill maksimal sekali per deskripsi dan urutkan dengan tie-break stabil. Laporkan hasil sebagai kecocokan dalam snapshot bertanggal.
2. **Gap Analyst** memilih satu misi dengan prioritas `security`, `tests`, `complexity`, `ci`, `stack`, lalu `maintenance`. Hasil menyertakan bukti dan `generation_mode: "template"`. Kekurangan bukti stack menjadi evaluasi relevansi, sehingga rekomendasi tetap sesuai konteks repo.
3. **Mission Architect** menghasilkan `MISSION_CHALLENGE.md` dengan langkah dan kriteria selesai. Tandai path `existing`, `create`, atau `not_applicable` sesuai kontrak. Periksa keberadaan lewat metadata yang dibatasi agar berkas yang terlewat karena ukuran tetap diketahui. Pakai langkah manual bila path belum bisa dibuktikan aman. Markdown yang diunduh UI berasal dari payload Architect dan harus cocok dengan artefak.

Kriteria selesai tahap ini adalah sepuluh event v2 untuk run lengkap yang mengisi kelima panel dan menghasilkan `events.jsonl`, `analysis_state.json`, serta `MISSION_CHALLENGE.md` dengan identitas run yang konsisten. Uji nilai tiap panel dan hasil unduhan, karena parser menerima sebagian payload demi kompatibilitas. Penerbit JSONL memeriksa batas impor UI 1 MiB dan membatasi detail secara eksplisit. Pertahankan replay v1 dan jalur fallback WebGL.

### 4. Repo GitHub publik yang diizinkan

Tambahkan input `OWNER/REPO` dengan konfirmasi izin. Bentuk URL HTTPS GitHub dari slug tervalidasi dan gunakan clone dangkal ke direktori sementara. Batas awal adalah 200 commit pada satu branch, 60 detik, dan pemantauan ukuran 100 MiB. Nonaktifkan prompt credential, hook, submodule, serta filter yang dapat menjalankan program eksternal. Jalankan Git dengan argumen terstruktur dan konfigurasi yang terkendali. Jika statistik commit ditambahkan, laporkan agregat dan kedalaman sampel. Uji penolakan input, timeout, proses anak, cleanup, batas ukuran, dan pembacaan hasil clone melalui inventaris yang sama. Gunakan repo uji sintetis untuk pengujian otomasi.

### 5. Adapter Gemini opsional

Aktifkan hanya setelah misi deterministik lulus tes dan kedua variabel terisi. Klien HTTP Rust menggunakan HTTPS, header `x-goog-api-key`, timeout awal 15 detik, dan batas respons. Kirim hanya metrik agregat, prioritas yang sudah dipilih, dan skill dari taksonomi. Validator menerima hanya format kalimat misi yang terbatas. Simpan cache hasil tervalidasi di luar direktori publik, dengan kunci yang mencakup repo, model, versi prompt dan skema, serta ringkasan input aman. Gunakan template untuk prioritas keamanan, timeout, rate limit, atau respons gagal validasi. Tes jalur ini melalui fake provider dan pastikan `generation_mode` menggambarkan hasil aktual. [Structured output Gemini](https://ai.google.dev/gemini-api/docs/structured-output), [ketentuan pemrosesan data dan harga](https://ai.google.dev/gemini-api/docs/pricing)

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
