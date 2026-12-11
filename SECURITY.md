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
