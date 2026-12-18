# Batas dan keandalan GitGuild

Pipeline audit lokal dan pemutar memiliki batas yang berbeda. Tabel berikut merangkum perilaku pada checkout saat ini.

| Bagian | Batas yang diterapkan saat ini |
| --- | --- |
| Audit Rust | Menerima direktori lokal. Inventaris membatasi kunjungan hingga 5.000 entri, pembacaan hingga 500 KiB per file dan 25 MiB total. Output tiap run disimpan di luar target dan `public/` |
| Secret Sentry | Memindai file teks dalam cakupan `local_files`. Laporan menyertakan total serta maksimal 200 detail dengan `[REDACTED]`. Cakupan saat ini meliputi file kerja yang terbaca tanpa pemeriksaan index atau riwayat Git |
| Market Radar dan misi | Memakai snapshot lokal bertanggal dan perumusan misi berbasis aturan. Snapshot bawaan berisi delapan deskripsi ilustratif |
| Replay browser | Hingga 5.000 event. Impor melalui UI dibatasi 1 MiB. Parser juga memeriksa panjang input dan kondisi setiap event |
| Render browser | Kualitas HD memakai batas DPR 2 dan shadow map 2.048. Mode hemat daya membatasi DPR ke 1 dan mematikan shadow |

Rujukan implementasi ada di [inventaris Rust](../crates/gitguild-cli/src/repository.rs), [Sentry Rust](../crates/gitguild-core/src/sentry/), [replay.js](../src/replay.js), dan [scene.js](../src/scene.js). Rencana clone dan Gemini tercatat di [panduan backend Rust](RUST_BACKEND.md).

## Pemulihan saat gagal

- Audit CLI gagal. Periksa path target, snapshot, dan izin baca/tulis, lalu ulangi perintah. Baca path direktori run yang dicetak untuk menemukan hasil eksekusi terbaru.
- Replay tidak valid. UI menampilkan kesalahan parsing atau validasi. Periksa file berdasarkan [kontrak JSONL](DATA_CONTRACT.md) dan perbaiki produsen jika field yang dibutuhkan panel hilang.
- WebGL gagal. Browser tetap menyediakan status replay, panel bukti, dan unduhan. Uji jalur ini dengan [Playwright](PLAYWRIGHT.md).

CLI melaporkan kegagalan argumen, snapshot, dan publikasi lokal dengan exit code gagal. Penulisan memakai direktori staging sebelum direktori run diterbitkan. Gunakan `run_id` untuk mencocokkan JSONL, state, dan blueprint. Gap Analyst melaporkan `generation_mode: "template"` untuk misi berbasis aturan.

## Benchmark yang bisa dibandingkan

Gunakan fixture lokal dengan ukuran, jumlah file, dan bahasa yang tercatat. Jalankan Rust dengan profil `--release`, jalankan beberapa pengulangan, dan catat OS, CPU, penyimpanan, versi toolchain, serta commit. Ukur waktu traversal dan waktu audit penuh secara terpisah. Keluarkan durasi clone dan request Gemini dari pengukuran traversal lokal. Laporkan median dan p95 beserta jumlah pengulangan dan peak RSS atau peak working set proses utama. Jika mengukur clone, catat proses anak dan durasi jaringan secara terpisah.

Angka `<50 MB` dan `<500 ms` dari usulan belum punya hasil benchmark untuk fixture yang ditentukan. Jadikan target eksplorasi sampai metode pengukuran dan hasilnya bisa diulang. Batas ukuran bundle juga perlu memakai satu definisi konsisten, misalnya total JavaScript gzip yang dimuat saat halaman pertama dibuka. Build lokal yang diperiksa sebelumnya menampilkan sekitar **197 kB gzip** untuk chunk JavaScript utama. Saat menilai regresi, jalankan `npm.cmd run build` pada commit yang diuji dan catat ukuran mentah serta gzip.

Untuk visual, sebutkan perangkat, DPR, viewport, kualitas render, dan kondisi GPU. Pengujian Chromium headless dapat mendeteksi regresi fungsional, sementara FPS dan kelancaran orbit perlu diukur pada perangkat target.
