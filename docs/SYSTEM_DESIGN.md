# Arsitektur dan ruang lingkup GitGuild Office

GitGuild Office membantu pemilik repo melihat bukti audit statis dan mendapatkan satu rencana perbaikan. Lima meja di kantor 3D memutar kembali hasil audit dan memberi konteks untuk metrik kode, temuan keamanan, dan sinyal teknologi pasar.

## Ruang lingkup MVP

Bagian ini menggambarkan sasaran sistem. Status setiap komponen ada di bagian implementasi.

- Satu run menganalisis direktori lokal atau repo publik GitHub yang diizinkan pemiliknya. Pipeline membaca berkas dan metadata Git. Direktori keluaran berada di luar target audit.
- Backend menghasilkan replay JSONL, state analisis, dan blueprint Markdown. Logika audit dan prioritas berjalan secara deterministik. Audit browser lokal dapat menambahkan ringkasan Gemini dari metrik agregat dan prioritas yang sudah dipilih.
- Situs publik menyajikan tiga run sintetis. Pengunjung juga dapat membuka replay sendiri dari browser. UI menyediakan play, pause, seek, pergantian demo, fokus kamera, hasil audit, dan unduhan blueprint. Saat WebGL tidak tersedia, panel dan replay tetap berfungsi.
- Akun, audit melalui API publik, penyimpanan histori di database, pemindaian riwayat Git, dan perubahan otomatis ke repo target berada di luar ruang lingkup MVP. Saat ini blueprint adalah panduan untuk developer.

## Alur data

```mermaid
flowchart LR
    A["Direktori lokal yang diizinkan"] --> B["CLI audit lokal"]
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
| 1 | Profiler | NLOC, estimasi distribusi kompleksitas, bukti konfigurasi test dan CI, serta stack yang dikenali |
| 2 | Secret Sentry | Indikasi dengan nilai `[REDACTED]`, lingkup pemindaian, serta bukti keberadaan `.gitignore` dan file lisensi |
| 3 | Market Radar | Persentase dan jumlah kecocokan istilah pada snapshot bertanggal, beserta bukti stack yang sudah ditemukan |
| 4 | Gap Analyst | Kekuatan, celah yang teramati, satu prioritas, dan kalimat misi |
| 5 | Mission Architect | Langkah dengan status path dan kriteria selesai dalam `MISSION_CHALLENGE.md` |

Keberadaan konfigurasi test atau CI adalah bukti struktur repo. Kelulusan hanya bisa dibuktikan dari eksekusi yang berizin di lingkungan terpisah. Temuan Sentry perlu ditinjau sesuai pola dan cakupan yang dilaporkan. Snapshot bawaan berisi contoh ilustratif, dan snapshot terkurasi pun hanya menyatakan kecocokan dalam kumpulan lowongannya.

## Implementasi dan arah migrasi

| Komponen | Status |
| --- | --- |
| `crates/gitguild-cli/` dan `crates/gitguild-core/` | Audit direktori lokal menghasilkan sepuluh event dari lima meja, state JSON, dan blueprint Markdown dalam satu direktori run |
| `data/hn_jobs_snapshot.json` | Snapshot bawaan Market Radar dengan delapan deskripsi sintetis bertanggal 2026-11-28 |
| `src/` dan `public/demo/` | UI replay v1 dan v2, kantor 3D, dan tiga fixture sintetis lengkap |

Pipeline Rust memakai satu inventaris berbatas untuk direktori lokal. Market Radar menghitung kecocokan snapshot, Gap Analyst memilih prioritas berbasis aturan, dan Mission Architect menyusun blueprint. Server pengembangan bisa mengunduh snapshot repo GitHub publik, menjalankan Rust, lalu mengirim replay ke browser. Jika diminta pengguna, server menambahkan ringkasan Gemini. Inventaris dari index Git masih direncanakan.

Baca [panduan backend Rust](RUST_BACKEND.md), [kontrak event](DATA_CONTRACT.md), [runbook pengembangan](INSTRUCT.md), dan [batas reliabilitas](RELIABILITY.md) saat mengubah lapisan ini.
