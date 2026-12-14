# Batas dan keandalan GitGuild

Pipeline audit lokal dan pemutar memiliki batas yang berbeda. Tabel berikut merangkum perilaku pada checkout saat ini.

| Bagian | Batas yang diterapkan saat ini |
| --- | --- |
| Audit Rust awal | Menerima direktori lokal. Inventaris memakai filter beberapa direktori dan membaca file teks tanpa anggaran byte. Jalankan percobaan pada fixture lokal kecil dengan direktori kerja terpisah |
| Secret Sentry Rust awal | Memindai teks pada berkas yang dikunjungi. Pipeline audit hanya menulis jumlah temuan, sementara subperintah `scan-security` mencetak nilai yang disamarkan |
| Replay browser | Hingga 5.000 event. Impor melalui UI dibatasi 1 MiB. Parser juga memeriksa panjang input dan kondisi setiap event |
| Render browser | Kualitas HD memakai batas DPR 2 dan shadow map 2.048. Mode hemat daya membatasi DPR ke 1 dan mematikan shadow |

Rujukan implementasi ada di [CLI Rust](../crates/gitguild-cli/src/main.rs), [Sentry Rust](../crates/gitguild-core/src/sentry/), [replay.js](../src/replay.js), dan [scene.js](../src/scene.js). Rencana batas inventaris, clone, dan Gemini tercatat di [panduan backend Rust](RUST_BACKEND.md).

## Pemulihan saat gagal

- Audit CLI awal gagal atau keluarannya terpotong. Periksa path dan izin baca pada fixture, lalu ulangi dari direktori kerja percobaan baru.
- Replay tidak valid. UI menampilkan kesalahan parsing atau validasi. Periksa file berdasarkan [kontrak JSONL](DATA_CONTRACT.md) dan perbaiki produsen jika field yang dibutuhkan panel hilang.
- WebGL gagal. Browser tetap menyediakan status replay, panel bukti, dan unduhan. Uji jalur ini dengan [Playwright](PLAYWRIGHT.md).

Pada pipeline Rust lengkap, tahap fatal perlu menerbitkan event `ERROR` yang aman dan menyertakan identitas run. Jika layanan Gemini gagal dan template berhasil, Gap Analyst melaporkan `generation_mode: "template"`. Gunakan `run_id` untuk mencocokkan JSONL, state, dan blueprint.

## Benchmark yang bisa dibandingkan

Gunakan fixture lokal dengan ukuran, jumlah file, dan bahasa yang tercatat. Jalankan Rust dengan profil `--release`, jalankan beberapa pengulangan, dan catat OS, CPU, penyimpanan, versi toolchain, serta commit. Ukur waktu traversal dan waktu audit penuh secara terpisah. Keluarkan durasi clone dan request Gemini dari pengukuran traversal lokal. Laporkan median dan p95 beserta jumlah pengulangan dan peak RSS atau peak working set proses utama. Jika mengukur clone, catat proses anak dan durasi jaringan secara terpisah.

Angka `<50 MB` dan `<500 ms` dari usulan belum punya hasil benchmark untuk fixture yang ditentukan. Jadikan target eksplorasi sampai metode pengukuran dan hasilnya bisa diulang. Batas ukuran bundle juga perlu memakai satu definisi konsisten, misalnya total JavaScript gzip yang dimuat saat halaman pertama dibuka. Build lokal yang diperiksa sebelumnya menampilkan sekitar **197 kB gzip** untuk chunk JavaScript utama. Saat menilai regresi, jalankan `npm.cmd run build` pada commit yang diuji dan catat ukuran mentah serta gzip.

Untuk visual, sebutkan perangkat, DPR, viewport, kualitas render, dan kondisi GPU. Pengujian Chromium headless dapat mendeteksi regresi fungsional, sementara FPS dan kelancaran orbit perlu diukur pada perangkat target.
