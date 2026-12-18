
## Rust code quality and unsafe-code review (Stage 94)

The native backend now has a dedicated **Rust Code Quality** workflow on relevant pull requests, pushes to `main`, and manual runs. It checks `cargo fmt`, runs Clippy across all targets with warnings treated as errors, and runs the Rust test suite. When `src-tauri/Cargo.lock` is present, both Clippy and tests use `--locked`; otherwise the workflow explicitly reports that dependency resolution is not yet reproducible.

The workflow also uploads a lexical inventory of `unsafe` token candidates from `src-tauri/src`. This report is a review aid, not a semantic unsafe-code audit: comments and string literals can be false positives, while generated code and macro expansion are outside its scope. Review any actual unsafe block in context and document its safety invariants. A report with zero candidates is not proof that the whole application is safe.

The Tauri startup function now returns its startup error to the executable entry point, which prints a concise diagnostic and exits with a failure status instead of panicking through `expect`.

The Rust quality workflow does not replace RustSec dependency auditing, CodeQL, platform-specific builds, manual review, or testing installed desktop packages.