
## Rust source quality and unsafe-code review

The Rust Code Quality workflow checks formatting, Clippy warnings (treated as errors), and Rust tests. It also publishes a lexical inventory of `unsafe` token candidates for manual review. The inventory is not a semantic proof: comments and strings can be false positives, and generated or macro-expanded code is not fully analyzed. Every actual unsafe block must be reviewed in context, with its safety invariants documented. A zero-result scan is not a security certification.

Rust quality checks use `--locked` when `src-tauri/Cargo.lock` is committed. Until then, the workflow reports that dependency resolution is not locked and cannot claim reproducible native builds.