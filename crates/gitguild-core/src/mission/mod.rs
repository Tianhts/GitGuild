use crate::schema::Priority;
use crate::synthesis::GapSynthesis;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

pub const MISSION_FILENAME: &str = "MISSION_CHALLENGE.md";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum PathStatus {
    Existing,
    Create,
    NotApplicable,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
pub struct ActionStep {
    pub step_number: usize,
    pub title: String,
    #[serde(rename = "instructions", alias = "description")]
    pub description: String,
    #[serde(rename = "path", alias = "target_path")]
    pub target_path: Option<String>,
    pub path_status: PathStatus,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
pub struct MissionBlueprint {
    pub filename: String,
    pub title: String,
    pub primary_objective: String,
    pub priority: Priority,
    pub steps: Vec<ActionStep>,
    pub acceptance_criteria: Vec<String>,
    #[serde(rename = "markdown", alias = "generated_markdown")]
    pub generated_markdown: String,
}

#[derive(Default)]
pub struct MissionArchitect;

impl MissionArchitect {
    pub fn new() -> Self {
        Self
    }

    pub fn design_mission(
        &self,
        repo_name: &str,
        synthesis: &GapSynthesis,
        scanned_files: &[(String, String)],
    ) -> MissionBlueprint {
        let (title, actions, criterion) = match synthesis.primary_priority {
            Priority::Security => (
                "Tinjau temuan credential",
                [
                    (
                        "Verifikasi dan tangani temuan",
                        "Periksa lokasi dari laporan Sentry secara lokal. Cabut atau rotasi credential yang terkonfirmasi terpapar dan pindahkan nilai baru ke penyimpanan konfigurasi yang sesuai.",
                        None,
                    ),
                    (
                        "Cegah paparan ulang",
                        "Tinjau aturan ignore untuk file konfigurasi lokal. Jalankan kembali audit dengan cakupan yang sama dan catat tindak lanjut temuan yang tersisa.",
                        Some(".gitignore"),
                    ),
                ],
                "Status tiap temuan tercatat dan credential yang terkonfirmasi terpapar sudah dicabut atau dirotasi di penyedia.",
            ),
            Priority::Tests => (
                "Uji satu perilaku inti",
                [
                    (
                        "Pilih perilaku dan kasus uji",
                        "Pilih satu fungsi inti. Tulis kasus untuk input normal dan satu kondisi batas dengan runner pengujian proyek.",
                        None,
                    ),
                    (
                        "Verifikasi suite secara lokal",
                        "Jalankan suite di lingkungan pengembangan tepercaya dan catat perintah yang dapat diulang.",
                        Some("README.md"),
                    ),
                ],
                "Kasus normal dan batas lulus dalam satu perintah pengujian yang terdokumentasi.",
            ),
            Priority::Complexity => (
                "Sederhanakan satu fungsi kompleks",
                [
                    (
                        "Pastikan cakupan regresi",
                        "Tinjau satu fungsi dengan banyak percabangan dan uji perilaku yang perlu dipertahankan.",
                        None,
                    ),
                    (
                        "Pisahkan tanggung jawab",
                        "Ekstrak satu bagian dengan tanggung jawab jelas, jalankan tes regresi, lalu bandingkan estimasi kompleksitas sebelum dan sesudah perubahan.",
                        None,
                    ),
                ],
                "Tes regresi lulus dan hasil pengukuran fungsi yang sama tercatat sebelum dan sesudah perubahan.",
            ),
            Priority::Ci => (
                "Otomatiskan suite pengujian",
                [
                    (
                        "Tetapkan perintah verifikasi",
                        "Pastikan suite pengujian lulus secara lokal dan tentukan toolchain yang diperlukan runner.",
                        Some("README.md"),
                    ),
                    (
                        "Jalankan verifikasi di CI",
                        "Konfigurasikan runner CI untuk memasang toolchain dan menjalankan perintah yang telah diverifikasi. Periksa log hasil run.",
                        None,
                    ),
                ],
                "Satu run CI berhasil menjalankan suite pengujian proyek.",
            ),
            Priority::Stack => (
                "Evaluasi satu sinyal dari snapshot",
                [
                    (
                        "Pilih sinyal yang relevan",
                        "Gunakan daftar Market Radar dan cocokkan satu teknologi yang teramati dalam snapshot dengan kebutuhan proyek.",
                        None,
                    ),
                    (
                        "Catat keputusan evaluasi",
                        "Dokumentasikan manfaat, biaya perubahan, dan cara menguji manfaatnya sebelum memutuskan adopsi.",
                        Some("README.md"),
                    ),
                ],
                "Keputusan adopsi atau penundaan menjelaskan kebutuhan proyek dan bukti yang dipakai.",
            ),
            Priority::Maintenance => (
                "Jaga audit dan pengujian tetap berulang",
                [
                    (
                        "Periksa petunjuk pengujian",
                        "Verifikasi perintah pengujian yang terdokumentasi dari checkout pengembangan yang tepercaya.",
                        Some("README.md"),
                    ),
                    (
                        "Jadwalkan audit ulang",
                        "Catat cakupan pemeriksaan saat ini dan ulangi audit setelah perubahan penting pada dependensi atau konfigurasi.",
                        None,
                    ),
                ],
                "Perintah tes dapat diulang dan cakupan audit pembanding tersedia.",
            ),
        };

        let steps = actions
            .into_iter()
            .enumerate()
            .map(|(index, (title, instructions, candidate))| {
                let target_path = candidate
                    .filter(|candidate| scanned_files.iter().any(|(path, _)| path == *candidate))
                    .map(str::to_owned);
                let path_status = if target_path.is_some() {
                    PathStatus::Existing
                } else {
                    PathStatus::NotApplicable
                };
                ActionStep {
                    step_number: index + 1,
                    title: title.to_owned(),
                    description: instructions.to_owned(),
                    target_path,
                    path_status,
                }
            })
            .collect::<Vec<_>>();
        let objective = &synthesis.summary_narrative;
        let mut markdown = format!(
            "# MISSION CHALLENGE\n\n## {title}\n\nRepositori {repo_name}\n\n{objective}\n\n## Langkah perbaikan\n\n"
        );
        for step in &steps {
            markdown.push_str(&format!(
                "### {}. {}\n\n{}\n\n",
                step.step_number, step.title, step.description
            ));
            if let Some(path) = &step.target_path {
                markdown.push_str(&format!("Berkas yang ditemukan {path}\n\n"));
            }
        }
        markdown.push_str(&format!("## Kriteria selesai\n\n- {criterion}\n"));

        MissionBlueprint {
            filename: MISSION_FILENAME.to_owned(),
            title: title.to_owned(),
            primary_objective: objective.clone(),
            priority: synthesis.primary_priority.clone(),
            steps,
            acceptance_criteria: vec![criterion.to_owned()],
            generated_markdown: markdown,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn security_blueprint_marks_only_observed_files_existing() {
        let synthesis = GapSynthesis {
            primary_priority: Priority::Security,
            rule_based_strengths: vec![],
            rule_based_gaps: vec![],
            summary_narrative: "Tinjau temuan Sentry.".to_owned(),
            generation_mode: "template".to_owned(),
        };
        let architect = MissionArchitect::new();
        let absent = architect.design_mission("local/fixture", &synthesis, &[]);
        assert!(absent.steps.iter().all(|step| {
            step.path_status == PathStatus::NotApplicable && step.target_path.is_none()
        }));

        let files = [(".gitignore".to_owned(), ".env".to_owned())];
        let present = architect.design_mission("local/fixture", &synthesis, &files);
        let payload = serde_json::to_value(&present).unwrap();
        assert_eq!(payload["filename"], MISSION_FILENAME);
        assert_eq!(payload["priority"], "security");
        assert_eq!(payload["steps"][1]["path_status"], "existing");
        assert_eq!(payload["steps"][1]["path"], ".gitignore");
        assert_eq!(payload["markdown"], present.generated_markdown);
    }
}
