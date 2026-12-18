#!/usr/bin/env python3
"""Create a conservative inventory of Rust unsafe-code candidates for manual review."""
import argparse
import json
import re
from pathlib import Path

PATTERN = re.compile(r"\bunsafe\b|#!\s*\[\s*(?:forbid|deny)\s*\(\s*unsafe_code\s*\)\s*\]")

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", default="src-tauri/src")
    parser.add_argument("--markdown", default="rust-unsafe-report.md")
    parser.add_argument("--json", default="rust-unsafe-report.json")
    args = parser.parse_args()
    root = Path(args.root)
    findings = []
    if root.exists():
        for path in sorted(root.rglob("*.rs")):
            try:
                source_lines = path.read_text(encoding="utf-8").splitlines()
            except (OSError, UnicodeError) as error:
                findings.append({"file": str(path), "line": 0, "kind": "read-error", "text": str(error)})
                continue
            for number, line in enumerate(source_lines, 1):
                if PATTERN.search(line):
                    findings.append({"file": str(path), "line": number, "kind": "unsafe-token-candidate", "text": line.strip()[:240]})
    payload = {"root": str(root), "candidate_count": len(findings), "findings": findings, "limitations": "Lexical scan only; comments and strings may be false positives; generated code and macro expansion are not analyzed."}
    Path(args.json).write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    report = ["# Rust unsafe-code candidate inventory", "", f"- Candidate lines: **{len(findings)}**", "- Lexical inventory only, not a proof of safety or a complete audit.", "- Comments and strings can be false positives; generated code and macro expansion are not analyzed.", "- Review every actual unsafe block in context and document its safety invariants.", ""]
    if findings:
        report += ["| File | Line | Candidate |", "| --- | ---: | --- |"]
        for item in findings:
            safe = item["text"].replace("|", "\\|")
            report.append("| " + item["file"] + " | " + str(item["line"]) + " | " + safe + " |")
    else:
        report.append("No unsafe token candidates were found in the scanned Rust source tree.")
    Path(args.markdown).write_text("\n".join(report) + "\n", encoding="utf-8")
    print("Unsafe-code candidate lines: " + str(len(findings)))

if __name__ == "__main__":
    main()
