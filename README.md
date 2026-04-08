# GitHub Image Uploader

A CLI utility that uploads images for GitHub pull requests and returns ready-to-use links. Use it to attach screenshots to PR comments and descriptions without manually dragging files into the GitHub UI. It can output either Markdown (`![image](url)`) or the raw URL.

The first run requires a brief browser login so GitHub can authenticate your session. This mirrors the normal web sign-in and stores a local session state, allowing the CLI to upload attachments later without repeated logins or browser automation. This login is required because this is the only auth that GitHub accepts for uploading these images.

## Setup

```bash
bun install
```

Playwright will download a bundled Chromium on first run.

## Build Standalone Release Artifacts

```bash
bun run build:release
```

This emits standalone binaries in `dist/` for:

- macOS Apple Silicon
- macOS Intel
- Linux x64
- Windows x64

The compiled executable bundles the Bun runtime, so end users do not need Bun installed to run `upload` or `doctor`.
The `login` command still requires Playwright Chromium to be installed on the machine.

## Doctor

```bash
bun run doctor
```

This validates that the browser dependency used by `login` is available and launchable on the current machine. If it fails, install Playwright Chromium:

```bash
bunx playwright install chromium
```

## Login (one-time / when session expires)

```bash
bun run login -- --pr https://github.com/ORG/REPO/pull/123
```

This opens a browser window so you can log in. The session state is stored at `.cache/gh-attach-state.json` by default.

## Upload

```bash
bun run upload -- --pr https://github.com/ORG/REPO/pull/123 --file /path/to/image.png
```

The command prints Markdown (e.g. `![image](url)`) by default. Use `--format url` to print the raw URL.

### Options

- `--state-path <path>`: where the session state is stored (default: `.cache/gh-attach-state.json`)
- `--timeout-ms <number>`: timeouts (default: 120000)
- `--format <markdown|url>`: output format (default: `markdown`)
- `--repository-id <id>`: override repository ID if detection fails
- `--policy-url <url>`: override the upload policy URL if detection fails
- `doctor --timeout-ms <number>`: validate that Playwright Chromium is installed and can launch

## Notes

- This is an **unofficial** automation of GitHub’s upload flow and may break if GitHub changes it.
- Session cookies expire, so you may need to rerun `login` occasionally.
- If uploads fail with policy errors (e.g., 422), rerun `login` and confirm you can view the target PR in a browser.
