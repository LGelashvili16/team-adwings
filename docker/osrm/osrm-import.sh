#!/usr/bin/env bash
# Builds fresh OSRM road-routing data for Georgia in /data/next.
# Runs inside a temporary osrm-backend container (see docs/operations/osrm-routing.md),
# so nothing is installed on the VPS itself. The running server keeps using
# /data/current until the new data is switched in.
#
# Settings (pass with `docker run -e NAME=value`):
#   OSRM_PBF_URL       Georgia OpenStreetMap extract. Default: Geofabrik.
#   OSRM_PBF_CHECKSUM  `md5` (default) downloads "<url>.md5" and refuses a file
#                      that does not match. `none` skips it, for a mirror that
#                      publishes no checksum; HTTPS and the extractor's own file
#                      checks still apply.
#   OSRM_THREADS       CPU threads for preparing the data. Default 2, the VPS's
#                      core count; fewer threads also use less memory.
set -euo pipefail

PBF_URL=${OSRM_PBF_URL:-https://download.geofabrik.de/europe/georgia-latest.osm.pbf}
CHECKSUM=${OSRM_PBF_CHECKSUM:-md5}
THREADS=${OSRM_THREADS:-2}
# The Georgia extract is about 110 MB; anything far smaller is an error page.
MIN_PBF_BYTES=20000000

case "$PBF_URL" in
  https://*) ;;
  *) echo 'OSRM_PBF_URL must start with https://' >&2; exit 1 ;;
esac
case "$CHECKSUM" in
  md5 | none) ;;
  *) echo 'OSRM_PBF_CHECKSUM must be md5 or none' >&2; exit 1 ;;
esac
case "$THREADS" in
  [1-9] | [1-9][0-9]) ;;
  *) echo 'OSRM_THREADS must be a number from 1 to 99' >&2; exit 1 ;;
esac

echo 'Installing curl inside this temporary container...'
apt-get update -qq
apt-get install -y -qq --no-install-recommends curl ca-certificates >/dev/null

cd /data
rm -rf next
mkdir next
echo "Downloading the Georgia map from $PBF_URL ..."
curl -fsSL --proto '=https' --retry 3 -o next/georgia.osm.pbf "$PBF_URL"
size=$(stat -c %s next/georgia.osm.pbf)
if [ "$size" -lt "$MIN_PBF_BYTES" ]; then
  echo "The download is only $size bytes; expected about 110 MB." >&2
  exit 1
fi
if [ "$CHECKSUM" = md5 ]; then
  curl -fsSL --proto '=https' --retry 3 -o next/georgia.md5 "$PBF_URL.md5"
  echo "$(cut -d' ' -f1 next/georgia.md5)  next/georgia.osm.pbf" | md5sum -c -
  rm next/georgia.md5
else
  echo 'Checksum check skipped (OSRM_PBF_CHECKSUM=none).'
fi

echo 'Preparing the road network. This takes a few minutes...'
# Car profile; MLD (extract, partition, customize) needs less memory to build
# than CH and is what osrm-routed serves with --algorithm mld.
osrm-extract -t "$THREADS" -p /opt/car.lua next/georgia.osm.pbf
osrm-partition -t "$THREADS" next/georgia.osrm
osrm-customize -t "$THREADS" next/georgia.osrm
rm next/georgia.osm.pbf

# Where and when the map came from, for checking its age later.
printf 'source=%s\nprepared_at=%s\n' "$PBF_URL" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
  >next/SOURCE
chown -R 10001:10001 /data
echo 'New routing data ready in /data/next'
