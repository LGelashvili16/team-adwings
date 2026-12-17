# Address search: our own Photon, with Geoapify as backup

Status: **code ready, VPS not set up yet.** This guide sets up our own
[Photon](https://github.com/komoot/photon) server on the VPS with Georgia data
only, and optionally adds [Geoapify](https://www.geoapify.com/) as an automatic
backup. Follow the steps in order. Each step says **where** to run it.

To run Photon on a development PC instead, follow
[the local setup guide](photon-geocoder-local.md).

## Why

Map address search used the free public server `photon.komoot.io`. In
December 2026 it answered with errors or took over 100 seconds, so the app
gave up after its 8 second limit and search found nothing. The public server
has no uptime guarantee.

## How it works now

Only the web server talks to the address services, never the browser. The code
is in `src/server/integrations/`:

| File                           | Purpose                                                      |
| ------------------------------ | ------------------------------------------------------------ |
| `geocoding.server.ts`          | Reads the settings below and decides which services to ask.  |
| `geocoding-photon.server.ts`   | Talks to Photon (ours or the public one).                    |
| `geocoding-geoapify.server.ts` | Talks to Geoapify.                                           |
| `geocoding-http.server.ts`     | Shared request limits: 8 second timeout, size limit, errors. |

The app asks the **main** service first. Only if it gives no answer at all
(down, timeout or error) does it ask the **backup** service. Both languages
(Georgian and English) always come from the same service. The search popup
credits whichever service answered.

Settings, read by the web containers:

| Setting                       | Values                       | Default                    | Meaning                                                          |
| ----------------------------- | ---------------------------- | -------------------------- | ---------------------------------------------------------------- |
| `GEOCODING_ENABLED`           | `true`, `false`              | `true`                     | `false` turns address search off. Jobs and the map keep working. |
| `GEOCODING_PROVIDER`          | `photon`, `geoapify`         | `photon`                   | The main service.                                                |
| `GEOCODING_BASE_URL`          | Photon address               | `https://photon.komoot.io` | Our own Photon is `http://photon:2322`.                          |
| `GEOCODING_FALLBACK_PROVIDER` | `none`, `photon`, `geoapify` | `none`                     | The backup service. Must differ from the main one.               |
| `GEOAPIFY_API_KEY`            | private key                  | empty                      | Needed only when Geoapify is the main or backup service. Secret. |

If a setting is invalid (for example Geoapify chosen without a key), address
search turns off and the web container log names the wrong setting. It never
prints the key.

Search results are kept in the database for 7 days, so repeated searches do
not ask any service again.

## Memory and CPU

Measured on a test run with the real Georgia data (December 2026):

| Item                 | Value                                        |
| -------------------- | -------------------------------------------- |
| Download             | About 30 MB of data and a 94 MB program file |
| Search index on disk | About 170 MB                                 |
| Memory while running | About 270 MB. Hard limit: 1 GB (`mem_limit`) |
| CPU while idle       | About 1%. Limited to 1 of the 2 CPU cores    |
| Search speed         | 0.1 to 0.4 seconds                           |
| One-time index build | A few minutes, up to about 1 GB of memory    |

The VPS has 3.7 GB of memory with about 1.7 GB in use, plus 4 GB of swap.
Photon fits next to the web app and the Next.js app. **Do not build the index
(Step 4) while the Next.js app is building**, because both need memory at the
same time. Running Photon during a Next.js build is fine.

## Where commands run

You will use three places. Each step names one of them.

- **Windows PowerShell**: on your PC, in the project folder
  `C:\Users\Ryzen\Desktop\team-adwings`.
- **VPS as lado**: after `ssh lado@<vps>`. The prompt looks like
  `lado@adwings:~$`.
- **VPS as deploy**: after switching with `sudo -iu team-adwings-deploy`. The
  prompt shows `team-adwings-deploy@...`. Run `cd /var/www/team-adwings` first.

Lines starting with `#` are comments. You can paste them; the shell ignores
them.

## Step 1: check the VPS (read only)

**Where: VPS as deploy.** Log in and switch user:

```bash
ssh lado@<vps>
sudo -iu team-adwings-deploy
cd /var/www/team-adwings
```

These commands only read information:

```bash
# Memory and free disk space. Expect at least 1 GB of memory "available"
# and at least 1 GB free disk.
free -h
df -h /var/lib/docker

# The private network the web app uses. Expect: team-adwings_backend
docker network ls --filter name=team-adwings --format '{{.Name}}'

# Can the VPS download Photon and the Georgia data? Both should print 200.
curl -sSL -o /dev/null -w '%{http_code}\n' -I https://github.com/komoot/photon/releases/download/1.3.0/photon-1.3.0.jar
curl -sS -o /dev/null -w '%{http_code}\n' -I https://download1.graphhopper.com/public/europe/georgia/photon-dump-georgia-1.0-latest.jsonl.zst

# Nothing named photon exists yet. Both should print nothing.
docker ps -a --filter name=photon --format '{{.Names}}'
docker volume ls --filter name=photon --format '{{.Name}}'
```

If the network name is different, tell me before continuing. If a download
check does not print `200`, the VPS cannot reach that site.

Type `exit` twice to leave the VPS.

## Step 2: upload the two Photon files

The repository contains both files:

- `compose.photon.yaml`: runs the Photon server.
- `docker/photon/photon-import.sh`: downloads Photon and the Georgia data,
  checks their fingerprints, and builds the search index.

**Where: Windows PowerShell.** Make sure you are on the branch with these
files, then upload them to your home folder on the VPS:

```powershell
cd C:\Users\Ryzen\Desktop\team-adwings
$vps = Read-Host 'VPS hostname or IP'
scp compose.photon.yaml docker/photon/photon-import.sh "lado@${vps}:/home/lado/"
ssh "lado@$vps"
```

**Where: VPS as lado.** Copy them into the deployment folder with the right
owner, then switch to the deploy user:

```bash
sudo install -o team-adwings-deploy -g "$(id -gn team-adwings-deploy)" -m 0640 \
  /home/lado/compose.photon.yaml /home/lado/photon-import.sh \
  /var/www/team-adwings/ &&
  rm /home/lado/compose.photon.yaml /home/lado/photon-import.sh &&
  sudo -iu team-adwings-deploy
```

## Step 3: create the data volume

**Where: VPS as deploy.**

```bash
cd /var/www/team-adwings
docker volume create team-adwings-photon-data
```

## Step 4: build the search index

**Where: VPS as deploy.** Make sure the Next.js app is not building right now.
This runs inside a temporary container that is deleted afterwards, so nothing
is installed on the VPS itself. It takes a few minutes.

```bash
cd /var/www/team-adwings
docker run --rm \
  -v team-adwings-photon-data:/photon \
  -v "$PWD/photon-import.sh:/photon-import.sh:ro" \
  eclipse-temurin:21-jre-noble bash /photon-import.sh
```

What to expect: two lines ending in `OK` (the fingerprint checks), a lot of
log lines, and at the end `New index ready in /photon/next/photon_data`. If a
fingerprint check says `FAILED`, stop: the download was damaged or changed.

Move the new index into place (first install only):

```bash
docker run --rm -v team-adwings-photon-data:/photon eclipse-temurin:21-jre-noble \
  bash -c 'mv /photon/next/photon_data /photon/photon_data && ls -la /photon'
```

## Step 5: start Photon and test it

**Where: VPS as deploy.**

```bash
cd /var/www/team-adwings
photon=(docker compose -p team-adwings-photon -f compose.photon.yaml)
"${photon[@]}" config --quiet
"${photon[@]}" up -d
```

The first line saves the long command in a short name, `photon`. If you log
out, run that line again before using `"${photon[@]}"`.

Wait about 30 seconds, then check it:

```bash
"${photon[@]}" ps
"${photon[@]}" exec photon curl -fsS http://127.0.0.1:2322/status
```

`ps` should show `healthy` (it can say `starting` for up to two minutes). The
status answer looks like `{"status":"Ok","import_date":"...","version":"1.3.0"}`.

Try real searches. These run inside the Photon container, because Photon has
no public port:

```bash
# A street in Georgian. Expect "შოთა რუსთაველის გამზირი" and "თბილისი".
"${photon[@]}" exec photon curl -fsS -G http://127.0.0.1:2322/api \
  --data-urlencode 'q=რუსთაველის გამზირი' \
  -d lang=default -d limit=3 -d countrycode=GE -d bbox=39.9,41,46.8,43.7

# The same street in English.
"${photon[@]}" exec photon curl -fsS -G http://127.0.0.1:2322/api \
  --data-urlencode 'q=Rustaveli Avenue' -d lang=en -d limit=3

# Which street is at this point in central Tbilisi?
"${photon[@]}" exec photon curl -fsS -G http://127.0.0.1:2322/reverse \
  -d lat=41.6971 -d lon=44.7989 -d limit=2 -d layer=house -d layer=street
```

Each answer is long JSON text. Look for `"name":"..."` and
`"countrycode":"GE"`. An empty `"features":[]` means no match.

Check memory use:

```bash
docker stats --no-stream team-adwings-photon-photon-1
```

Expect around 250 to 400 MB out of 1 GB.

Finally, check that the web app can reach Photon over the private network:

```bash
slot=$(sed -n 's/^# slot=//p' .deploy/caddy/Caddyfile)
docker exec "team-adwings-$slot-1" node -e \
  "fetch('http://photon:2322/status').then(r=>r.text()).then(console.log)"
```

It should print the same status text as before. Photon is now running, but the
app does not use it yet.

## Step 6: point the app at Photon

**Where: VPS as deploy.** Add the setting to the private `.env.docker`. This
command adds the line only if it is not there already:

```bash
cd /var/www/team-adwings
grep -q '^GEOCODING_BASE_URL=' .env.docker ||
  echo 'GEOCODING_BASE_URL=http://photon:2322' >> .env.docker
grep '^GEOCODING' .env.docker
```

The last command should print `GEOCODING_BASE_URL=http://photon:2322`. If it
prints a different address, open the file with `nano .env.docker` and fix that
line (save with `Ctrl+O`, `Enter`, then `Ctrl+X`).

The web containers read this file only when a release starts them, so the next
step deploys.

## Step 7: deploy the code

The code change has safe defaults: without the `.env.docker` line, the app
keeps using the public server exactly as before.

**Where: Windows PowerShell or GitHub.** Merge this change into `main` (through
a pull request as usual). **Team Adwings production deployment** starts
automatically. Wait until it finishes.

**Where: VPS as deploy.** Check that the new web container uses our Photon:

```bash
cd /var/www/team-adwings
slot=$(sed -n 's/^# slot=//p' .deploy/caddy/Caddyfile)
docker exec "team-adwings-$slot-1" printenv GEOCODING_BASE_URL GEOCODING_PROVIDER GEOCODING_FALLBACK_PROVIDER
```

Expect `http://photon:2322`, `photon` and `none`.

**Where: browser.** Open the jobs map on `https://team.adwings.ge`, search for
a street such as `რუსთაველი`, and check that results appear with
"OpenStreetMap · Photon" at the bottom. Right-click the map to start a job and
check the suggested address.

## Step 8 (optional): add Geoapify as backup

Do this if you want search to keep working while Photon is down, for example
during the monthly update or if Photon runs out of memory.

About Geoapify's free plan (checked December 2026):

- 3,000 lookups per day, up to 5 per second. One search uses up to 2 lookups
  (Georgian and English), and only when Photon fails and the result is not
  already saved.
- Commercial use is allowed. A visible "Geoapify" link is required; the app
  shows it automatically when Geoapify answered.
- Geoapify's terms page is stricter than its pricing page about commercial use
  on the free plan ("with some limitations, in the production phase"), and
  neither page says how long results may be stored. The app stores results for
  7 days. If this matters to you, ask Geoapify support before relying on it.

**Where: browser.** Create a free account at
[myprojects.geoapify.com](https://myprojects.geoapify.com/), create a project,
and copy its API key. Treat the key like a password: do not paste it into
chats, tickets or the repository.

**Where: VPS as deploy.** Open the private settings file:

```bash
cd /var/www/team-adwings
nano .env.docker
```

Add these two lines at the end, with your real key after the `=`:

```dotenv
GEOCODING_FALLBACK_PROVIDER=geoapify
GEOAPIFY_API_KEY=paste-your-key-here
```

Save with `Ctrl+O`, `Enter`, then `Ctrl+X`. Check the file permissions stay
private (expect `600`):

```bash
stat -c '%a %U' .env.docker
```

**Where: GitHub.** Restart the web app so it reads the new settings: open the
repository's **Actions** tab, choose **Team Adwings production deployment**,
click **Run workflow**, choose `main`, and run it.

**Where: VPS as deploy.** Check the setting (this does not print the key):

```bash
slot=$(sed -n 's/^# slot=//p' .deploy/caddy/Caddyfile)
docker exec "team-adwings-$slot-1" printenv GEOCODING_FALLBACK_PROVIDER
docker exec "team-adwings-$slot-1" sh -c 'test -n "$GEOAPIFY_API_KEY" && echo "key is set"'
```

To try the backup, stop Photon for a moment (Step "Turning things off"
below), search for a new street on the map, and look for "Geoapify" at the
bottom of the results. Start Photon again afterwards.

## Switching services later

All switches are `.env.docker` changes followed by **Run workflow** as in
Step 8. No code change is needed.

| Goal                                  | Lines in `.env.docker`                                                                                             |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Our Photon only (Step 6)              | `GEOCODING_BASE_URL=http://photon:2322`                                                                            |
| Our Photon, Geoapify as backup        | the line above, plus `GEOCODING_FALLBACK_PROVIDER=geoapify` and `GEOAPIFY_API_KEY=...`                             |
| Geoapify only (for example, VPS full) | `GEOCODING_PROVIDER=geoapify`, `GEOAPIFY_API_KEY=...`, and remove `GEOCODING_FALLBACK_PROVIDER` if present         |
| Geoapify first, our Photon as backup  | `GEOCODING_PROVIDER=geoapify`, `GEOAPIFY_API_KEY=...`, `GEOCODING_FALLBACK_PROVIDER=photon`, and the base URL line |
| Address search off                    | `GEOCODING_ENABLED=false`                                                                                          |

## Monthly data update

Streets change slowly; once a month is enough. Search is unavailable for about
a minute during the switch (or answered by Geoapify, if set up). Saving jobs is
never affected. Do not run this while the Next.js app is building.

**Where: VPS as deploy.**

```bash
cd /var/www/team-adwings
photon=(docker compose -p team-adwings-photon -f compose.photon.yaml)

# 1. Build a new index next to the live one. Photon keeps serving meanwhile.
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

# 3. After about 30 seconds, check it and try a search from Step 5.
"${photon[@]}" exec photon curl -fsS http://127.0.0.1:2322/status
```

The status shows the new `import_date`. If the new index does not work, go
back to the old one:

```bash
"${photon[@]}" stop photon
docker run --rm -v team-adwings-photon-data:/photon eclipse-temurin:21-jre-noble \
  bash -c 'rm -rf /photon/photon_data && mv /photon/previous /photon/photon_data'
"${photon[@]}" up -d
```

When a new Photon version comes out, update `PHOTON_VERSION` and
`PHOTON_SHA256` in `docker/photon/photon-import.sh` (the SHA-256 is on the
GitHub release page) and the `.jar` name in `compose.photon.yaml`, then upload
both files again as in Step 2.

## Turning things off

**Where: VPS as deploy.**

- **Stop Photon for a while:** `"${photon[@]}" stop photon`. Start again with
  `"${photon[@]}" up -d`. While it is stopped, search uses Geoapify if
  configured, otherwise it shows "address search is temporarily unavailable".
- **Go back to the public server:** remove the `GEOCODING_BASE_URL` line from
  `.env.docker` and run the workflow again.
- **Remove Photon completely:** first point the app elsewhere as above, then:

  ```bash
  "${photon[@]}" down
  docker volume rm team-adwings-photon-data
  rm compose.photon.yaml photon-import.sh
  ```

## Troubleshooting

| Problem                                                  | What to check                                                                                                             |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Photon keeps restarting                                  | `"${photon[@]}" logs --tail 100`. "photon_data" not found means the move in Step 4 did not run.                           |
| Log shows `OutOfMemoryError`, or the container is killed | Raise `-Xmx512m` and `mem_limit: 1g` together in `compose.photon.yaml` (for example `-Xmx768m` and `1536m`).              |
| Log mentions `vm.max_map_count`                          | Photon's built-in search engine wants a kernel setting. Send me the exact log line before changing kernel settings.       |
| `Permission denied` under `/photon`                      | Run Step 4 again; its last part gives the files to the Photon user.                                                       |
| The web container cannot reach `photon`                  | Photon is on a different network. Compare `docker network ls` with the `name:` under `networks` in `compose.photon.yaml`. |
| Search still fails after Step 7                          | Check the `printenv` output in Step 7. After a failure the app pauses lookups for one minute; wait and try again.         |
| Web log says "geocoding settings are invalid"            | The log names the wrong setting. Fix it in `.env.docker` and run the workflow again.                                      |
| A street search returns an old answer                    | Results are kept for 7 days. A new search text asks the service again.                                                    |

## Sources

- [Photon README and usage guide](https://github.com/komoot/photon), Java 21
  requirement, `import` and `serve` commands, API parameters.
- [Photon 1.3.0 release](https://github.com/komoot/photon/releases/tag/1.3.0),
  `photon-1.3.0.jar` and its SHA-256.
- [GraphHopper Georgia downloads](https://download1.graphhopper.com/public/europe/georgia/),
  Georgia data and MD5 file, rebuilt weekly.
- [Eclipse Temurin image](https://hub.docker.com/_/eclipse-temurin), the
  `21-jre-noble` Java runtime, which includes `curl`.
- [Geoapify forward](https://apidocs.geoapify.com/docs/geocoding/forward-geocoding/)
  and [reverse](https://apidocs.geoapify.com/docs/geocoding/reverse-geocoding/)
  geocoding, [pricing](https://www.geoapify.com/pricing/) and
  [terms](https://www.geoapify.com/term-and-conditions/).
