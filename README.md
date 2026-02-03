# GitHub Image Uploader

Upload images to GitHub PR comments using the same `user-attachments` flow as drag-and-drop in the web UI. This tool stores a logged-in session state once, then performs uploads via HTTP (no browser automation for uploads).

## Setup

```bash
bun install
```

Playwright will download a bundled Chromium on first run.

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

## Notes

- This is an **unofficial** automation of GitHub’s upload flow and may break if GitHub changes it.
- Session cookies expire, so you may need to rerun `login` occasionally.
- If uploads fail with policy errors (e.g., 422), rerun `login` and confirm you can view the target PR in a browser.
