# Kontrak replay JSONL GitGuild v2.0

Dokumen ini menetapkan keluaran lengkap untuk backend Rust dan cara UI membacanya. Pembaca browser ada di [src/replay.js](../src/replay.js), dan fixture lengkap ada di [public/demo/](../public/demo/). CLI Rust saat ini menghasilkan payload dasar dari dua tahap. Urutan pengembangan produsen ada di [panduan backend Rust](RUST_BACKEND.md). Skema Drizzle digunakan sebagai representasi penyimpanan.

## Satu berkas, satu run

Gunakan UTF-8 dengan satu objek JSON per baris. Browser memutar urutan baris dan memeriksa identitas run, identitas repo, dan keunikan `event_id`. Tampilan memakai `agent_id` sebagai identitas pekerja. `desk_id` adalah posisi pada layout dan browser menormalkannya lewat registry.

| Meja | `agent_id` | `stage` |
| --- | --- | --- |
| 1 | `profiler` | `STATIC_AUDIT` |
| 2 | `security_sentry` | `SECURITY_SCAN` |
| 3 | `market_hunter` | `MARKET_MATCH` |
| 4 | `gap_analyst` | `SYNTHESIS` |
| 5 | `mission_architect` | `MISSION_BLUEPRINT` |

Run lengkap memiliki satu `WORKING` dan satu `SUCCESS` per tahap. `ERROR` dipakai saat tahap gagal. Bila Sentry selesai dan memiliki temuan, event tetap `SUCCESS` dan hasilnya muncul dalam payload. `IDLE` adalah keadaan UI sebelum event diputar.

| Field | Tipe | Arti |
| --- | --- | --- |
| `schema_version` | string | `"2.0"` untuk produsen baru |
| `run_id`, `repo` | string | Identitas yang sama pada seluruh event run |
| `event_id` | string | ID unik dalam run. ID run dan nomor event dapat digunakan untuk membentuknya |
| `ts` | integer | Waktu Unix dalam detik |
| `duration_ms` | integer | Jeda presentasi dalam milidetik. Browser membatasi ke 600–8.000 ms sebelum menerapkan kecepatan replay |
| `agent_id`, `desk_id`, `stage` | string, integer, string | Identitas, posisi, dan tahap sesuai tabel |
| `status` | string | `WORKING`, `SUCCESS`, atau `ERROR` |
| `bubble_text` | string | Ringkasan singkat yang aman ditampilkan di log atau label |
| `payload` | object | Data per tahap. Event `WORKING` dapat membawa `{}` |
| `demo`, `data_kind` | opsional | Fixture publik menandai data ilustratif dengan `true` dan `"illustrative"` |

Durasi audit sungguhan untuk Profiler tersedia pada `payload.audit_duration_ms`. Perubahan bidang kompatibel dapat memakai field opsional. Untuk perubahan yang mematahkan pembacaan data lama, rencanakan versi baru beserta fixture dan jalur migrasi.

```jsonl
{"schema_version":"2.0","run_id":"contoh-01","repo":"demo/python-api","event_id":"contoh-01:1","ts":1795827600,"duration_ms":2200,"agent_id":"profiler","desk_id":1,"stage":"STATIC_AUDIT","status":"WORKING","bubble_text":"Memeriksa bukti statis repositori.","payload":{},"demo":true,"data_kind":"illustrative"}
```

## Payload hasil tiap meja

| Meja | Field yang digunakan UI | Makna |
| --- | --- | --- |
| Profiler | `primary_language`, `total_files_analyzed`, `total_functions`, `total_nloc`, `avg_ccn`, `p90_ccn`, `max_ccn`, `high_complexity_funcs`, `has_tests`, `has_ci` | Metrik nonnegatif dan indikasi konfigurasi. Payload dapat menyertakan `stack`, `detected_dependencies`, `detected_skills`, dan bukti inspeksi |
| Secret Sentry | `findings`, `total_findings`, `scanned`, `scanned_files`, `skipped_files`, `scan_scope`, `tracked_files_only`, `history_scanned`, `has_gitignore`, `license`, `warnings` | Setiap temuan berisi `type`, file relatif `file`, nomor baris `line` mulai dari 1, dan `masked: "[REDACTED]"`. `severity` dapat bernilai `high` atau `review`. Produsen dapat membatasi detail dan tetap menyertakan total |
| Market Radar | `snapshot_date`, `snapshot_kind`, `source`, `sample_size`, `benchmark_skills`, `detected_in_code`, `missing_market_skills`, `skill_demand` | Snapshot `illustrative` atau `curated`. Baris permintaan berisi `skill`, `count`, dan `percentage` antara 0–100 |
| Gap Analyst | `strengths`, `observed_gaps`, `priority`, `actionable_mission`, `generation_mode` | Prioritas dan bukti dari aturan. `generation_mode` bernilai `template`, `gemini`, atau `cache`. `fallback_reason` memberi konteks jika tersedia |
| Mission Architect | `filename`, `title`, `priority`, `steps`, `acceptance_criteria`, `markdown` | Semua field ini diperlukan pada `SUCCESS` v2. `filename` selalu `MISSION_CHALLENGE.md`. Judul, Markdown, langkah, dan kriteria harus berisi nilai |

Prioritas yang dikenal adalah `security`, `tests`, `complexity`, `ci`, `stack`, dan `maintenance`. Langkah blueprint memiliki `title`, `instructions`, `path`, dan `path_status`. Status `existing` menunjuk berkas yang terverifikasi. Status `create` mengusulkan path baru. Langkah manual membawa `path_status: "not_applicable"` dan `path: null`. Path berkas harus relatif di dalam repo. Jika path tidak bisa dibuktikan, gunakan langkah manual.

Model state lengkap berisi `schema_version`, `run_id`, `repo`, `metrics`, `stack`, `security`, `market`, `synthesis`, dan `mission`. Blueprint dan state ditulis sebagai artefak lokal bersama replay. UI mengunduh Markdown dari payload Architect, sehingga replay dapat dibuka tanpa artefak tambahan.

Gunakan `[REDACTED]` sebagai representasi nilai credential pada jalur keluaran. Tuliskan ringkasan dan klasifikasi tanpa menyalin nilai asli atau cuplikan source yang sensitif ke JSONL, Markdown, state, atau log. Simpan hasil audit di luar `public/` sebelum memilih data yang layak dipublikasikan. Sentry Rust awal masih perlu diselaraskan dengan redaksi ini.

## Pembacaan lama dan kegagalan

Replay v1 memakai meja 1, 2, 3 untuk `profiler`, `market_hunter`, dan `gap_analyst`. Browser memindahkan mereka ke posisi 1, 3, dan 4 pada layout v2. Sentry dan Architect tampil sebagai *Tidak direkam* jika tahapnya tidak ada. Parser juga mengisi field lama yang bisa dipulihkan secara aman.

`seq` dan objek `error` terpisah tidak menjadi syarat format. Pada kegagalan tahap, produsen mengirim `ERROR` dengan ringkasan aman dan `payload.error_type`. Saat Gemini gagal dan misi template berhasil, Gap Analyst tetap mengirim `SUCCESS` dengan `generation_mode: "template"`.

Parser menerima beberapa payload parsial untuk kompatibilitas. Karena itu, berkas berhasil diparse belum membuktikan semua panel bisa terisi. Contohnya, audit Rust awal mengirim `total_lines` dan `total_files`, sementara UI mengharapkan NLOC dan jumlah file yang dianalisis. Pakai [fixture ilustratif](../public/demo/) dan [pengujian UI](PLAYWRIGHT.md) untuk memverifikasi hasil sampai meja kelima.
