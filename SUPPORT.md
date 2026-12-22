# ACC support

Security corrections cover the latest public ACC v1 release and the current
`main` branch. When a newer ACC v1 release appears, it becomes the supported
v1 release. Older snapshots, forks and independent implementations may need
their own corrections. The project publishes no fixed support term or general
backport schedule.

- For a sensitive issue in the specification, schemas, conformance checks or
  reference tooling, use [private reporting](https://github.com/agent-capability/agent-capability-contract/security/advisories/new).
  The [security policy](SECURITY.md) sets a target of three business days to
  acknowledge a complete report. Resolution time depends on triage.
- For a non-sensitive question or reproducible defect, open an
  [issue](https://github.com/agent-capability/agent-capability-contract/issues)
  with the release or commit, expected behavior and a minimal sanitized example.
- For a proposed contract change, follow the [proposal process](proposals/README.md).
  For help with runtime behavior or a deployment, contact that implementation's
  maintainer.

Use the [release history](https://github.com/agent-capability/agent-capability-contract/releases)
and [verification guide](docs/security/VERIFY_RELEASE.md) to select and check
an update. The declaration field `version: 1` identifies the compatibility
family. It cannot identify a specific patch release.
