# ACC release checklist

Use this checklist for each release after v1.0.6. Keep a record with the
release candidate. A green CI run covers the automated checks only.

## Before tagging

- [ ] Record the version, full commit, reviewer and date. Check the
  [versioning and proposal rules](../../GOVERNANCE.md), [changelog](../../CHANGELOG.md)
  and release notes. Confirm the candidate matches the reviewed changes.
- [ ] Start with a clean checkout of that commit. Follow the
  [source instructions](../../CONTRIBUTING.md#build-and-test-from-source)
  and record the required `check` run. Preserve failures until resolved.
- [ ] Inspect the lockfile and dependency changes. Run `npm ls --all` and
  `npm audit --audit-level=low`. For a reported package, use
  `npm explain <package>` to identify its paths. Review the installed
  license files and terms for compatibility with the planned distribution.
  Remove or replace incompatible dependencies.
- [ ] Review available static analysis reports for this revision and any
  unresolved findings from earlier revisions. Record the tool, inspected
  revision and coverage. If no report exists, record that gap explicitly.
  CI currently has no mandatory static analysis job.
- [ ] Apply the [release security rules](../../SECURITY.md#release-security-review).
  Stop for confirmed high or critical dependency vulnerabilities or static
  analysis findings. Fix them and rerun the affected checks. Investigate
  unresolved high or critical reports before deciding whether the release
  is clear. Record supporting evidence for every false positive or
  not-affected conclusion. These decisions cannot waive a failed CI audit.
- [ ] Run `npm pack --json` and retain the file list and integrity digest.
  Check the CLI, validator, schema, example and quickstarts. In an empty
  consumer directory install the local tarball with npm and run the installed
  `acc-validate` on the packaged example. Expect `PASS`.

Record the following for each finding. Keep sensitive details in the private
reporting channel.

| Finding, source and severity | Version, path or revision | Impact and decision | Evidence, fix and retest | Reviewer and date |
| --- | --- | --- | --- | --- |
| | | | | |

## Publication and verification

- [ ] Record the final release decision. If the candidate changes, repeat
  the affected reviews and checks against the new commit.
- [ ] Tag the reviewed commit, publish the release notes on GitHub and
  publish the reviewed authoring package to npm. Record the tag, release
  URL, npm version and registry integrity digest.
- [ ] Follow the [verification guide](VERIFY_RELEASE.md). Compare the tag
  target, npm `gitHead`, package integrity and installed CLI version with
  the recorded candidate. Stop distribution and investigate any mismatch
  before recommending the release.
