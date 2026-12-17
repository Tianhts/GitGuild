use crate::schema::Priority;
use crate::synthesis::GapSynthesis;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
pub struct ActionStep {
    pub step_number: usize,
    pub title: String,
    pub description: String,
    pub target_path: String,
    pub path_status: String, // "create" | "existing" | "not_applicable"
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
pub struct MissionBlueprint {
    pub title: String,
    pub primary_objective: String,
    pub priority: Priority,
    pub steps: Vec<ActionStep>,
    pub generated_markdown: String,
}

#[derive(Default)]
pub struct MissionArchitect;

impl MissionArchitect {
    pub fn new() -> Self {
        Self::default()
    }
pub struct MissionArchitect;

impl MissionArchitect {
    pub fn new() -> Self {
        Self::default()
    }

    /// Merancang cetak biru tantangan konkret berdasarkan prioritas tertinggi
    pub fn design_mission(&self, repo_name: &str, synthesis: &GapSynthesis) -> MissionBlueprint {
        let (title, objective, steps) = match synthesis.primary_priority {
            Priority::Security => (
                "Hardening Keamanan & Redaksi Credential".to_string(),
                "Bersihkan seluruh token/secret terdeteksi dan pasang perlindungan .gitignore.".to_string(),
                vec![
                    ActionStep {
                        step_number: 1,
                        title: "Sanitasi Berkas Sensitif".into(),
                        description: "Pindahkan semua kunci API ke environment variable dan hapus dari commit history.".into(),
                        target_path: ".env".into(),
                        path_status: "create".into(),
                    },
                    ActionStep {
                        step_number: 2,
                        title: "Konfigurasi .gitignore".into(),
                        description: "Pastikan .env, target/, dan kredensial diabaikan oleh Git.".into(),
                        target_path: ".gitignore".into(),
                        path_status: "existing".into(),
                    },
                ],
            ),
            Priority::Tests => (
                "Pembuktian Kualitas & Test Harness".to_string(),
                "Bangun suite pengujian otomatis untuk memvalidasi fungsi inti repositori.".to_string(),
                vec![
                    ActionStep {
                        step_number: 1,
                        title: "Inisialisasi Direktori Pengujian".into(),
                        description: "Buat direktori tests/ dan tambahkan minimal 3 unit test untuk fungsi utama.".into(),
                        target_path: "tests/".into(),
                        path_status: "create".into(),
                    },
                    ActionStep {
                        step_number: 2,
                        title: "Verifikasi Pengujian Lokal".into(),
                        description: "Jalankan test harness dan pastikan exit code bernilai 0.".into(),
                        target_path: "tests/".into(),
                        path_status: "existing".into(),
                    },
                ],
            ),
            Priority::Complexity => (
                "Refactoring Modularitas & Dekomposisi Fungsi".to_string(),
                "Pecah fungsi dengan Cyclomatic Complexity tinggi (>15) menjadi modul yang lebih kecil.".to_string(),
                vec![
                    ActionStep {
                        step_number: 1,
                        title: "Ekstraksi Helper Function".into(),
                        description: "Identifikasi percabangan bersarang dan pisahkan menjadi sub-fungsi independen.".into(),
                        target_path: "src/".into(),
                        path_status: "existing".into(),
                    },
                ],
            ),
            Priority::Ci => (
                "Otomasi Pipeline CI/CD".to_string(),
                "Tambahkan GitHub Actions workflow untuk menguji kode otomatis di setiap push.".to_string(),
                vec![
                    ActionStep {
                        step_number: 1,
                        title: "Buat Workflow GitHub Actions".into(),
                        description: "Buat berkas workflow untuk menjalankan linting dan test otomatis.".into(),
                        target_path: ".github/workflows/ci.yml".into(),
                        path_status: "create".into(),
                    },
                ],
            ),
            _ => (
                "Modernisasi Stack & Penyelarasan Industri".to_string(),
                "Integrasikan modul standar industri yang dicari pasar remote global.".to_string(),
                vec![
                    ActionStep {
                        step_number: 1,
                        title: "Adopsi Modul Containerization/Cache".into(),
                        description: "Tambahkan Dockerfile atau konfigurasi Redis untuk membuktikan kapabilitas produksi.".into(),
                        target_path: "Dockerfile".into(),
                        path_status: "create".into(),
                    },
                ],
            ),
        };

        let mut md = format!("# 🎯 MISSION CHALLENGE: {}\n\n", title);
        md.push_str(&format!("> **Repositori Target:** `{}` | **Prioritas:** `{:?}`\n\n", repo_name, synthesis.primary_priority));
        md.push_str(&format!("## 📌 Tujuan Utama\n{}\n\n", objective));
        md.push_str("## 🛠️ Langkah Perbaikan Konkret\n\n");

        for step in &steps {
            md.push_str(&format!("### Langkah {}: {}\n", step.step_number, step.title));
            md.push_str(&format!("* **Target Berkas:** `{}` (Status: `{}`)\n", step.target_path, step.path_status));
            md.push_str(&format!("* **Instruksi:** {}\n\n", step.description));
        }

        md.push_str("---\n*Dokumen ini dibuat otomatis oleh GitGuild Mission Architect.*");

        MissionBlueprint {
            title,
            primary_objective: objective,
            priority: synthesis.primary_priority.clone(),
            steps,
            generated_markdown: md,
        }
    }
}