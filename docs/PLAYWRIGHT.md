# Pengujian browser dengan Playwright

Suite di [`tests/e2e/`](../tests/e2e/) membuka build produksi GitGuild melalui server preview Vite. Konfigurasi ada di [`playwright.config.js`](../playwright.config.js). Semua skenario memakai data sintetis dan berjalan dengan Chromium lokal.

## Jalankan suite

Pada setup awal, pasang dependensi dan browser dari versi Playwright yang terkunci.

```powershell
npm.cmd ci
npm.cmd run test:e2e:install
npm.cmd run test:e2e
```

Runner membangun situs, membuka preview di `http://127.0.0.1:4173`, lalu menutup server ketika suite selesai. Jalankan tes saat port itu kosong. Chromium bawaan Playwright dipakai secara default. Jika sudah punya Chromium lokal, Anda dapat menunjuk executable-nya lewat `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`.

Untuk melihat browser saat menelusuri kegagalan, gunakan `npm.cmd run test:e2e -- --headed`. Buka laporan dengan `npx.cmd playwright show-report`. Bukti kegagalan berada di `test-results/` dan dapat memuat screenshot dan trace. Buka trace dengan `npx.cmd playwright show-trace` diikuti path berkas `trace.zip` yang dilaporkan runner.

## Skenario yang diperiksa

| Skenario | Bukti |
| --- | --- |
| Kantor publik | Kanvas WebGL muncul dengan ukuran nyata, lima label CSS2D terpasang, kontrol putar/jeda berfungsi, dan viewport ponsel tidak melebar |
| Replay v2 sampai Architect | Fixture Python API menampilkan hasil Profiler, Sentry, Market Radar, Gap Analyst, dan Architect. Unduhan Markdown cocok dengan isi blueprint fixture |
| Kompatibilitas v1 dan input rusak | Fixture lama diputar dengan penanda tahap yang belum direkam. JSONL rusak ditolak sambil mempertahankan run valid yang sedang dipilih |
| Fallback WebGL | Ketika pembuatan konteks WebGL diblokir di browser tes, panel tetap memutar event dan menghasilkan laporan JSON |

Suite menunggu kondisi UI. `#scene-container canvas` adalah kanvas 3D dan `.desk-label` adalah label CSS2D. Ringkasan event dapat dibaca di `#event-log`, sedangkan `.bubble` saat ini disembunyikan. Gunakan kontrol posisi replay untuk menguji hasil akhir tanpa bergantung pada durasi animasi. [Playwright Assertions](https://playwright.dev/docs/test-assertions)

Saat mengubah geometri kantor, pencahayaan, animasi kamera, atau monitor, lakukan inspeksi visual pada desktop dan ponsel. Coba opsi **Kamera mengikuti pipeline** dengan preferensi gerak standar. Suite memakai preferensi gerak dikurangi agar replay mudah dikendalikan. Screenshot saat kegagalan membantu diagnosis, sementara inspeksi tampilan tetap diperlukan untuk perubahan artistik.

## Verifikasi di GitHub Actions

Workflow [Verify frontend](../.github/workflows/verify-frontend.yml) menjalankan tes Node.js, memasang Chromium dengan `npm run test:e2e:install -- --with-deps`, lalu menjalankan E2E terhadap hasil build. Saat job gagal, laporan dan bukti browser yang tersedia diunggah sebagai artefak `playwright-diagnostics`. [Playwright CI](https://playwright.dev/docs/ci)

Runner dikunci ke `ubuntu-24.04` karena Playwright 1.60.0 mendukung instalasi dependensi Chromium pada versi tersebut. Run #2 berhenti sebelum E2E karena `ubuntu-latest` memilih Ubuntu 26.04. Saat menaikkan versi runner, periksa kompatibilitas versi Playwright yang tercatat di lockfile. [Log run #2](https://github.com/Tianhts/GitGuild/actions/runs/49234865897/job/151467203804#step:6:1)

## Peran Playwright MCP

Playwright Test menyimpan skenario dan assertion yang dapat diulang oleh developer atau CI. Playwright MCP menyediakan akses browser untuk eksplorasi oleh asisten koding. Gunakan MCP bila konektor tersedia, misalnya untuk memeriksa fokus kamera, keterbacaan label, atau desain ponsel setelah perubahan. [Playwright MCP](https://github.com/microsoft/playwright-mcp)
