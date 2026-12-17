# Release the Pi extension

## One-time setup

Enable GitHub Actions for `omega123456/pi-compact-transcript`. In the npm package settings for `@omega123/pi-compact-transcript`, add GitHub Actions as a trusted publisher. This lets npm identify the release workflow without an npm token in the repository.

| Field | Value |
| --- | --- |
| Owner | `omega123456` |
| Repository | `pi-compact-transcript` |
| Workflow filename | `release.yml` |
| Environment | Leave blank |

Allow staged publishing for that workflow. Keep maintainer approval on npm.

## Prepare a release

1. Start on a clean `main` that includes all changes from `origin/main`. Install the peer dependencies with `npm install --no-save --no-package-lock` if they are missing.
2. Run `npm run release` with Node.js 22.18 or later.
3. Enter `patch`, `minor`, `major`, or a higher version such as `1.1.0`.
4. Enter the release notes in Markdown. End the notes with a blank line.
5. Review the tests, package contents, and notes. Enter `y` to commit `package.json` and `.github/release-notes.md` and push `main` and the numeric tag together. The push includes any local commits on `main`.

If the tests or the package preview fail, the script restores the release files. It also restores them if you answer `n`. If Git rejects the push, the commit and tag remain local. Resolve the Git error before you retry the push.

## Approve the package

The numeric tag starts the Release workflow. A push to `main` alone does not publish a package. GitHub Actions runs the tests, compares the tag with `package.json`, and requires release notes. It then stages the package on npm and creates the GitHub release.

Open Staged Packages on npmjs.com. Review the version and approve it with two-factor authentication. The GitHub release can appear before npm makes the package public.

Run `npm view @omega123/pi-compact-transcript version` to see the public version without installing the extension.
