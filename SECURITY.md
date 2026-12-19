# Security Policy

## Supported versions

Project Astral is in early development. Security fixes are currently applied to the latest code on the `main` branch. No older release series is currently supported.

| Version | Supported |
| --- | --- |
| Latest development version | Yes |
| Older versions | No |

## Reporting a vulnerability

Please do not publish exploitable security vulnerabilities, private information, access tokens or personal data in public issues.

Use GitHub's **Report a vulnerability** feature in the repository's Security tab when private vulnerability reporting is available. Include:
- A clear description of the affected component and version or commit.
- Steps to reproduce, using a harmless proof of concept.
- The potential impact and any suggested mitigation.

The maintainers will review reports as soon as reasonably possible. Please allow time for investigation and a fix before publicly disclosing an issue.

## Security principles

- Never commit secrets, credentials, private keys or personal datasets.
- Treat imported documents and archives as untrusted input.
- Request the minimum desktop permissions required for each feature.
- Keep local services bound to localhost by default.


## Dependency audit and release checks

CI publishes the output of `npm audit --json` as a workflow artifact. The complete JSON report is uploaded for review, and CI additionally fails when any high or critical advisory remains. A successful CI run is not a guarantee that dependencies are vulnerability-free.

Before publishing a release:
1. Review the dependency audit report and update vulnerable direct or transitive packages.
2. Run `npm audit` locally with the project's resolved dependency tree.
3. Run the full test suite and all three native desktop build jobs.
4. Test installers and permissions on physical Linux, Windows and macOS systems.
5. Sign Windows/macOS installers and notarize macOS releases where applicable.


## Automated source and dependency review

The repository runs CodeQL security analysis for JavaScript/TypeScript and reviews dependency changes in pull requests. Dependabot checks npm, Cargo and GitHub Actions manifests weekly. Review all alerts and generated update pull requests before merging; automated scanners can miss vulnerabilities and may produce false positives.

A successful CodeQL or Dependency Review workflow is not a certification that the application is secure. Report exploitable issues privately using GitHub's vulnerability reporting feature rather than opening a public issue.


## Rust dependency security

Rust dependencies are checked with RustSec `cargo-audit` in CI and on a weekly schedule. The audit report is retained as an Actions artifact. A successful audit only covers advisories known to the RustSec database at the time of the run; it does not prove the code is free of vulnerabilities.

The native backend's `src-tauri/Cargo.lock` should be generated using the manual Rust lockfile bootstrap workflow, reviewed together with its audit report, and committed. Until a committed lockfile exists, CI may resolve a temporary dependency graph and must not be described as a reproducible locked build.


## Rust source quality and unsafe-code review

The Rust Code Quality workflow checks formatting, Clippy warnings (treated as errors), and Rust tests. It also publishes a lexical inventory of `unsafe` token candidates for manual review. The inventory is not a semantic proof: comments and strings can be false positives, and generated or macro-expanded code is not fully analyzed. Every actual unsafe block must be reviewed in context, with its safety invariants documented. A zero-result scan is not a security certification.

Rust quality checks use `--locked` when `src-tauri/Cargo.lock` is committed. Until then, the workflow reports that dependency resolution is not locked and cannot claim reproducible native builds.


## Native process control safeguards (Stage 95)

The native process command rejects PID 0 and the application's own PID, checks that the target still exists, and reports an error if the operating system refuses termination. This is not a privilege boundary: operating-system permissions remain authoritative, and process state can change between enumeration and termination. The UI must require explicit user confirmation before invoking process termination.


## Local performance telemetry history

System Monitor performance history is stored in local browser/webview storage on the device and is not sent to Project Astral servers. It contains timestamps and aggregate CPU, memory, swap, and process-count metrics, not process command lines or file contents. Users can export the history as CSV or clear it from System Monitor. Local storage is not encrypted by this feature; use the app's separate encrypted backup features where appropriate and protect access to the device.


## Live sampling behaviour

Live performance sampling is disabled by default and requires an explicit user action. When enabled, the interval is limited to 10, 30, or 60 seconds and collection pauses while the System Monitor is not the active page or the app is not visible. It records aggregate resource metrics only; it does not collect process command lines, file contents, or transmit telemetry.


## Process Explorer controls

Process search and sorting operate locally on the process metadata returned by the native monitor. The application does not expose command-line arguments, environment variables, open file handles, or other sensitive process details in this view. Process termination continues to require explicit confirmation and is constrained by operating-system permissions.

## Hardware diagnostic interpretation (Stage 99)

System Monitor health labels are advisory thresholds over a single local telemetry snapshot. They do not establish hardware failure or replace vendor diagnostics. Temperature thresholds are generic and may not match the safe operating limits of a specific CPU, GPU, SSD or laptop. Sensor availability and filesystem counters vary by operating system and permissions. Missing or invalid readings are represented as Unknown; the application must not infer or fabricate them. No diagnostic data is uploaded by this feature.

## Storage and battery diagnostics safety (Stage 100)

Battery and SMART collection is user-triggered and read-only. Astral invokes fixed operating-system utilities without shell interpolation. SMART discovery uses `smartctl --scan`, followed by `smartctl -H` for discovered devices; no self-tests, erase, format, repair or write commands are issued. SMART availability and output depend on installed smartmontools, controller passthrough and OS permissions. Do not interpret a SMART PASSED result as a guarantee that a drive cannot fail.

Battery values are read from platform-provided interfaces. Cycle count and design-capacity health are omitted when not exposed. The Windows standard battery class may report charge/status only. The feature does not upload device names, battery data or SMART output.

## Code scanning workflow configuration

The repository reports that GitHub CodeQL default setup is enabled. The duplicate advanced CodeQL Actions workflow has therefore been removed to avoid GitHub rejecting SARIF uploads from two competing configurations. Keep GitHub default CodeQL scanning enabled in repository security settings; do not enable a second advanced setup without first switching the repository configuration.

## Hardware health history privacy (Stage 101)

Up to 120 user-triggered battery and SMART snapshots are retained in the local browser storage area for this application. The records may include battery measurements, cycle counts, SMART status strings and device identifiers/paths returned by the operating system. They are not transmitted by this feature. Users can export the history to CSV or clear it from System Monitor; clearing requires confirmation. Local browser storage is not encrypted by this feature and may be accessible to other software or browser profiles with access to the same application data.

Alerts are advisory: a SMART FAILED result or a battery-health decrease is not a full forensic diagnosis. A single SMART PASSED result does not guarantee future drive reliability.

## SMART attribute interpretation (Stage 102)

Expanded SMART metrics are parsed from the read-only `smartctl -a` output. ATA attribute IDs and raw values are vendor-specific; the UI only labels recognised common attributes and leaves unsupported values unavailable. NVMe counters are displayed in the units reported by smartctl. Do not use a single attribute as a definitive prediction of drive failure or remaining service life. No SMART self-test, write, repair or destructive command is issued.


## Stage 103 — system diagnostics and repair guidance

System diagnostics are evaluated locally from telemetry already collected by the app. The report includes advisory thresholds and suggested manual actions only. It does not invoke repair utilities, modify files or settings, change network configuration, or terminate processes. Exported Markdown/JSON reports may contain device names, volume identifiers, hardware status and process counts; review the contents before sharing. Missing browser or hardware telemetry is labelled unavailable rather than inferred. SMART results are read-only and depend on `smartmontools`, device/controller support and operating-system permissions. A SMART `PASSED` status is not a guarantee against future failure; back up important data regularly.


## Stage 104 — network diagnostics

Network endpoint checks are manual and user initiated. Astral sends one HTTP `HEAD` request to the exact URL entered, without credentials, with caching disabled and redirects not followed. Only HTTP/HTTPS schemes are accepted; embedded URL credentials are rejected. The feature does not scan ports or enumerate hosts. Browser CORS, TLS, DNS, redirect and network-policy restrictions may make a result inconclusive; these are reported as unknown instead of being mislabelled as an offline host. Remote plain-HTTP endpoints are not encrypted; use HTTPS wherever possible. Check only endpoints you own or are authorised to test. Probe history is kept locally, capped at 60 entries, and may include endpoint URLs and response metadata; review the CSV before sharing it.


## Stage 105 — live network monitoring

Scheduled endpoint monitoring is disabled by default and requires an explicit user action. When enabled, it sends one HTTP `HEAD` request per configured interval (10, 30 or 60 seconds) to the endpoint entered by the user. The timer runs only while System Monitor is active and the application document is visible; it is stopped when the user leaves the monitor or the document becomes hidden. No endpoint discovery, port scanning, packet capture or background service is used. Results and the endpoint URL may be retained in local browser storage (up to 60 history entries) and included in a user-exported CSV; review exports before sharing. Inconclusive browser errors are kept separate from confirmed endpoint failures. Browser response timing is not a substitute for ICMP latency or a throughput test. Users must only check endpoints they own or are authorised to test.


## Stage 106 — network reliability analysis

Reliability assessments are computed locally from the bounded probe history. Consecutive confirmed failed observations are grouped as episodes; an `unknown` result breaks an episode because browser CORS, TLS, DNS or policy restrictions can make reachability inconclusive. Episode timestamps indicate observed failed samples and must not be interpreted as the exact beginning or end of a continuous outage. Twenty-four-hour comparisons are based on the latest retained sample timestamp and may be incomplete when sampling is sparse. Exported Markdown reports may contain endpoint status and observation timestamps; review before sharing. Recommendations are informational and do not change network settings or attempt repairs.


## Stage 107 — multi-endpoint monitoring

The endpoint registry is limited to eight manually entered HTTP(S) URLs. It rejects embedded URL credentials and non-HTTP(S) schemes; labels and URLs are validated before storage and rendered as escaped text. The app checks only explicitly enabled endpoints and sends one `HEAD` request to each, sequentially, without credentials or cache. Scheduled multi-endpoint checks are opt-in and stop when System Monitor is not active or the document is hidden. Each endpoint's bounded history is stored separately in local browser storage; URLs and timestamps may be present in exports or local app data. Browser CORS, TLS, DNS, redirect and service policies may produce inconclusive results; unknown is not treated as confirmed outage. No discovery, port scanning, packet capture or network-wide scanning is performed. Users must only check endpoints they own or are authorised to test.


## Stage 108 — network traffic intelligence and dependencies

Dependency links are configured manually by the user and validated to reject self-links, unknown IDs and cycles. The graph is advisory and does not trigger network requests, configuration changes or automatic remediation. Correlated incidents are computed from retained failed observations on different configured endpoints within a two-minute window by default. They represent temporal coincidence only, not proof of a shared root cause or exact outage duration. `unknown` results are not counted as confirmed failures. Reports may contain endpoint names, IDs, timestamps and measured latency; review exports before sharing. The analysis uses local retained endpoint histories and does not upload telemetry.


## Stage 109 — network incident alerting

Incident thresholds and up to 200 incident records are stored locally in the browser/webview. Endpoint checks occur only through the existing manual action or the user's opt-in visible-page monitor. Browser notifications are disabled by default; permission is requested only after an explicit user action. Notifications are emitted for newly opened or severity-escalated incidents, not every repeated failed check. Unknown results do not create or resolve incidents. A recovery is recorded only after a successful endpoint observation satisfying the relevant condition. The feature does not perform remediation or change endpoint settings. Exported reports may include endpoint labels, incident timestamps and status details; review them before sharing.

## Network Operations Center summary (Stage 110)

The NOC overview is computed locally from configured endpoint histories and locally stored incident records. Its health indicator is an advisory weighted snapshot, not an SLA or measured uptime guarantee. Unknown observations are excluded from the score denominator; slow endpoints receive partial weight. Incident and correlated-failure counts inherit the retention and browser/CORS limitations of the underlying monitoring features. The dashboard performs no remediation and transmits no telemetry.
## Infrastructure Observability privacy and limits (Stage 111)

Topology uses only user-configured endpoint dependency metadata. Performance baselines, observed availability and event timelines are derived locally from retained HTTP probe history and local incident records. The feature does not upload telemetry or discover hosts. Availability percentages represent observed checks in a UTC day, not continuous uptime. Unknown/CORS-blocked outcomes are excluded from success/failure denominators. Anomaly flags are advisory heuristics and do not establish root cause or predict failure.

## Predictive infrastructure intelligence (Stage 112)

Risk assessments are computed locally from the endpoint history and incident records already stored by the app. The feature makes no additional network requests and does not transmit telemetry. Unknown browser outcomes are excluded from confirmed failure rates. Scores combine a bounded failure-rate contribution, change in median successful latency, repeated incident occurrences and the latest observed status; the UI shows the contributing signals and confidence. The score is an explainable heuristic, not machine learning, a failure prediction guarantee, an SLA or a root-cause diagnosis. Insufficient samples suppress the numeric score. Recommendations are informational only and do not modify network settings, restart services or perform remediation. Exported Markdown may contain endpoint labels, observation summaries and incident patterns; review it before sharing.


## Automated root cause analysis (Stage 113)

Root-cause candidates are computed locally from already retained HTTP probe timestamps, manually configured endpoint dependencies and local incident records. The feature does not perform host discovery, port scans, packet capture, new network requests or telemetry uploads. A suspected upstream service is ranked only when its failed observations precede failures in configured dependent services within the correlation window. Simultaneous failures without that dependency sequence are labelled temporal correlation and do not produce a named root cause. Findings are heuristic, may be affected by missing/CORS-blocked observations, retention limits or inaccurate dependency configuration, and must be verified before operational changes. Exported reports can contain endpoint names and incident timing; review them before sharing. No automatic remediation is performed.


## Incident response planning (Stage 114)

Response plans are generated locally from retained root-cause findings, endpoint configuration and incident records. Plan history is stored in this browser's local storage (up to 50 plans) and is not encrypted by this feature. The app does not execute suggested commands, call remediation APIs, modify network configuration, restart processes or services, or perform rollback. Actions involving containment or recovery are clearly marked for explicit approval and must be reviewed by an authorised operator against the service owner's runbook, blast radius and rollback criteria. Exported plans may contain endpoint names, incident times and operational details; review them before sharing. Marking a checklist step complete records the operator's progress only; it does not perform or verify the underlying action.


## Operator-led recovery workflows (Stage 115)

Recovery workflows are local checklists and audit records only. The application does not execute shell commands, restart services, modify configuration, call remediation APIs or perform external verification. An approval entry is a user-interface record, not an authorization boundary; operators must still follow their organization's change-control process and operating-system permissions.

Containment and recovery steps are gated on configured upstream dependencies. A dependency is considered ready only when its latest retained endpoint observation is no older than ten minutes and reports reachable or slow. Failed, disabled, missing, stale or inconclusive dependencies block these steps until a fresh authorised check is recorded and the workflow gate is refreshed. This is a heuristic gate, not a guarantee of dependency health or a substitute for direct operational verification.

Workflow and action history is stored in local browser/webview storage, capped to reduce unbounded growth, and is not encrypted by this feature. Exported Markdown may contain service names, incident descriptions and operational notes; review it for sensitive information before sharing. Cancelling a workflow prevents further UI transitions in that record but cannot undo actions already performed outside Astral.


## Advanced incident intelligence (Stage 116)

The recurrence analysis is computed locally from retained root-cause findings, configured endpoint dependencies and locally stored incident records. It does not perform new network requests, host discovery, scans, telemetry uploads, remediation or configuration changes.

A repeated dependency/impact signature is only a candidate pattern. It does not prove that the named upstream service caused every event. When no directional root-cause candidate exists, the report groups by affected-service signature and explicitly avoids naming a common cause. Incident recurrence counts distinct incident records; repeated checks recorded within one incident are not counted as separate incidents. Trend labels compare counts in the two halves of the selected window and can be unstable with small samples. Risk bands are heuristic categories, not calibrated probabilities, ML predictions, an SLA or a guarantee of future behaviour. Missing, sparse, CORS-blocked or expired observations and disabled endpoints limit coverage.

Exported Markdown may include endpoint labels, timestamps, incident counts and operational recommendations. Review it for sensitive details before sharing. No automatic action is triggered by a risk category or recurrence finding.


## Incident prevention and change intelligence (Stage 117)

Operational change records and preventive action records are entered by the operator and retained locally in browser/webview storage, capped at 100 records of each type. Records may include service names, change descriptions, incident identifiers and due dates. This feature does not upload records, call external change-management systems, deploy software, roll back releases, modify service configuration or execute remediation.

The correlation engine compares only manually recorded changes marked Applied with incident opening timestamps. A match requires the change to precede the incident within the configured analysis window and to reference the same endpoint or one of its directly configured dependencies. This is a temporal association, not proof of causation. The timestamp of an incident is the time it was detected by configured checks, not necessarily when the underlying fault began. Unrecorded changes, indirect dependencies, shared infrastructure, sparse observations and incomplete incident retention reduce coverage.

Preventive action status, including Completed, is an operator-entered tracking value. Astral does not independently verify that a control was implemented or that recurrence risk was reduced. Exported Markdown may expose operational details; review it before sharing. Protect access to the device because local browser/webview storage is not encrypted by this feature.


## Predictive maintenance telemetry (Stage 118)

Battery and SMART measurements are read locally by the desktop app and retained in browser/webview local storage, capped at 120 snapshots. The history may contain device identifiers, power-on hours, endurance counters, temperature, battery health and capacity values. This feature does not upload telemetry. Local storage is not encrypted by this feature; protect access to the device and review exported CSV/Markdown files before sharing.

Maintenance analysis uses manually initiated read-only snapshots. It requires at least three samples over seven days for a trend and may show simple linear extrapolations to general screening thresholds. These are not calibrated failure probabilities or guarantees. SMART fields can be vendor-specific, unavailable or interpreted differently by firmware and controllers. A missing metric is not a healthy result. General thresholds must not override manufacturer-specific limits or service advice.

No disk self-tests, write tests, stress tests, repair, replacement, process termination, configuration changes or automatic maintenance are performed by this feature. A SMART FAILED result is surfaced as a device-reported status; verify it using the manufacturer's tools and maintain independent backups.


## Local hardware maintenance records

Hardware service entries, replacement-part notes, optional costs and maintenance schedules are stored in local browser or desktop-webview storage. They are not synchronized or uploaded by this feature. Treat free-text notes as private data on a shared device, avoid entering serial numbers or personal identifiers unless necessary, and export only to a trusted location. Clearing site data or resetting the desktop webview can erase the records. The feature does not run repair commands, write to hardware, or verify completed service.


## Resource optimization diagnostics

Resource optimisation uses locally collected desktop telemetry and retained performance samples. Reports can identify process names and resource usage; review exported reports before sharing them. The advisor does not terminate processes, change operating-system power settings, execute shell commands, upload telemetry or modify hardware. Browser mode does not have access to native process or system-wide CPU metrics.


## Adaptive workload scheduling (Stage 121)

The workload scheduler accepts only in-process tasks explicitly submitted by Project Astral. Its queue, task metadata and executable callbacks are held in memory for the current app session; no callbacks or queue contents are restored and executed after restart. Task labels and errors are bounded before display/export. Priority controls dispatch order only, and cancellation applies only to tasks that have not started. Running tasks are not forcefully interrupted when the queue is paused or the profile changes. The scheduler does not suspend/terminate external processes, invoke shell commands, change operating-system power plans, or upload telemetry. Exported queue reports may contain task labels and error messages; review them before sharing.


## Background task automation (Stage 122)

Automation plans are stored in local storage and contain only schedule metadata for the built-in System Monitor diagnostics task. No arbitrary command strings, shell execution, external process control, or persistent executable callbacks are accepted. Due work is dispatched only after explicit user action while the application is open. Review exported Markdown reports before sharing because they may include schedule names and recent error messages. Storage failures disable persistence rather than falling back to remote storage.


## Intelligent task orchestration (Stage 123)

The orchestrator accepts only registered built-in task types and plain JSON argument objects bounded to 8 KB. It validates task identifiers, dependency references, retry limits and queue size. Dependency graphs must be acyclic. Tasks wait for all prerequisites to complete; a permanently failed prerequisite blocks its dependents. Retry attempts are bounded (maximum four) and use capped exponential delays.

Only queued descriptors for allowlisted task types are persisted locally. Functions, callbacks, arbitrary code and running task state are never serialized. On restart, queued descriptors are rehydrated only when a matching built-in handler is registered. Tasks with prerequisites that were running at shutdown are not restored. Local storage failures do not trigger remote persistence. No shell commands, arbitrary scripts, external process control, or telemetry upload are introduced.

## Workflow pipelines (Stage 124)

Workflow templates are validated local metadata, limited to 50 templates and 20 steps per template. Run history is bounded to 100 entries. Each step must use a registered built-in operation and a supported transition condition (always, on-success, or on-failure). No executable code or callback is stored in templates. Pause and cancellation are cooperative and take effect between steps; a currently executing operation is not forcibly terminated. The UI registers only System Monitor diagnostics and local Markdown report export. No arbitrary scripts, shell commands, remote execution, telemetry upload, or background daemon are added.

## Visual workflow designer (Stage 125)

The designer stores a bounded local draft containing at most 20 nodes and 19 connections. Node identifiers, labels, operation types, conditions, coordinates and connection endpoints are validated. The current execution model permits a single connected path (at most one incoming and one outgoing edge per node); graph cycles and disconnected graphs cannot be saved as runnable templates. JSON imports are versioned and limited to 32 KB. Only registered built-in operations are accepted. Draft persistence stores metadata only, never executable code. No user scripts, shell commands, remote execution, or arbitrary plug-ins are introduced.


## Advanced workflow engine (Stage 126)

Advanced workflows are validated directed acyclic graphs limited to 30 nodes and 90 edges. Nodes accept only the registered `system-diagnostics` and `export-report` operations; repeated execution is bounded to ten invocations per node. Branches use explicit edge rules (`always`, success/failure, true/false); no expressions, dynamic code, shell commands, or arbitrary plugins are evaluated. Independent nodes may execute concurrently, while joins wait for all predecessor nodes to reach a terminal state. Data passed between steps is JSON-serialized and bounded to 16 KB per result. Local checkpoints are capped at 64 KB and are bound to a fingerprint of the exact graph; they contain statuses and JSON outputs only, never callbacks or executable code. A checkpoint must be reviewed as local application data and is not encrypted by this feature. The Stage 125 visual editor remains a sequential-path editor until a later UI integration stage.


## Visual DAG editor (Stage 127)

The advanced editor stores at most 64 KB of local graph metadata. Execution uses the Stage 126 validator and built-in handler allowlist; no user-provided code is evaluated. Breakpoints are editor markers for manual inspection, not executable hooks. Single-step mode advances one node using the engine's bounded execution budget. Run outputs and errors are rendered as escaped text. The editor keeps local drafts and checkpoints in browser storage; this feature does not introduce cloud synchronization or remote workflow execution.


## Workflow debugger and history

Workflow debug history is stored locally and is bounded to 50 runs and 256 KB. Event outputs and errors may contain operational information; review exported logs before sharing them. Local browser/webview storage is not encrypted by this feature. Timeline navigation does not reverse actions. Restarting from a selected node can repeat that node and downstream operations; operators must assess possible side effects before doing so. Breakpoints pause before a node and require explicit continuation. The debugger does not enable arbitrary scripts, shell commands or remote execution.


## Debugger UI (Stage 129)

The debugger UI renders event payloads through HTML escaping and limits visible traces to the latest 500 events. History is locally stored with the existing 50-run / 256 KB cap. Exported logs may expose operational details; inspect them before sharing. Continue breakpoint resumes the local checkpoint and does not undo prior operations. Selecting prior events is inspection-only. Run comparisons display metadata and changed node identifiers, not arbitrary code. The workflow engine continues to execute only registered built-in operations.


## DAG workflow templates (Stage 130)

The template library stores only validated DAG metadata in local browser/webview storage, with a maximum of 50 user templates and a 512 KB serialized storage budget. JSON imports are capped at 64 KB and require the supported format/schema version; graphs are revalidated against the engine's built-in task and edge allowlists. Imported graph IDs are replaced with local IDs. Built-in templates are read-only. Template export may disclose workflow names and structure; review bundles before sharing. No arbitrary code, shell commands, executable callbacks, remote execution, or persistent OS scheduler is introduced. The existing diagnostics automation remains explicit, in-app, and user-dispatched.


## Stage 131 — workflow scheduler and storage limits

Workflow schedules are local metadata only. They are evaluated only while the application is open and when the user invokes the scheduler; no persistent OS daemon, wake timer or background execution after app exit is installed. One dispatch processes at most three due schedules, each schedule permits at most three retries, and the local history is capped at 100 entries / 256 KB. Schedules reference validated local templates and can execute only registered built-in workflow handlers. Imported data remains untrusted and is revalidated before execution. The scheduler does not accept shell commands, arbitrary code or external executable paths.

Project Astral has three edition budgets: Lite 5 GiB (0.5 GiB reserved; 4.5 GiB managed-data allowance), Standard 15 GiB (1 GiB reserved; 14 GiB managed-data allowance), and Full 30 GiB (2 GiB reserved; 28 GiB managed-data allowance). `src/product-editions.ts` defines the canonical profiles; `src/storage-budget.ts` validates allocation requests against the selected build edition. Standard is the default for ordinary development and production builds. The helper only governs allocations routed through it and cannot independently account for every OS-level cache, installer, browser profile or third-party data directory. Release pipelines and platform packaging must measure actual installed footprint on Windows, Linux and macOS; do not claim an edition is certified to fit until those measurements are part of CI/release validation. Optional datasets, models and caches must be size-visible, removable and budget-accounted.
