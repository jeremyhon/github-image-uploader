#!/usr/bin/env bash

set -euo pipefail

tag="${1:-}"

if [[ -z "$tag" ]]; then
	echo "Usage: bun run release:create -- vMAJOR.MINOR.PATCH" >&2
	exit 1
fi

if [[ ! "$tag" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
	echo "Invalid tag format: $tag" >&2
	echo "Expected: vMAJOR.MINOR.PATCH" >&2
	exit 1
fi

version="${tag#v}"
package_version="$(bun -e 'console.log(require("./package.json").version)')"

if [[ "$package_version" != "$version" ]]; then
	echo "package.json version ($package_version) does not match tag version ($version)" >&2
	exit 1
fi

if git rev-parse "$tag" >/dev/null 2>&1; then
	echo "Tag already exists locally: $tag" >&2
	exit 1
fi

if git ls-remote --tags origin "refs/tags/$tag" | grep -q .; then
	echo "Tag already exists on origin: $tag" >&2
	exit 1
fi

bun run build:release

git tag -a "$tag" -m "Release $tag"
git push origin "$tag"

gh release create "$tag" dist/* --repo jeremyhon/github-image-uploader --title "$tag" --generate-notes
