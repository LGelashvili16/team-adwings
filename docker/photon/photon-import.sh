#!/usr/bin/env bash
# Builds a fresh Photon index for Georgia in /photon/next/photon_data.
# Runs inside a temporary eclipse-temurin container (see docs/operations/photon-geocoder.md),
# so nothing is installed on the VPS itself. The running server keeps using
# /photon/photon_data until the new index is switched in.
set -euo pipefail

PHOTON_VERSION=1.3.0
# SHA-256 published for photon-1.3.0.jar on the GitHub release page.
PHOTON_SHA256=a89707c0045e4807b2a1180e132e68e108d998709f48b6c94b98a6e281f571a5
# Weekly GraphHopper dump for Photon 1.x; an MD5 file is published beside it.
DUMP_URL=https://download1.graphhopper.com/public/europe/georgia/photon-dump-georgia-1.0-latest.jsonl.zst

echo 'Installing the zstd unpacker inside this temporary container...'
apt-get update -qq
apt-get install -y -qq --no-install-recommends zstd >/dev/null

cd /photon
jar="photon-$PHOTON_VERSION.jar"
if [ ! -f "$jar" ]; then
  echo "Downloading $jar..."
  curl -fsSL --retry 3 -o "$jar.part" \
    "https://github.com/komoot/photon/releases/download/$PHOTON_VERSION/$jar"
  echo "$PHOTON_SHA256  $jar.part" | sha256sum -c -
  mv "$jar.part" "$jar"
fi

rm -rf next
mkdir next
echo 'Downloading the Georgia data...'
curl -fsSL --retry 3 -o next/georgia.jsonl.zst "$DUMP_URL"
curl -fsSL --retry 3 -o next/georgia.md5 "$DUMP_URL.md5"
echo "$(cut -d' ' -f1 next/georgia.md5)  next/georgia.jsonl.zst" | md5sum -c -

echo 'Building the search index. This takes a few minutes...'
# 768 MB is enough for Georgia and leaves room for the other apps on the VPS.
zstd --stdout -d next/georgia.jsonl.zst |
  java -Xmx768m -jar "$jar" import -import-file - -data-dir /photon/next

rm -f next/georgia.jsonl.zst next/georgia.md5
chown -R 10001:10001 /photon
echo 'New index ready in /photon/next/photon_data'
