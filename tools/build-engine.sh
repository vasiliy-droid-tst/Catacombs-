#!/bin/bash
# Rebuilds vendor/babylon.js from the official packages: the full Babylon.js library. No Node or npm needed.
#   tools/build-engine.sh 9.40.0
set -e
V="${1:?which version, for example 9.40.0}"; ESB=0.28.2; G="$(cd "$(dirname "$0")/.." && pwd)"; W="$HOME/.local/share/catacombs-build/$V"; mkdir -p "$W/dl" "$W/pkg/node_modules/@babylonjs"
get() {  # package, version, target folder: download, check against npm's checksum, unpack
  [ -e "$3/package.json" ] && return 0
  local f="$W/dl/$(echo "$1" | tr '/@' '__').tgz" m; m="$(curl -fsSL -m 30 "https://registry.npmjs.org/$1/$2")"
  curl -fsSL --retry 3 -o "$f" "$(python3 -I -c 'import json,sys;print(json.load(sys.stdin)["dist"]["tarball"])' <<< "$m")"
  [ "sha512-$(openssl dgst -sha512 -binary "$f" | base64 -w0)" = "$(python3 -I -c 'import json,sys;print(json.load(sys.stdin)["dist"]["integrity"])' <<< "$m")" ] || { echo "$1: damaged download"; exit 1; }
  mkdir -p "$3"; tar -xzf "$f" -C "$3" --strip-components=1; echo "$1 $2: checked"
}
get @babylonjs/core "$V" "$W/pkg/node_modules/@babylonjs/core" & a=$!; get @babylonjs/loaders "$V" "$W/pkg/node_modules/@babylonjs/loaders" & b=$!; get @esbuild/linux-x64 $ESB "$W/esbuild" & c=$!
wait $a; wait $b; wait $c
cp "$G/tools/babylon-full.js" "$W/pkg/entry.js"; cd "$W/pkg"
"$W/esbuild/bin/esbuild" entry.js --bundle --format=esm --minify --legal-comments=eof --target=es2022 --outfile="$W/babylon.js" --log-level=warning
grep -q "\"$V\"" "$W/babylon.js" || { echo "wrong version in the result"; exit 1; }
cp "$W/babylon.js" "$G/vendor/babylon.js"; cp node_modules/@babylonjs/core/license.md "$G/vendor/BABYLON-LICENSE.md" 2>/dev/null || true
ls -l "$G/vendor/babylon.js"
