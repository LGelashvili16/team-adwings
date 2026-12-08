# Self-hosted Photon address search

Status: **planned, not set up yet.** This guide explains how to run our own
[Photon](https://github.com/komoot/photon) server on the VPS so map address
search no longer depends on the free public server at `photon.komoot.io`.
Nothing in this guide has been run on the VPS yet. Run the read-only checks in
[Before you start](#before-you-start-check-the-vps) first and confirm the
values marked "confirm" before changing anything.

## What Photon does in Team Adwings today

Photon turns text into places (search) and map points into street names
(reverse lookup). It uses OpenStreetMap data.

| Feature                                             | Uses Photon? | What happens when Photon is down                                                      |
| --------------------------------------------------- | ------------ | ------------------------------------------------------------------------------------- |
| Map search, "streets and addresses" group           | Yes          | The search shows "address search is temporarily unavailable". Job results still work. |
| Address suggestion when starting a job from the map | Yes          | The address field stays empty with an orange warning. The user types the address.     |
| Saving or editing a job                             | No           | Not affected. The typed address field is saved.                                       |

Only the web server talks to Photon, never the browser. The code is in
`src/server/integrations/geocoding.server.ts`. It reads two settings:

- `GEOCODING_BASE_URL`: the Photon address. When it is not set, the code uses
  `https://photon.komoot.io`.
- `GEOCODING_ENABLED`: `true` by default. `false` turns address search off.

**Current production state:** `compose.vps.yaml` does not pass either setting
into the web containers, so production always uses the public
`https://photon.komoot.io`. That server has no uptime guarantee, and in
December 2026 it accepted connections but stopped answering searches.
[Step 7](#step-7-connect-the-web-app) describes the small repository change
needed to point the app at our own server.

## What we will add

```text
Browser
  -> Nginx on the VPS (HTTPS)
  -> Caddy "edge" container
  -> active web container ("blue" or "green")
  -> http://photon:2322 over the private Docker network team-adwings_backend
  -> Photon container (new, no public port)
```

| Item                | Value                                                                                                      |
| ------------------- | ---------------------------------------------------------------------------------------------------------- |
| Compose project     | `team-adwings-photon`, separate from the web app and GPS, so starting or updating it never restarts them   |
| Service             | `photon`, container `team-adwings-photon-photon-1`                                                         |
| Docker image        | `eclipse-temurin:21-jre-noble`, the official Java 21 runtime (Photon needs Java 21 or newer)               |
| Photon program      | `photon-1.3.0.jar` from the official [GitHub release](https://github.com/komoot/photon/releases/tag/1.3.0) |
| Map data            | Georgia only, `photon-dump-georgia-1.0-latest.jsonl.zst` (about 30 MB) from GraphHopper, rebuilt weekly    |
| Data storage        | Docker volume `team-adwings-photon-data`, mounted at `/photon`                                             |
| Network             | Joins the existing `team-adwings_backend` network. No port is published to the internet.                   |
| Address for the app | `http://photon:2322`                                                                                       |

Why not a ready-made Photon Docker image? Georgia has no prebuilt Photon
database. Its data comes only as a JSON file that must be imported once. The
popular community image `rtuszik/photon-docker` supports that only in a mode
its README calls experimental. Running the official Photon release on the
official Java image is plain, pinned to one version, and easy to check.

Files we will create on the VPS, in `/var/www/team-adwings` next to the GPS
files:

| File                  | Purpose                                                                      |
| --------------------- | ---------------------------------------------------------------------------- |
| `compose.photon.yaml` | Runs the Photon server.                                                      |
| `photon-import.sh`    | Downloads Photon and the Georgia data, checks both, builds the search index. |

Later these two files can be committed to the repository like
`compose.gps.yaml`. Neither file contains secrets. Photon needs no password or
API key because only containers on the private network can reach it.

## Before you start: check the VPS

Log in to the VPS the same way as for GPS releases (`ssh lado@<vps>`), then
switch to the deployment account. All commands in this guide run on the VPS as
`team-adwings-deploy` unless a step says otherwise.

```bash
sudo -iu team-adwings-deploy
cd /var/www/team-adwings
```

These commands only read information. They print no passwords.

```bash
# Memory, CPU and free disk space. Photon for Georgia should need about 2 GB RAM
# and a few GB of disk; confirm there is room next to PostgreSQL and the web app.
free -h
nproc
df -h /var/lib/docker /var/www/team-adwings

# The private network the web app and database use. Expect team-adwings_backend.
docker network ls --filter name=team-adwings

# Running containers and their memory use right now.
docker stats --no-stream --format 'table {{.Name}}\t{{.MemUsage}}\t{{.CPUPerc}}'

# Active web slot (blue or green) and the Photon address it uses now.
# An empty line means the setting is not passed, so the public server is used.
slot=$(sed -n 's/^# slot=//p' .deploy/caddy/Caddyfile); echo "Active slot: $slot"
docker exec "team-adwings-$slot-1" printenv GEOCODING_BASE_URL

# Can the VPS download the program and the map data? Both should print 200.
curl -sS -o /dev/null -w '%{http_code}\n' -I https://download1.graphhopper.com/public/europe/georgia/photon-dump-georgia-1.0-latest.jsonl.zst
curl -sSL -o /dev/null -w '%{http_code}\n' -I https://github.com/komoot/photon/releases/download/1.3.0/photon-1.3.0.jar

# Nothing named photon exists yet.
docker ps -a --filter name=photon --format '{{.Names}}'
docker volume ls --filter name=photon
```

Values to confirm before continuing:

- **Free memory.** Photon is limited to 2 GB below. If the VPS has less than
  about 2 GB free, lower `mem_limit` and the `-Xmx` value together, for example
  `1g` and `-Xmx512m`.
- **Network name.** If it is not `team-adwings_backend`, use the printed name in
  `compose.photon.yaml`.
- **Downloads.** If either download check does not print `200`, the VPS cannot
  reach that site. Download the files on another computer and upload them with
  `scp` instead, then adjust the import script.

## Step 1: create the Compose file

Run on the VPS as `team-adwings-deploy` in `/var/www/team-adwings`. This writes
the file exactly as shown.

```bash
cd /var/www/team-adwings
cat > compose.photon.yaml <<'EOF'
# Independent project: starting, stopping or updating Photon never restarts
# the web app, the database or the GPS receiver.
name: team-adwings-photon
services:
  photon:
    image: eclipse-temurin:21-jre-noble
    restart: unless-stopped
    # Runs as an unprivileged user. The import step gives this user the data.
    user: '10001:10001'
    working_dir: /photon
    command:
      [
        java,
        -Xmx1g,
        -jar,
        /photon/photon-1.3.0.jar,
        serve,
        -data-dir,
        /photon,
        -listen-ip,
        0.0.0.0,
        -listen-port,
        '2322',
      ]
    cap_drop: [ALL]
    security_opt: [no-new-privileges:true]
    mem_limit: 2g
    cpus: 1
    stop_grace_period: 30s
    healthcheck:
      test: [CMD, curl, -fsS, -o, /dev/null, http://127.0.0.1:2322/status]
      interval: 30s
      timeout: 5s
      retries: 3
      start_period: 120s
    volumes:
      - photon_data:/photon
    # No "ports:" section: only containers on the private network can connect.
    networks: [app_backend]
    logging:
      driver: json-file
      options:
        max-size: 5m
        max-file: '2'

volumes:
  photon_data:
    external: true
    name: team-adwings-photon-data

networks:
  app_backend:
    external: true
    name: team-adwings_backend
EOF
chmod 0640 compose.photon.yaml
```

## Step 2: create the import script

The script runs inside a temporary container, not on the VPS itself, so it
installs nothing on the host. It:

1. downloads `photon-1.3.0.jar` once and checks its SHA-256 fingerprint
   published by GitHub,
2. downloads the latest Georgia data and checks its MD5 fingerprint published
   next to it,
3. builds a new search index in `/photon/next/photon_data`,
4. gives the files to user `10001`, which runs the server.

It never touches the index the server is currently using.

```bash
cd /var/www/team-adwings
cat > photon-import.sh <<'EOF'
#!/usr/bin/env bash
# Builds a fresh Georgia index in /photon/next. The running server keeps using
# /photon/photon_data until the index is switched over.
set -euo pipefail

PHOTON_VERSION=1.3.0
PHOTON_SHA256=a89707c0045e4807b2a1180e132e68e108d998709f48b6c94b98a6e281f571a5
DUMP_URL=https://download1.graphhopper.com/public/europe/georgia/photon-dump-georgia-1.0-latest.jsonl.zst

echo 'Installing the zstd unpacker inside this temporary container...'
apt-get update -qq
apt-get install -y -qq --no-install-recommends zstd >/dev/null

cd /photon
jar="photon-$PHOTON_VERSION.jar"
if [ ! -f "$jar" ]; then
  echo "Downloading $jar..."
  curl -fL --retry 3 -o "$jar.part" \
    "https://github.com/komoot/photon/releases/download/$PHOTON_VERSION/$jar"
  echo "$PHOTON_SHA256  $jar.part" | sha256sum -c -
  mv "$jar.part" "$jar"
fi

rm -rf next
mkdir next
echo 'Downloading the Georgia data...'
curl -fL --retry 3 -o next/georgia.jsonl.zst "$DUMP_URL"
curl -fL --retry 3 -o next/georgia.md5 "$DUMP_URL.md5"
echo "$(cut -d' ' -f1 next/georgia.md5)  next/georgia.jsonl.zst" | md5sum -c -

echo 'Building the search index. This can take several minutes...'
zstd --stdout -d next/georgia.jsonl.zst |
  java -Xmx1g -jar "$jar" import -import-file - -data-dir /photon/next

rm -f next/georgia.jsonl.zst next/georgia.md5
chown -R 10001:10001 /photon
echo 'New index ready in /photon/next/photon_data'
EOF
chmod 0640 photon-import.sh
```

When Photon releases a new version, update `PHOTON_VERSION` and
`PHOTON_SHA256` from the release page together, and the `.jar` name in
`compose.photon.yaml`. Use the `1.0-latest` Georgia data with Photon 1.x.

## Step 3: create the volume and build the first index

```bash
cd /var/www/team-adwings
docker volume create team-adwings-photon-data

docker run --rm \
  -v team-adwings-photon-data:/photon \
  -v "$PWD/photon-import.sh:/photon-import.sh:ro" \
  eclipse-temurin:21-jre-noble bash /photon-import.sh
```

The import container uses Docker's normal network to download files. It is
removed when it finishes. Expect `OK` twice (the two fingerprint checks) and
`New index ready` at the end. If either check fails, stop: the download was
damaged or changed, and nothing is switched over.

Move the new index into place. This is the first install, so there is no old
index yet.

```bash
docker run --rm -v team-adwings-photon-data:/photon eclipse-temurin:21-jre-noble \
  bash -c 'mv /photon/next/photon_data /photon/photon_data && ls -la /photon'
```

## Step 4: start Photon

```bash
cd /var/www/team-adwings
photon=(docker compose -p team-adwings-photon -f compose.photon.yaml)

"${photon[@]}" config --quiet
"${photon[@]}" up -d
"${photon[@]}" logs -f --tail 50
```

Wait until the log says the server has started and is listening on port
`2322`, then press `Ctrl+C` to stop following the log. Photon keeps running.
Check its status:

```bash
"${photon[@]}" ps
"${photon[@]}" exec photon curl -fsS http://127.0.0.1:2322/status
```

`ps` should show `healthy` after up to two minutes. The status answer is a
short JSON text with `"status":"Ok"` and the date of the map data.

## Step 5: try searches on the VPS

These commands run `curl` inside the Photon container, so they work even
though Photon has no public port. `--data-urlencode` makes Georgian text safe
in the address.

```bash
# Place or street in Georgian. These are the same parameters the app sends.
"${photon[@]}" exec photon curl -fsS -G http://127.0.0.1:2322/api \
  --data-urlencode 'q=რუსთაველის გამზირი' \
  -d lang=default -d limit=5 -d countrycode=GE -d bbox=39.9,41,46.8,43.7

# The same search in English.
"${photon[@]}" exec photon curl -fsS -G http://127.0.0.1:2322/api \
  --data-urlencode 'q=Rustaveli Avenue' -d lang=en -d limit=3

# A place, not a street.
"${photon[@]}" exec photon curl -fsS -G http://127.0.0.1:2322/api \
  --data-urlencode 'q=თბილისი მოლი' -d limit=3

# Reverse lookup: which street is at this point in central Tbilisi?
"${photon[@]}" exec photon curl -fsS -G http://127.0.0.1:2322/reverse \
  -d lat=41.6971 -d lon=44.7989 -d limit=1 -d layer=house -d layer=street
```

Each answer is GeoJSON. Look for `"features":[...]` with `name`, `street`,
`city` and `"countrycode":"GE"`. An empty `features` list means no match. An
error about `lang=default` means this Photon version no longer accepts that
value, which the app sends; report it before connecting the app.

Useful search parameters:

| Parameter             | Meaning                                                                         |
| --------------------- | ------------------------------------------------------------------------------- |
| `q`                   | The text to search for. Required for `/api`.                                    |
| `lang`                | `en` for English names. Without it, local (Georgian) names are returned.        |
| `limit`               | Maximum number of results.                                                      |
| `countrycode`, `bbox` | Keep results inside Georgia.                                                    |
| `lat`, `lon`          | On `/api`, prefer results near this point. On `/reverse`, the point to look up. |
| `layer`               | Result type, for example `house`, `street`, `city`.                             |
| `radius`              | `/reverse` only. Search distance in kilometres.                                 |

Now check that the web app can reach Photon over the private network. This
runs Node inside the active web container and prints the status answer.

```bash
slot=$(sed -n 's/^# slot=//p' .deploy/caddy/Caddyfile)
docker exec "team-adwings-$slot-1" node -e \
  "fetch('http://photon:2322/status').then(r=>r.text()).then(console.log)"
```

## Step 6: optional, open Photon from your own computer

Skip this unless you want to try searches in a browser on your Windows PC.
Add one line under the `photon` service in `compose.photon.yaml`. It publishes
the port only on the VPS's own loopback address, never to the internet:

```yaml
ports: ['127.0.0.1:2322:2322']
```

Apply it with `"${photon[@]}" up -d`. Then, in PowerShell on your PC, open an
SSH tunnel and keep that window open:

```powershell
ssh -N -L 2322:127.0.0.1:2322 lado@<vps>
```

While the tunnel is open, `http://localhost:2322/api?q=tbilisi&limit=3` works
in your browser. For local development you can also set
`GEOCODING_BASE_URL=http://localhost:2322` in your local `.env`.

## Step 7: connect the web app

This step needs a repository change that has **not been made yet**. The web
containers only receive settings listed in `compose.vps.yaml`, and the
geocoding settings are missing there.

1. In the repository, add these two lines to the `app-env` block in
   `compose.vps.yaml`. The defaults keep today's behavior until the VPS
   setting exists:

   ```yaml
   GEOCODING_BASE_URL: ${GEOCODING_BASE_URL:-https://photon.komoot.io}
   GEOCODING_ENABLED: ${GEOCODING_ENABLED:-true}
   ```

2. On the VPS, add one line to the private `.env.docker`. Edit it with an
   editor (`nano .env.docker`) or append it:

   ```bash
   cd /var/www/team-adwings
   grep -q '^GEOCODING_BASE_URL=' .env.docker ||
     echo 'GEOCODING_BASE_URL=http://photon:2322' >> .env.docker
   ```

3. Merge the change to `main` and let **Team Adwings production deployment**
   finish. The new web slot starts with the setting.

4. Check it:

   ```bash
   slot=$(sed -n 's/^# slot=//p' .deploy/caddy/Caddyfile)
   docker exec "team-adwings-$slot-1" printenv GEOCODING_BASE_URL
   ```

   It should print `http://photon:2322`. Then open the jobs map on
   `https://team.adwings.ge`, search for a street, and right-click the map to
   start a job and see the suggested address.

Saved search results stay in the app's database cache for seven days, so a
search done earlier may still come from the public server's old answers.

## Step 8: monthly data update

Streets change slowly; updating once a month is enough. The search stays
available while the new index is built. It is unavailable for about a minute
during the switch. Saving jobs is never affected.

```bash
cd /var/www/team-adwings
photon=(docker compose -p team-adwings-photon -f compose.photon.yaml)

# 1. Build a new index next to the live one.
docker run --rm \
  -v team-adwings-photon-data:/photon \
  -v "$PWD/photon-import.sh:/photon-import.sh:ro" \
  eclipse-temurin:21-jre-noble bash /photon-import.sh

# 2. Stop Photon, keep the old index as "previous", switch to the new one.
"${photon[@]}" stop photon
docker run --rm -v team-adwings-photon-data:/photon eclipse-temurin:21-jre-noble \
  bash -c 'rm -rf /photon/previous && mv /photon/photon_data /photon/previous &&
    mv /photon/next/photon_data /photon/photon_data'
"${photon[@]}" up -d

# 3. Check it, then try a search from Step 5.
"${photon[@]}" exec photon curl -fsS http://127.0.0.1:2322/status
```

If the new index does not work, switch back:

```bash
"${photon[@]}" stop photon
docker run --rm -v team-adwings-photon-data:/photon eclipse-temurin:21-jre-noble \
  bash -c 'rm -rf /photon/photon_data && mv /photon/previous /photon/photon_data'
"${photon[@]}" up -d
```

## Turning it off or going back to the public server

- **Use the public server again:** remove the `GEOCODING_BASE_URL` line from
  `.env.docker` and deploy again. Photon can keep running unused.
- **Turn address search off:** set `GEOCODING_ENABLED=false` in `.env.docker`
  and deploy again (after Step 7's repository change). Jobs, the map and job
  search keep working.
- **Remove Photon completely:** first stop the app from using it, then:

  ```bash
  "${photon[@]}" down
  docker volume rm team-adwings-photon-data
  rm compose.photon.yaml photon-import.sh
  ```

## Troubleshooting

| Problem                                                    | What to check                                                                                                          |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Container keeps restarting                                 | `"${photon[@]}" logs --tail 100`. "photon_data" not found means Step 3's move did not run.                             |
| Log mentions `OutOfMemoryError` or the container is killed | Raise `mem_limit` and `-Xmx` together if the VPS has room. `docker stats` shows current use.                           |
| Log mentions `vm.max_map_count`                            | The built-in search engine wants a kernel setting. Report the exact log line before changing kernel settings.          |
| `Permission denied` under `/photon`                        | Re-run the `chown -R 10001:10001 /photon` part with a temporary container, as in Step 3.                               |
| The web container cannot resolve `photon`                  | Photon is not on the same network. Compare `docker network ls` with `name:` under `networks` in `compose.photon.yaml`. |
| The map search still fails                                 | Step 7 check prints the wrong address, or the app's one-minute outage pause is active. Wait a minute and try again.    |

## Later improvements, not needed now

- Commit `compose.photon.yaml` and `photon-import.sh` to the repository and
  add them to the VPS reference documents.
- Schedule the monthly update with a cron job on the VPS.
- The app spaces Photon requests 1.1 seconds apart to respect the public
  server's rules. With our own server this can be shortened in code, so the
  Georgian and English lookups of one search finish faster.

## Sources

- [Photon README and usage guide](https://github.com/komoot/photon), Java 21
  requirement, `import` and `serve` commands, API parameters.
- [Photon 1.3.0 release](https://github.com/komoot/photon/releases/tag/1.3.0),
  `photon-1.3.0.jar` and its SHA-256.
- [GraphHopper Georgia downloads](https://download1.graphhopper.com/public/europe/georgia/),
  Georgia JSON data and MD5 file, rebuilt weekly.
- [Eclipse Temurin image](https://hub.docker.com/_/eclipse-temurin), the
  `21-jre-noble` Java runtime based on Ubuntu 24.04, which includes `curl`.
- [rtuszik/photon-docker](https://github.com/rtuszik/photon-docker), the
  community image considered and not used.
