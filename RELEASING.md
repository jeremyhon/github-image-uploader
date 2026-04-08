# Releasing

This repo uses simple semver-style Git tags and GitHub Releases:

- Tag format: `vMAJOR.MINOR.PATCH`
- Example: `v0.1.0`
- Each GitHub Release uploads the standalone binaries from `dist/`

## Pattern

1. Land the changes you want to ship.
2. Make sure `package.json` version matches the release you want to cut.
3. Build the release artifacts with `bun run build:release`.
4. Create and push an annotated tag like `v0.1.0`.
5. Create the GitHub Release for that tag and upload the binaries from `dist/`.

## Helper Script

Use the built-in helper to do the build, tag, push, and release creation in one step:

```bash
bun run release:create -- v0.1.0
```

What it does:

- validates the tag format
- checks that `package.json` version matches the tag version
- rebuilds the standalone binaries into `dist/`
- creates an annotated git tag
- pushes the tag to `origin`
- creates a GitHub Release with generated notes
- uploads all files in `dist/` as release assets

## Notes

- Tags should point at a committed, pushed state you want users to download.
- The release assets are the standalone binaries:
  - `github-image-uploader-darwin-arm64`
  - `github-image-uploader-darwin-x64`
  - `github-image-uploader-linux-x64`
  - `github-image-uploader-windows-x64.exe`
- If a tag already exists remotely, choose a new version instead of reusing it.
