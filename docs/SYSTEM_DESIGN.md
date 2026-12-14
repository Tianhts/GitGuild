# Arsitektur dan ruang lingkup GitGuild Office

GitGuild Office membantu pemilik repo melihat bukti audit statis dan mendapatkan satu rencana perbaikan. Lima meja di kantor 3D memutar kembali hasil audit dan memberi konteks untuk metrik kode, temuan keamanan, dan sinyal teknologi pasar.

## Ruang lingkup MVP

- Satu run menganalisis direktori lokal atau repo publik GitHub yang diizinkan pemiliknya. Pipeline membaca berkas dan metadata Git. Direktori keluaran berada di luar target audit.
- Backend menghasilkan replay JSONL, state analisis, dan blueprint Markdown. Logika audit dan prioritas berjalan secara deterministik. Gemini dapat merumuskan satu misi dari metrik agregat setelah prioritas dipilih.
- Situs publik menyajikan tiga run sintetis. Pengunjung juga dapat membuka replay sendiri dari browser. UI menyediakan play, pause, seek, pergantian demo, fokus kamera, hasil audit, dan unduhan blueprint. Saat WebGL tidak tersedia, panel dan replay tetap berfungsi.
- Akun, audit melalui API publik, penyimpanan histori di database, pemindaian riwayat Git, dan perubahan otomatis ke repo target berada di luar ruang lingkup MVP. Saat ini blueprint adalah panduan untuk developer.

## Alur data

```mermaid
flowchart LR
    A["Repo lokal atau repo publik yang diizinkan"] --> B["CLI audit lokal"]
    B --> C["events.jsonl"]
    B --> D["analysis_state.json + MISSION_CHALLENGE.md"]
    C --> E["Impor replay di browser"]
    F["Fixture sintetis di public/demo/"] --> E
    E --> G["ReplayEngine → panel dan kantor Three.js"]
```

Pemutar membaca berkas yang dipilih dalam urutan baris. Registry di `src/agents.js` memetakan identitas pekerja ke posisi meja. `src/main.js` menerapkan event ke panel dan scene. Vite membuat aset untuk hosting statis pada `dist/`. Drizzle di `src/db/schema.js` mendefinisikan tabel dan migrasi yang belum dipakai pipeline atau replay.

## Lima tahap audit

| Meja | Peran | Data yang dihasilkan |
| --- | --- | --- |
| 1 | Profiler | NLOC, distribusi kompleksitas, bukti konfigurasi test dan CI, serta stack yang dikenali |
| 2 | Secret Sentry | Indikasi dengan nilai `[REDACTED]`, lingkup pemindaian, keberadaan `.gitignore`, dan identifikasi lisensi |
| 3 | Market Radar | Persentase dan jumlah kecocokan istilah pada snapshot bertanggal, beserta bukti stack yang sudah ditemukan |
| 4 | Gap Analyst | Kekuatan, celah yang teramati, satu prioritas, dan kalimat misi |
| 5 | Mission Architect | Langkah dengan status path dan kriteria selesai dalam `MISSION_CHALLENGE.md` |

Keberadaan konfigurasi test atau CI adalah bukti struktur repo. Kelulusan hanya bisa dibuktikan dari eksekusi yang berizin di lingkungan terpisah. Temuan Sentry perlu ditinjau sesuai pola dan cakupan yang dilaporkan. Snapshot bawaan berisi contoh ilustratif, dan snapshot terkurasi pun hanya menyatakan kecocokan dalam kumpulan lowongannya.

## Implementasi dan arah migrasi

| Komponen | Status |
| --- | --- |
| `backend/` | Pipeline Python yang menjalankan kelima tahap, termasuk clone dangkal untuk repo publik yang diizinkan, fallback dan cache Gemini opsional, serta artefak lengkap |
| `crates/gitguild-cli/` dan `crates/gitguild-core/` | Implementasi Rust awal untuk direktori lokal. Audit menghasilkan empat event dari Profiler dan Sentry dengan payload dasar |
| `data/hn_jobs_snapshot.json` | Salinan snapshot yang tersedia untuk port Rust. Matcher Python saat ini memakai `backend/data/hn_jobs_snapshot.json` |
| `src/` dan `public/demo/` | UI replay v1 dan v2, kantor 3D, dan tiga fixture sintetis lengkap |

Saat memindahkan pipeline ke Rust, mulai dari inventaris terbatas, metrik Profiler, laporan Sentry, dan direktori keluaran lokal. Lanjutkan dengan Market Radar, Gap Analyst berbasis aturan, dan Mission Architect. Tambahkan pemanggilan Gemini opsional setelah prioritas dan output deterministik teruji.

Rust siap menggantikan Python saat kelima tahap menghasilkan sepuluh event yang mengisi panel, state dan blueprint merujuk run yang sama, serta fixture dengan temuan dan kegagalan tetap ditangani dengan benar. Sebelum itu, Python menjadi acuan keluaran dan fallback pengembangan.

Baca [kontrak event](DATA_CONTRACT.md), [runbook pengembangan](INSTRUCT.md), dan [batas reliabilitas](RELIABILITY.md) saat mengubah lapisan ini.
