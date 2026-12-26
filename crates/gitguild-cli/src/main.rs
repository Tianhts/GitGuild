mod gemini;
mod publish;
mod repository;

use clap::{Parser, Subcommand};
use gitguild_core::pipeline::{AuditContext, AuditPipeline};
use gitguild_core::sentry::SecuritySentry;
use repository::Inventory;
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::ExitCode;

const BUNDLED_SNAPSHOT: &str = include_str!("../../../data/hn_jobs_snapshot.json");
const MAX_SNAPSHOT_BYTES: u64 = 1024 * 1024;

#[derive(Parser)]
#[command(name = "gitguild", about = "Audit statis dan replay GitGuild")]
struct Cli {
    #[arg(
        long,
        global = true,
        value_name = "PATH",
        help = "File konfigurasi Gemini untuk audit"
    )]
    env_file: Option<PathBuf>,
    #[arg(
        long,
        global = true,
        help = "Jalankan audit berbasis aturan lokal tanpa Gemini"
    )]
    offline: bool,
    #[command(subcommand)]
    command: Commands,
}

#[derive(Subcommand)]
enum Commands {
    /// Pindai pola credential pada direktori lokal
    ScanSecurity {
        #[arg(short, long, default_value = ".")]
        path: PathBuf,
    },
    /// Jalankan lima tahap audit lokal dan simpan artefak dalam satu direktori run
    Audit {
        #[arg(short, long, default_value = ".")]
        path: PathBuf,
        #[arg(long)]
        repo_id: Option<String>,
        #[arg(
            long,
            help = "Induk hasil audit (bawaan: folder sementara sistem/GitGuild)"
        )]
        output_dir: Option<PathBuf>,
        #[arg(
            long,
            help = "Snapshot JSON lokal (bawaan: snapshot ilustratif GitGuild)"
        )]
        snapshot: Option<PathBuf>,
    },
}

fn main() -> ExitCode {
    match run(Cli::parse()) {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            eprintln!("Audit gagal. {error}");
            ExitCode::FAILURE
        }
    }
}

fn run(
    Cli {
        command,
        env_file,
        offline,
    }: Cli,
) -> Result<(), String> {
    match command {
        Commands::ScanSecurity { path } => {
            let root = audit_root(&path)?;
            let inventory = Inventory::inspect(&root);
            let report = SecuritySentry::default().report(
                &inventory.files,
                inventory.has_gitignore,
                inventory.has_license,
                inventory.skipped_files,
            );
            for finding in report.findings {
                println!(
                    "  [TEMUAN] {} di {}:{} | {}",
                    finding.rule_id, finding.file_path, finding.line_number, finding.masked_value
                );
            }
            println!(
                "{} temuan pola credential pada {} file yang dibaca.",
                report.total_findings,
                inventory.files.len()
            );
            if report.findings_truncated {
                println!("Jumlah detail yang ditampilkan dibatasi.");
            }
            if inventory.skipped_files > 0 {
                println!("Sebagian entri terlewati karena filter pembacaan atau batas inspeksi.");
            }
            Ok(())
        }
        Commands::Audit {
            path,
            repo_id,
            output_dir,
            snapshot,
        } => {
            let root = audit_root(&path)?;
            let output_dir = std::path::absolute(
                output_dir.unwrap_or_else(|| std::env::temp_dir().join("GitGuild")),
            )
            .map_err(|error| format!("Output tidak dapat digunakan. {error}"))?;
            let destination = publish::destination(&output_dir, &root)
                .map_err(|error| format!("Output tidak dapat digunakan. {error}"))?;
            let repo = repo_label(&root, repo_id.as_deref())?;
            let pipeline = match snapshot {
                Some(path) => AuditPipeline::new(&read_snapshot(&path)?),
                None => AuditPipeline::new(BUNDLED_SNAPSHOT),
            }?;
            let inventory = Inventory::inspect(&root);
            let run_id = publish::new_run_id();
            let context = AuditContext {
                run_id: &run_id,
                repo: &repo,
                scanned_files: &inventory.files,
                has_ci: inventory.has_ci,
                has_tests: inventory.has_tests,
                has_gitignore: inventory.has_gitignore,
                has_license: inventory.has_license,
                skipped_files: inventory.skipped_files,
            };
            let mut result = pipeline.execute(&context);
            let gemini_status = env_file
                .as_deref()
                .filter(|_| !offline)
                .map(|path| gemini::enrich(&mut result, path));
            publish::write_run(&destination, &context, &result)
                .map_err(|error| format!("Gagal menyimpan artefak. {error}"))?;

            println!("Audit selesai. {} event dari 5 meja.", result.events.len());
            if let Some(status) = gemini_status {
                println!("{status}");
            }
            if inventory.files.is_empty() {
                println!("Tidak ada file yang terbaca. Replay merekam cakupan audit kosong.");
            }
            println!(
                "Replay untuk Impor replay: {}",
                output_dir.join(&run_id).join("events.jsonl").display()
            );
            Ok(())
        }
    }
}

fn audit_root(path: &Path) -> Result<PathBuf, String> {
    fs::canonicalize(path)
        .ok()
        .filter(|root| root.is_dir())
        .ok_or_else(|| "Target audit harus berupa direktori yang tersedia.".into())
}

fn read_snapshot(path: &Path) -> Result<String, String> {
    let metadata = fs::metadata(path).map_err(|error| {
        if error.kind() == std::io::ErrorKind::NotFound {
            "File snapshot tidak ditemukan. Periksa path --snapshot atau hapus opsi itu untuk memakai snapshot bawaan."
        } else {
            "File snapshot tidak dapat diakses."
        }
        .to_owned()
    })?;
    if !metadata.is_file() {
        return Err("Snapshot harus berupa file JSON lokal.".into());
    }
    let mut snapshot = String::new();
    let bytes_read = fs::File::open(path)
        .and_then(|file| {
            file.take(MAX_SNAPSHOT_BYTES + 1)
                .read_to_string(&mut snapshot)
        })
        .map_err(|_| "Snapshot tidak dapat dibaca sebagai UTF-8.".to_owned())?;
    if bytes_read as u64 > MAX_SNAPSHOT_BYTES {
        return Err("Ukuran snapshot melebihi 1 MiB.".into());
    }
    Ok(snapshot)
}

fn repo_label(path: &Path, explicit: Option<&str>) -> Result<String, String> {
    let sentry = SecuritySentry::default();
    let valid = |part: &str| {
        !part.is_empty()
            && part.len() <= 100
            && part != "."
            && part != ".."
            && part
                .bytes()
                .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.'))
            && !sentry.is_sensitive_text(part)
    };
    if let Some(label) = explicit {
        return label
            .split_once('/')
            .filter(|(owner, name)| valid(owner) && valid(name))
            .map(|_| label.to_owned())
            .ok_or_else(|| {
                "Label repo harus berbentuk owner/nama dengan komponen yang valid.".into()
            });
    }
    let name = path
        .file_name()
        .and_then(|part| part.to_str())
        .filter(|name| valid(name))
        .unwrap_or("repo");
    Ok(format!("local/{name}"))
}
