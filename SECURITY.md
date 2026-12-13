# Security Policy

## Supported Versions

Sharkord is pre-1.0. Security fixes are only made for the **latest release**. If
you run an older version, update before reporting.

## Reporting a Vulnerability

**Do not open a public issue, pull request or discussion for a security
problem.**

Report it privately through GitHub:

1. Go to the [Security tab](https://github.com/Sharkord/sharkord/security) of
   this repository.
2. Click **Report a vulnerability**.

Or by email to [support@sharkord.com](mailto:support@sharkord.com).

Please include:

- The affected version or commit.
- The preconditions: which permissions the attacker needs and which server
  settings must be enabled.
- Steps to reproduce, ideally a minimal proof of concept against a local
  instance.
- The impact: what an attacker gains that they should not have.

Reports from automated scanners or AI tools are welcome, but only once you have
confirmed the issue yourself.

## What to Expect

- An initial response within **7 days**.
- Once confirmed, the fix is developed privately in a GitHub security advisory
  and released as soon as it is ready.
- After the release, the advisory is published, with a CVE where applicable, and
  you are credited unless you ask not to be.

Please give us a reasonable amount of time to release a fix before disclosing
anything publicly.

## Out of Scope

The following are deliberate design decisions, not vulnerabilities:

- **Public file access.** Files are served from `/public` without authentication
  unless the admin enables signed URLs in the server settings. This allows
  sharing files with people outside the server.
- **Plugins.** Plugins run inside the server process with full access by design.
  There is no sandbox, and installing a plugin means trusting it completely.
