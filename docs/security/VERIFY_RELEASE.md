# Verify an ACC release

Use the exact release number you intend to consume. The example below uses
v1.0.6. It requires GitHub CLI with read access to the public repository,
Node.js and a current npm CLI. Check each result before continuing.

## Check the source and the identity

Start from the [ACC repository](https://github.com/agent-capability/agent-capability-contract)
and compare the release account with [governance](../../GOVERNANCE.md).

```sh
repo=agent-capability/agent-capability-contract
version=1.0.6
tag="v$version"
gh api "repos/$repo/releases/tags/$tag" --jq '[.tag_name,.author.login,.html_url]'
gh api "repos/$repo/git/ref/tags/$tag" --jq '.object | {type,sha}'
gh api "repos/$repo/commits/$tag" --jq '{sha,author:.author.login,committer:.committer.login,verified:.commit.verification.verified,reason:.commit.verification.reason}'
```

For v1.0.6 the release account and commit author are `niejingchuan`. The
commit is `b16f9db4c1704ab71f0812f4c617aaa1bfe4ec35`. GitHub reports
`web-flow` as committer, `verified: true` and `reason: valid` for the
[commit signature](https://docs.github.com/en/rest/commits/commits#get-a-commit).
This verifies the GitHub commit signature only.

If the ref type is `tag`, check the annotated tag object separately.

```sh
object=$(gh api "repos/$repo/git/ref/tags/$tag" --jq .object.sha)
gh api "repos/$repo/git/tags/$object" --jq '{target:.object.sha,verified:.verification.verified,reason:.verification.reason}'
```

The v1.0.6 tag points to the commit above and is unsigned. A lightweight
tag points directly to a commit and has no separate signature. Require
independent confirmation if your policy requires a signed tag or a
maintainer signature.

## Check the npm registry signature

Use a fresh directory. Read the metadata first, then install the exact
package with lifecycle scripts disabled for inspection.

```sh
registry=https://registry.npmjs.org
package="agent-capability-contract@$version"
npm view "$package" name version gitHead dist.integrity dist.signatures --json --registry="$registry"
work=$(mktemp -d) && cd "$work" || exit 1
printf '%s\n' '{"name":"acc-verification","private":true}' > package.json
npm install --ignore-scripts --no-audit --no-fund --save-exact --registry="$registry" "$package"
npm audit signatures --registry="$registry"
node -p "require('./package-lock.json').packages['node_modules/agent-capability-contract'].integrity"
```

Match the package name, version and `gitHead` to the release and commit
above. The installed integrity digest must match `dist.integrity`. Expect
exit 0 and verified registry signatures from `npm audit signatures`.
For v1.0.6, the signing key ID in the npm metadata is
`SHA256:DhQ8wR5APBvFHLF/+Tc+AYvPOdTpcIDqOhxsBHRwC7U`. Compare it with
[npm's public registry keys](https://registry.npmjs.org/-/npm/v1/keys).
Keys can change for other releases.

The [npm registry signature](https://docs.npmjs.com/verifying-registry-signatures/)
binds the package name, version and integrity digest to npm's registry
key. The `gitHead` comparison is a separate metadata check. A count of
attestations for the dependency tree cannot establish provenance for ACC
itself. The v1.0.6 package has no declared npm provenance attestation.
The signature on a [GRC assessment](GRC_EVIDENCE.md) covers its report,
independently of package publication.

Stop on unexpected identities, different commit IDs or digests, failed
signature checks, or missing evidence required by your policy. Resolve the
discrepancy through [private reporting](../../SECURITY.md) before running
the package. After verification, `./node_modules/.bin/acc-validate --version`
should print the chosen version.
