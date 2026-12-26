use std::fs::{self, File, Metadata};
use std::io::{self, Read};
use std::path::Path;
use walkdir::WalkDir;

const MAX_ENTRIES: usize = 5_000;
const MAX_FILE_BYTES: u64 = 500 * 1024;
const MAX_TOTAL_BYTES: u64 = 25 * 1024 * 1024;

#[derive(Default)]
pub struct Inventory {
    pub files: Vec<(String, String)>,
    pub skipped_files: usize,
    pub has_tests: bool,
    pub has_ci: bool,
    pub has_gitignore: bool,
    pub has_license: bool,
}

impl Inventory {
    pub fn inspect(root: &Path) -> Self {
        let mut inventory = Self::default();
        let mut remaining_bytes = MAX_TOTAL_BYTES;
        let entries = WalkDir::new(root)
            .follow_links(false)
            .sort_by_file_name()
            .into_iter()
            .filter_entry(|entry| {
                entry.depth() == 0
                    || (!entry.metadata().is_ok_and(|meta| is_reparse_point(&meta))
                        && !matches!(
                            entry.file_name().to_str(),
                            Some(
                                ".git"
                                    | ".qa"
                                    | "node_modules"
                                    | "target"
                                    | "dist"
                                    | "build"
                                    | "vendor"
                                    | "venv"
                                    | ".venv"
                            )
                        ))
            });

        for (index, entry) in entries.enumerate() {
            if index >= MAX_ENTRIES || remaining_bytes == 0 {
                inventory.skipped_files += 1;
                break;
            }
            let Ok(entry) = entry else {
                inventory.skipped_files += 1;
                continue;
            };
            if !entry.file_type().is_file() {
                continue;
            }
            let Some(path) = relative_name(root, entry.path()) else {
                inventory.skipped_files += 1;
                continue;
            };
            inventory.record_evidence(&path);
            if path.ends_with(".min.js") || path.ends_with(".min.css") {
                inventory.skipped_files += 1;
                continue;
            }
            match read_text(entry.path(), remaining_bytes.min(MAX_FILE_BYTES)) {
                Ok((content, bytes_read)) => {
                    remaining_bytes = remaining_bytes.saturating_sub(bytes_read);
                    if let Some(content) = content {
                        inventory.files.push((path, content));
                    } else {
                        inventory.skipped_files += 1;
                    }
                }
                Err(_) => inventory.skipped_files += 1,
            }
        }
        inventory
    }

    fn record_evidence(&mut self, path: &str) {
        self.has_gitignore |= path == ".gitignore";
        self.has_license |= matches!(path, "LICENSE" | "LICENSE.md" | "LICENSE.txt" | "COPYING");
        self.has_ci |= path == ".gitlab-ci.yml"
            || path.starts_with(".github/workflows/")
                && (path.ends_with(".yml") || path.ends_with(".yaml"));
        let mut components = path.rsplit('/');
        let filename = components.next().unwrap_or_default();
        let is_source = filename.rsplit_once('.').is_some_and(|(_, extension)| {
            matches!(
                extension,
                "rs" | "py" | "js" | "jsx" | "mjs" | "cjs" | "ts" | "tsx" | "mts" | "cts" | "go"
            )
        });
        self.has_tests |= is_source
            && (components.any(|part| matches!(part, "tests" | "test" | "spec" | "specs"))
                || filename.contains(".test.")
                || filename.contains(".spec.")
                || filename.ends_with("_test.go")
                || filename.starts_with("test_") && filename.ends_with(".py"));
    }
}

fn relative_name(root: &Path, path: &Path) -> Option<String> {
    let relative = path.strip_prefix(root).ok()?;
    let parts = relative
        .iter()
        .map(|part| part.to_str())
        .collect::<Option<Vec<_>>>()?;
    Some(parts.join("/"))
}

fn read_text(path: &Path, limit: u64) -> io::Result<(Option<String>, u64)> {
    let metadata = fs::symlink_metadata(path)?;
    if !metadata.is_file() || is_reparse_point(&metadata) || metadata.len() > limit {
        return Ok((None, 0));
    }

    let mut bytes = Vec::new();
    let bytes_read = File::open(path)?.take(limit + 1).read_to_end(&mut bytes)? as u64;
    if bytes_read > limit || bytes.contains(&0) {
        return Ok((None, bytes_read));
    }
    Ok((String::from_utf8(bytes).ok(), bytes_read))
}

#[cfg(windows)]
fn is_reparse_point(metadata: &Metadata) -> bool {
    use std::os::windows::fs::MetadataExt;

    const REPARSE_POINT: u32 = 0x400;
    metadata.file_attributes() & REPARSE_POINT != 0
}

#[cfg(not(windows))]
fn is_reparse_point(metadata: &Metadata) -> bool {
    metadata.file_type().is_symlink()
}

#[cfg(test)]
mod tests {
    use super::Inventory;

    #[test]
    fn conventional_test_paths_need_a_source_file() {
        let mut inventory = Inventory::default();
        for path in [
            "tests/README.md",
            "tests/fixtures/input.json",
            "docs/example.spec.txt",
        ] {
            inventory.record_evidence(path);
        }
        assert!(!inventory.has_tests);

        inventory.record_evidence("tests/import.rs");
        assert!(inventory.has_tests);

        let mut inventory = Inventory::default();
        inventory.record_evidence("src/replay.test.js");
        assert!(inventory.has_tests);
    }
}
