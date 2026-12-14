# Batas dan keandalan GitGuild

Pipeline audit lokal dan pemutar memiliki batas yang berbeda. Gunakan tabel ini saat menilai karakteristik implementasi Python dan menyiapkan pengganti Rust.

| Bagian | Batas yang diterapkan saat ini |
| --- | --- |
| Clone Python | HTTPS GitHub publik, kedalaman 200 commit, satu branch, tanpa submodule. Timeout 60 detik dan pemantauan ukuran clone 100 MiB |
| Inventaris Python | Hingga 5.000 file yang dikunjungi, maksimum 500 KiB per file, dan anggaran total 25 MiB. Symlink, junction, folder dependensi, dan pola generated yang diketahui dilewati |
| Secret Sentry Python | Pada repo Git, cakupan file yang terlacak saat ini. Pada folder tanpa Git, cakupan file lokal dinyatakan eksplisit. Ringkasan membatasi daftar hingga 200 detail dan menyimpan total temuan |
| Gemini Python | Timeout yang disetel 15.000 ms. Kunci atau model kosong, request gagal, atau keluaran gagal validasi akan memakai template. Prioritas keamanan memakai template |
| Replay browser | Hingga 5.000 event. Impor melalui UI dibatasi 1 MiB. Parser juga memeriksa panjang input dan kondisi setiap event |
| Render browser | Kualitas HD memakai batas DPR 2 dan shadow map 2.048. Mode hemat daya membatasi DPR ke 1 dan mematikan shadow |

Rujukan implementasi ada di [profiler.py](../backend/agents/profiler.py), [security_sentry.py](../backend/agents/security_sentry.py), [gap_analyst.py](../backend/agents/gap_analyst.py), [replay.js](../src/replay.js), dan [scene.js](../src/scene.js). Audit Rust awal memiliki traversal dan Sentry dasar. Batas Python perlu dibawa dan diuji saat tahap dipindah ke Rust.

## Pemulihan saat gagal

- Clone atau tahap fatal gagal. Baca event `ERROR` terakhir, periksa penyebab melalui input dan batas yang sesuai, lalu ulangi ke direktori output baru. Periksa `run_id` sebelum mengambil blueprint yang sudah ada dari run lain.
- LLM gagal. Gap Analyst beralih ke template berdasarkan prioritas dan bukti yang telah dihitung. `generation_mode` membantu membedakan hasil template, Gemini, dan cache.
- Replay tidak valid. UI menampilkan kesalahan parsing atau validasi. Periksa file berdasarkan [kontrak JSONL](DATA_CONTRACT.md) dan perbaiki produsen jika field yang dibutuhkan panel hilang.
- WebGL gagal. Browser tetap menyediakan status replay, panel bukti, dan unduhan. Uji jalur ini dengan [Playwright](PLAYWRIGHT.md).

## Benchmark yang bisa dibandingkan

Gunakan fixture lokal dengan ukuran, jumlah file, dan bahasa yang tercatat. Jalankan Rust dengan profil `--release`, jalankan beberapa pengulangan, dan catat OS, CPU, penyimpanan, versi toolchain, serta commit. Ukur waktu traversal dan waktu audit penuh secara terpisah. Keluarkan durasi clone dan request Gemini dari pengukuran traversal lokal. Laporkan median dan p95 beserta jumlah pengulangan dan peak RSS atau peak working set proses utama. Jika mengukur clone, catat proses anak dan durasi jaringan secara terpisah.

Angka `<50 MB` dan `<500 ms` dari usulan belum punya hasil benchmark untuk fixture yang ditentukan. Jadikan target eksplorasi sampai metode pengukuran dan hasilnya bisa diulang. Batas ukuran bundle juga perlu memakai satu definisi konsisten, misalnya total JavaScript gzip yang dimuat saat halaman pertama dibuka. Build lokal yang diperiksa sebelumnya menampilkan sekitar **197 kB gzip** untuk chunk JavaScript utama. Saat menilai regresi, jalankan `npm.cmd run build` pada commit yang diuji dan catat ukuran mentah serta gzip.

Untuk visual, sebutkan perangkat, DPR, viewport, kualitas render, dan kondisi GPU. Pengujian Chromium headless dapat mendeteksi regresi fungsional, sementara FPS dan kelancaran orbit perlu diukur pada perangkat target.
