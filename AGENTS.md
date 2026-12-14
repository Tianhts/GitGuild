# Panduan kerja GitGuild

- Mulai dari [ruang lingkup](docs/SYSTEM_DESIGN.md) dan [runbook](docs/INSTRUCT.md). Pipeline Python mencakup lima meja. Rust masih tahap migrasi dua meja.
- Saat mengubah integrasi, pakai [kontrak JSONL](docs/DATA_CONTRACT.md) dan registry di `src/agents.js`. Pertahankan pembacaan replay v1 dan uji payload v2 melalui panel yang menggunakannya.
- Audit membaca repo yang diizinkan. Tulis artefak audit ke direktori keluaran terpisah. Pakai fixture sintetis di `public/demo/` untuk tes publik, dan keluarkan secret mentah dari event, Markdown, state, dan log.
- Jalankan `npm test` untuk replay, `npm run build` untuk build, dan `npm run test:e2e` untuk alur browser yang terdampak. Gunakan suite Cargo atau Python saat mengubah produsen event. [Panduan Playwright](docs/PLAYWRIGHT.md)
