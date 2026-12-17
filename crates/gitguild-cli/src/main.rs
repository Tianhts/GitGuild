use clap::{Parser, Subcommand};
use gitguild_core::schema::{AgentEvent, AgentId, Stage, Status};
use gitguild_core::sentry::SecuritySentry;
use gitguild_core::pipeline::{AuditContext, AuditPipeline};
use serde_json::json;
use std::fs::{self, File};
use std::io::Write;
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};
use walkdir::WalkDir;

#[derive(Parser)]
#[command(name = "gitguild")]
#[command(about = "GitGuild - High Performance Code Quality & Security Bureau")]
struct Cli {
    #[command(subcommand)]
    command: Commands,
}

#[derive(Subcommand)]
enum Commands {
    /// Pindai keamanan credential (Meja 2)
    ScanSecurity {
        #[arg(short, long, default_value = ".")]
        path: String,
    },
    /// Jalankan audit lengkap dan tulis ke public/events.jsonl (Meja 1 & 2)
    Audit {
        #[arg(short, long, default_value = ".")]
        path: String,
    },
}

fn get_ts() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_secs() as i64
}

fn main() {
    let cli = Cli::parse();

    match &cli.command {
        Commands::ScanSecurity { path } => {
            let sentry = SecuritySentry::default();
            let root = Path::new(path);
            println!("🛡️ Menjalankan Security Sentry pada: {}", root.display());

            let mut total = 0;
            for entry in WalkDir::new(root)
                .into_iter()
                .filter_entry(|e| {
                    let n = e.file_name().to_string_lossy();
                    n != ".git" && n != "node_modules" && n != "target" && n != "venv"
                })
                .filter_map(|e| e.ok())
            {
                if entry.file_type().is_file() {
                    if let Ok(content) = fs::read_to_string(entry.path()) {
                        let findings = sentry.scan_file_content(&entry.path().to_string_lossy(), &content);
                        for f in findings {
                            println!("  [TEMUAN] {} di {}:{} -> Nilai: {}", f.rule_id, f.file_path, f.line_number, f.masked_value);
                            total += 1;
                        }
                    }
                }
            }
            println!("\nSelesai: {} temuan keamanan.", total);
        }

        Commands::Audit { path } => {
            
            let has_gitignore = root.join(".gitignore").exists();
            let has_license = root.join("LICENSE").exists() || root.join("LICENSE.md").exists();

            let ctx = AuditContext {
                run_id: &run_id,
                repo: &repo,
                scanned_files: &file_payloads,
                has_ci: inventory.has_ci,
                has_tests: inventory.has_tests,
                has_gitignore,
                has_license,
            };

            let result = pipeline.execute(&ctx);
            let root = Path::new(path);
            let run_id = format!("run-{}", get_ts());
            let output_path = Path::new("public/events.jsonl");

            // Buat folder public jika belum ada
            if let Some(parent) = output_path.parent() {
                fs::create_dir_all(parent).unwrap();
            }

            // Reset / Buat file events.jsonl baru
            let mut file = File::create(output_path).expect("Gagal membuat public/events.jsonl");

            println!("🚀 [BACKEND RUST] Memulai Pipeline Audit untuk: {}", root.display());

            // ==========================================
            // 1. MEJA 1: THE PROFILER (Statistik Kode)
            // ==========================================
            println!("  -> Menjalankan Meja 1: The Profiler...");
            
            let mut total_files = 0;
            let mut total_lines = 0;
            let mut has_ci = false;
            let mut has_tests = false;

            for entry in WalkDir::new(root)
                .into_iter()
                .filter_entry(|e| {
                    let n = e.file_name().to_string_lossy();
                    n != ".git" && n != "node_modules" && n != "target" && n != "venv" && n != "dist"
                })
                .filter_map(|e| e.ok())
            {
                let p = entry.path().to_string_lossy();
                if p.contains(".github/workflows") || p.contains(".gitlab-ci") {
                    has_ci = true;
                }
                if p.contains("test") || p.contains("spec") {
                    has_tests = true;
                }

                if entry.file_type().is_file() {
                    let ext = entry.path().extension().and_then(|s| s.to_str()).unwrap_or("");
                    if ["rs", "js", "ts", "py", "html", "css"].contains(&ext) {
                        total_files += 1;
                        if let Ok(content) = fs::read_to_string(entry.path()) {
                            total_lines += content.lines().count();
                        }
                    }
                }
            }

            // Tulis Event Meja 1: Working
            let evt1_start = AgentEvent {
                schema_version: "2.0".to_string(),
                run_id: run_id.clone(),
                repo: "local/repo".to_string(),
                event_id: "evt-01".to_string(),
                ts: get_ts(),
                duration_ms: 100,
                agent_id: AgentId::Profiler,
                desk_id: 1,
                stage: Stage::StaticAudit,
                status: Status::Working,
                bubble_text: format!("Membedah {} berkas sumber kode...", total_files),
                payload: json!({ "files_found": total_files }),
            };
            writeln!(file, "{}", serde_json::to_string(&evt1_start).unwrap()).unwrap();

            // Tulis Event Meja 1: Success
            let evt1_done = AgentEvent {
                schema_version: "2.0".to_string(),
                run_id: run_id.clone(),
                repo: "local/repo".to_string(),
                event_id: "evt-02".to_string(),
                ts: get_ts(),
                duration_ms: 250,
                agent_id: AgentId::Profiler,
                desk_id: 1,
                stage: Stage::StaticAudit,
                status: Status::Success,
                bubble_text: format!("{} baris kode | CI: {} | Test: {}", 
                    total_lines, 
                    if has_ci { "Ada ✓" } else { "Nol ✗" },
                    if has_tests { "Ada ✓" } else { "Nol ✗" }
                ),
                payload: json!({
                    "total_lines": total_lines,
                    "total_files": total_files,
                    "has_ci": has_ci,
                    "has_tests": has_tests
                }),
            };
            writeln!(file, "{}", serde_json::to_string(&evt1_done).unwrap()).unwrap();

            // ==========================================
            // 2. MEJA 2: SECURITY SENTRY
            // ==========================================
            println!("  -> Menjalankan Meja 2: Security Sentry...");
            let sentry = SecuritySentry::default();
            let mut secret_findings_count = 0;

            let evt2_start = AgentEvent {
                schema_version: "2.0".to_string(),
                run_id: run_id.clone(),
                repo: "local/repo".to_string(),
                event_id: "evt-03".to_string(),
                ts: get_ts(),
                duration_ms: 120,
                agent_id: AgentId::SecuritySentry,
                desk_id: 2,
                stage: Stage::SecurityScan,
                status: Status::Working,
                bubble_text: "Memindai potensi kebocoran API Key...".to_string(),
                payload: json!({}),
            };
            writeln!(file, "{}", serde_json::to_string(&evt2_start).unwrap()).unwrap();

            for entry in WalkDir::new(root)
                .into_iter()
                .filter_entry(|e| {
                    let n = e.file_name().to_string_lossy();
                    n != ".git" && n != "node_modules" && n != "target" && n != "venv" && n != "dist"
                })
                .filter_map(|e| e.ok())
            {
                if entry.file_type().is_file() {
                    if let Ok(content) = fs::read_to_string(entry.path()) {
                        let findings = sentry.scan_file_content(&entry.path().to_string_lossy(), &content);
                        secret_findings_count += findings.len();
                    }
                }
            }

            let evt2_done = AgentEvent {
                schema_version: "2.0".to_string(),
                run_id: run_id.clone(),
                repo: "local/repo".to_string(),
                event_id: "evt-04".to_string(),
                ts: get_ts(),
                duration_ms: 300,
                agent_id: AgentId::SecuritySentry,
                desk_id: 2,
                stage: Stage::SecurityScan,
                status: Status::Success,
                bubble_text: if secret_findings_count == 0 {
                    "Tidak ditemukan pola credential yang dikenal pada file yang dibaca.".to_string()
                } else {
                    format!("Waspada: {} potensi secret ditemukan!", secret_findings_count)
                },
                payload: json!({ "findings_count": secret_findings_count }),
            };
            writeln!(file, "{}", serde_json::to_string(&evt2_done).unwrap()).unwrap();

            println!("\n✅ Pipeline Selesai! Berkas 'public/events.jsonl' berhasil diperbarui.");
        }
    }
}
