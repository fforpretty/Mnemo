//! Protected content helpers for chapter body editing (ADR-031; Phase 7-G).
//!
//! Produces the before/after + user-visible diff + content hash precondition.
//! Pure functions; no DB, no Services.

use serde::Serialize;

use super::proposal::sha256_hex;

/// Cap line-diff work so a pathological chapter cannot stall the runtime.
const MAX_DIFF_LINES: usize = 2_000;
/// Cap emitted diff rows sent to the UI.
const MAX_DIFF_ROWS: usize = 400;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct DiffRow {
    /// `equal` | `add` | `remove`
    pub kind: &'static str,
    pub text: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize)]
pub struct DiffStats {
    pub added: usize,
    pub removed: usize,
    pub unchanged: usize,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ContentDiff {
    pub rows: Vec<DiffRow>,
    pub stats: DiffStats,
    /// True when the diff was summarized (too large to render line-by-line).
    pub truncated: bool,
}

/// `sha256` of chapter body content (ADR-031 precondition).
pub fn content_hash(content: &str) -> String {
    sha256_hex(content)
}

/// Compute a line-based diff. Falls back to a coarse summary above [`MAX_DIFF_LINES`].
pub fn diff_content(before: &str, after: &str) -> ContentDiff {
    let before_lines: Vec<&str> = if before.is_empty() {
        Vec::new()
    } else {
        before.split('\n').collect()
    };
    let after_lines: Vec<&str> = if after.is_empty() {
        Vec::new()
    } else {
        after.split('\n').collect()
    };

    if before_lines.len() > MAX_DIFF_LINES || after_lines.len() > MAX_DIFF_LINES {
        return ContentDiff {
            rows: Vec::new(),
            stats: DiffStats {
                added: after_lines.len(),
                removed: before_lines.len(),
                unchanged: 0,
            },
            truncated: true,
        };
    }

    let lcs = lcs_table(&before_lines, &after_lines);
    let mut rows: Vec<DiffRow> = Vec::new();
    let mut stats = DiffStats::default();

    let mut i = 0usize;
    let mut j = 0usize;
    while i < before_lines.len() && j < after_lines.len() {
        if before_lines[i] == after_lines[j] {
            stats.unchanged += 1;
            rows.push(DiffRow {
                kind: "equal",
                text: before_lines[i].to_string(),
            });
            i += 1;
            j += 1;
        } else if lcs[i + 1][j] >= lcs[i][j + 1] {
            stats.removed += 1;
            rows.push(DiffRow {
                kind: "remove",
                text: before_lines[i].to_string(),
            });
            i += 1;
        } else {
            stats.added += 1;
            rows.push(DiffRow {
                kind: "add",
                text: after_lines[j].to_string(),
            });
            j += 1;
        }
    }
    while i < before_lines.len() {
        stats.removed += 1;
        rows.push(DiffRow {
            kind: "remove",
            text: before_lines[i].to_string(),
        });
        i += 1;
    }
    while j < after_lines.len() {
        stats.added += 1;
        rows.push(DiffRow {
            kind: "add",
            text: after_lines[j].to_string(),
        });
        j += 1;
    }

    let truncated = rows.len() > MAX_DIFF_ROWS;
    if truncated {
        rows.truncate(MAX_DIFF_ROWS);
    }

    ContentDiff {
        rows,
        stats,
        truncated,
    }
}

/// LCS length table, dimensions `(before+1) x (after+1)`.
fn lcs_table(before: &[&str], after: &[&str]) -> Vec<Vec<usize>> {
    let n = before.len();
    let m = after.len();
    let mut table = vec![vec![0usize; m + 1]; n + 1];
    for i in (0..n).rev() {
        for j in (0..m).rev() {
            table[i][j] = if before[i] == after[j] {
                table[i + 1][j + 1] + 1
            } else {
                table[i + 1][j].max(table[i][j + 1])
            };
        }
    }
    table
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn identical_content_has_no_changes() {
        let diff = diff_content("a\nb\nc", "a\nb\nc");
        assert_eq!(diff.stats.added, 0);
        assert_eq!(diff.stats.removed, 0);
        assert_eq!(diff.stats.unchanged, 3);
    }

    #[test]
    fn detects_single_line_change() {
        let diff = diff_content("a\nb\nc", "a\nB\nc");
        assert_eq!(diff.stats.added, 1);
        assert_eq!(diff.stats.removed, 1);
        assert_eq!(diff.stats.unchanged, 2);
        assert!(diff.rows.iter().any(|r| r.kind == "remove" && r.text == "b"));
        assert!(diff.rows.iter().any(|r| r.kind == "add" && r.text == "B"));
    }

    #[test]
    fn hash_is_stable_and_distinct() {
        assert_eq!(content_hash("hello"), content_hash("hello"));
        assert_ne!(content_hash("hello"), content_hash("hello!"));
    }
}
