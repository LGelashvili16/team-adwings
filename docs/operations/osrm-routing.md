# Road routing: our own OSRM, with Geoapify as backup

Status: **live in production since 2026-12-17.** This guide sets up our own
[OSRM](https://project-osrm.org/) road-routing server on the VPS with Georgia
data only. Paid GPS travel then gets road distances and drive times from our
own server, with no API key and no daily limit. Follow the steps in order.
Each step says **where** to run it.

To run OSRM on a development PC first, follow
[the local setup guide](osrm-routing-local.md).

## Why

Paid GPS travel ([GPS travel pay](../gps/gps-travel-pay-tasks.md)) plans each drive
from a road route. Until now the only routing service was Geoapify, which
shares its free daily limit with the address search backup. Without a route,
payroll falls back to the straight line times 130% at 65 km/h in Tbilisi and
100 km/h outside, which is wrong on mountain roads.

## How it works

Only the GPS presence task on the web server asks for routes, never the
browser. The code is in `src/server/integrations/`:

| File                         | Purpose                                                            |
| ---------------------------- | ------------------------------------------------------------------ |
| `routing.server.ts`          | Decides which services to ask and in which order.                  |
| `routing-osrm.server.ts`     | Talks to our OSRM server.                                          |
| `routing-geoapify.server.ts` | Talks to Geoapify, with the address search's key.                  |
| `geocoding-http.server.ts`   | Shared request limits: 8 second timeout, size limit, safe errors. |

For each new travel leg the task first reuses the route of an earlier leg
between the same two places (within about 50 m). Otherwise it asks **OSRM**,
and only if OSRM gives no answer (down, timeout, no road found) it asks
**Geoapify**. If neither answers, payroll uses the straight line and the
speeds, and the leg is asked again an hour later. The database stores which
service answered (`gps_travel_leg.route_provider`), and the payroll review card
shows it with the OpenStreetMap credit, for example
"გზის მარშრუტი: © OpenStreetMap · OSRM".

Setting, read by the web containers:

| Setting            | Values              | Default | Meaning                                                    |
| ------------------ | ------------------- | ------- | ---------------------------------------------------------- |
| `ROUTING_OSRM_URL` | OSRM address, empty | empty   | Our OSRM is `http://osrm:5000`. Empty keeps OSRM off.      |
| `GEOAPIFY_API_KEY` | private key         | empty   | Already set in production; used when OSRM does not answer. |

An invalid `ROUTING_OSRM_URL` turns OSRM off and the web container log says
`ROUTING_OSRM_URL is invalid`. Routing then works as before.

OSRM's drive times, like Geoapify's, assume roads without traffic, so they are
often shorter than real city drives. Decisions 11 and 12 of the travel task list keep
them as they are.

## Memory, CPU and disk

Measured on the real Georgia data (December 2026):

| Item                      | Value                                                                       |
| ------------------------- | --------------------------------------------------------------------------- |
| Download                  | About 115 MB of map data and a 390 MB program image                         |
| Routing data on disk      | About 310 MB, plus 310 MB more while a monthly update keeps the old copy   |
| Memory while running      | About 190 MB. Hard limit: 512 MB (`mem_limit`)                              |
| CPU while idle            | 0%. Limited to 1 of the 2 CPU cores                                         |
| Answer time               | 2 to 25 milliseconds per route                                              |
| One-time data preparation | About 2 minutes and 1.16 GB of memory at its peak (2 threads)               |

Preparation runs with 2 threads, the VPS's core count. It needs 1.16 GB at its
peak and was killed for lack of memory under a 1 GB cap, so the commands below
cap it at 1.5 GB: enough for the job, and it can never take more than that from
the other containers. The VPS has 3.7 GB of memory. On 2026-12-16 the
containers used about 0.7 GB (the web slots, Photon, the GPS receiver,
PostgreSQL and Caddy); Step 1 checks what the whole VPS has left. Serving
routes afterwards needs only about 190 MB. **Do not prepare the data while the Next.js app is building**, because
both need memory at the same time. Serving routes during a build is fine.

## Where commands run

You will use three places. Each step names one of them.

- **Windows PowerShell**: on your PC, in the project folder
  `C:\Users\Ryzen\Desktop\team-adwings`.
- **VPS as lado**: after `ssh lado@<vps>`. The prompt looks like
  `lado@adwings:~$`.
- **VPS as deploy**: after switching with `sudo -iu team-adwings-deploy`. The
  prompt shows `team-adwings-deploy@...`. Run `cd /var/www/team-adwings` first.

Only two small text files go from your PC to the VPS (Step 2). The VPS
downloads the map and prepares the routing data itself, so nothing large is
uploaded. If the VPS cannot prepare the data, Plan B below prepares it on your
PC and copies the result.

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
# Memory and free disk space. Expect at least 1.6 GB of memory "available"
# for preparing the data, and at least 1.5 GB of free disk.
free -h
df -h /var/lib/docker

# The private network the web app uses. Expect: team-adwings_backend
docker network ls --filter name=team-adwings --format '{{.Name}}'

# Can the VPS download the program and the map? Expect 401 for the first
# (the registry asks for a sign-in token, which docker gets by itself) and
# 200 for the other two.
curl -sS -o /dev/null -w '%{http_code}\n' https://ghcr.io/v2/
curl -sS -o /dev/null -w '%{http_code}\n' --max-time 20 -I https://download.geofabrik.de/europe/georgia-latest.osm.pbf
curl -sS -o /dev/null -w '%{http_code}\n' --max-time 20 -I https://download.openstreetmap.fr/extracts/asia/georgia-latest.osm.pbf

# Nothing named osrm exists yet. Both should print nothing.
docker ps -a --filter name=osrm --format '{{.Names}}'
docker volume ls --filter name=osrm --format '{{.Name}}'
```

Send me the output if the network name differs, if less than 1.6 GB is
available, or if the registry check does not print `401`. If only the
Geofabrik check fails (it times out from some networks), use the mirror as
shown in Step 4.

Type `exit` twice to leave the VPS.

## Step 2: upload the two OSRM files

The repository contains both files:

- `compose.osrm.yaml`: runs the OSRM server.
- `docker/osrm/osrm-import.sh`: downloads the Georgia map, checks its
  fingerprint, and prepares the routing data.

**Where: Windows PowerShell.** Make sure you are on the branch with these
files, then upload them to your home folder on the VPS:

```powershell
cd C:\Users\Ryzen\Desktop\team-adwings
$vps = Read-Host 'VPS hostname or IP'
scp compose.osrm.yaml docker/osrm/osrm-import.sh "lado@${vps}:/home/lado/"
ssh "lado@$vps"
```

**Where: VPS as lado.** Copy them into the deployment folder with the right
owner, then switch to the deploy user:

```bash
sudo install -o team-adwings-deploy -g "$(id -gn team-adwings-deploy)" -m 0640 \
  /home/lado/compose.osrm.yaml /home/lado/osrm-import.sh \
  /var/www/team-adwings/ &&
  rm /home/lado/compose.osrm.yaml /home/lado/osrm-import.sh &&
  sudo -iu team-adwings-deploy
```

## Step 3: download the program and create the data volume

**Where: VPS as deploy.**

```bash
cd /var/www/team-adwings
docker pull ghcr.io/project-osrm/osrm-backend:v26.11.0-debian
docker volume create team-adwings-osrm-data
```

## Step 4: prepare the routing data

**Where: VPS as deploy.** Make sure the Next.js app is not building right now.
This runs inside a temporary container that is deleted afterwards, so nothing
is installed on the VPS itself. It is capped at 1.5 GB of memory and takes
about two minutes.

```bash
cd /var/www/team-adwings
docker run --rm --memory 1500m --memory-swap 1500m \
  -v team-adwings-osrm-data:/data \
  -v "$PWD/osrm-import.sh:/osrm-import.sh:ro" \
  ghcr.io/project-osrm/osrm-backend:v26.11.0-debian bash /osrm-import.sh
```

If Step 1 showed that Geofabrik cannot be reached, use the OpenStreetMap France
mirror instead. It publishes no checksum file, so the check is switched off and
HTTPS plus OSRM's own file checks protect the download:

```bash
docker run --rm --memory 1500m --memory-swap 1500m \
  -v team-adwings-osrm-data:/data \
  -v "$PWD/osrm-import.sh:/osrm-import.sh:ro" \
  -e OSRM_PBF_URL=https://download.openstreetmap.fr/extracts/asia/georgia-latest.osm.pbf \
  -e OSRM_PBF_CHECKSUM=none \
  ghcr.io/project-osrm/osrm-backend:v26.11.0-debian bash /osrm-import.sh
```

What to expect: with Geofabrik, a line ending in `OK` (the fingerprint check),
then many `[info]` lines, and at the end `New routing data ready in /data/next`.
If the fingerprint check says `FAILED`, stop: the download was damaged or
changed. If the run ends with `Killed`, it ran out of memory: see
Troubleshooting.

Move the new data into place (first install only):

```bash
docker run --rm -v team-adwings-osrm-data:/data \
  ghcr.io/project-osrm/osrm-backend:v26.11.0-debian \
  bash -c 'mv /data/next /data/current && cat /data/current/SOURCE && ls -la /data'
```

`SOURCE` shows where the map came from and when it was prepared.

## Step 5: start OSRM and test it

**Where: VPS as deploy.**

```bash
cd /var/www/team-adwings
osrm=(docker compose -p team-adwings-osrm -f compose.osrm.yaml)
"${osrm[@]}" config --quiet
"${osrm[@]}" up -d
```

The first line saves the long command in a short name, `osrm`. If you log out,
run that line again before using `"${osrm[@]}"`.

Wait about a minute, then check it:

```bash
"${osrm[@]}" ps
docker stats --no-stream team-adwings-osrm-osrm-1
```

`ps` should show `healthy` (it says `starting` for up to a minute). The health
check asks OSRM for a short drive in Tbilisi every 30 seconds. Memory should be
about 200 MB out of 512 MB.

The OSRM image has no `curl`, so test real routes from the web container. This
also proves the web app can reach OSRM over the private network. Coordinates
are longitude,latitude:

```bash
slot=$(sed -n 's/^# slot=//p' .deploy/caddy/Caddyfile)
# Tbilisi, north to the centre. Expect about 12 km and 15 minutes.
docker exec "team-adwings-$slot-1" node -e \
  "fetch('http://osrm:5000/route/v1/driving/44.793074,41.782061;44.79658,41.695777?overview=false&skip_waypoints=true').then(r=>r.json()).then(b=>console.log(b.code,(b.routes[0].distance/1000).toFixed(1)+' km',Math.round(b.routes[0].duration/60)+' min'))"
# Tbilisi to Batumi. Expect about 348 km and 4 hours 40 minutes.
docker exec "team-adwings-$slot-1" node -e \
  "fetch('http://osrm:5000/route/v1/driving/44.793074,41.782061;41.6367,41.6417?overview=false&skip_waypoints=true').then(r=>r.json()).then(b=>console.log(b.code,(b.routes[0].distance/1000).toFixed(1)+' km',Math.round(b.routes[0].duration/60)+' min'))"
```

Each should print `Ok` with a distance and time. OSRM is now running, but the
app does not use it yet.

## Step 6: point the app at OSRM

**Where: VPS as deploy.** Add the setting to the private `.env.docker`. This
command adds the line only if it is not there already:

```bash
cd /var/www/team-adwings
grep -q '^ROUTING_OSRM_URL=' .env.docker ||
  echo 'ROUTING_OSRM_URL=http://osrm:5000' >> .env.docker
grep '^ROUTING_OSRM_URL' .env.docker
stat -c '%a %U' .env.docker
```

Expect `ROUTING_OSRM_URL=http://osrm:5000` and `600 team-adwings-deploy`. The
web containers read this file only when a release starts them, so the next step
deploys.

## Step 7: deploy the code

The code change is safe without Step 6: with no `ROUTING_OSRM_URL`, routing
uses Geoapify exactly as before. The release also applies migration
`0112_gps_travel_route_provider`, which marks every route saved so far as a
Geoapify route.

**Where: Windows PowerShell or GitHub.** Merge this change into `main` (through
a pull request as usual). **Team Adwings production deployment** starts
automatically. Wait until it finishes.

**Where: VPS as deploy.** Check that the new web container has the setting:

```bash
cd /var/www/team-adwings
slot=$(sed -n 's/^# slot=//p' .deploy/caddy/Caddyfile)
docker exec "team-adwings-$slot-1" printenv ROUTING_OSRM_URL
```

Expect `http://osrm:5000`. After the next trips of a job vehicle (the GPS task
runs every minute), count which service gave the routes:

```bash
docker exec team-adwings-db-1 sh -c \
  'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -p "${PGPORT:-5433}" -c "select route_provider, count(*) from gps_travel_leg group by 1 order by 1"'
```

New legs should show `osrm`. Older ones stay `geoapify`, and legs without any
route show an empty provider.

**Where: browser.** Open the payroll review on `https://team.adwings.ge`, find
a **GPS გზა** item from after the release, and check that it shows
**გზის მარშრუტი** with "© OpenStreetMap · OSRM" below the facts.

## Plan B: prepare the data on your PC and copy it

Use this only if Step 4 runs out of memory on the VPS.

**Where: Windows PowerShell.** Follow steps 1 to 3 of
[the local setup guide](osrm-routing-local.md), then pack the prepared data
into one file (about 120 MB):

```powershell
docker run --rm -v team-adwings-osrm-data:/data -v "${PWD}:/out" ghcr.io/project-osrm/osrm-backend:v26.11.0-debian tar czf /out/osrm-data.tgz -C /data current
$vps = Read-Host 'VPS hostname or IP'
scp osrm-data.tgz "lado@${vps}:/home/lado/"
Remove-Item osrm-data.tgz
```

**Where: VPS as lado.** Hand the file to the deploy user:

```bash
sudo install -o team-adwings-deploy -m 0640 /home/lado/osrm-data.tgz /var/www/team-adwings/ &&
  rm /home/lado/osrm-data.tgz && sudo -iu team-adwings-deploy
```

**Where: VPS as deploy.** Unpack it into the volume (Step 3 first, if not done),
give it to the OSRM user, and continue with Step 5:

```bash
cd /var/www/team-adwings
docker run --rm -v team-adwings-osrm-data:/data -v "$PWD/osrm-data.tgz:/in/osrm-data.tgz:ro" \
  ghcr.io/project-osrm/osrm-backend:v26.11.0-debian \
  bash -c 'tar xzf /in/osrm-data.tgz -C /data && chown -R 10001:10001 /data && cat /data/current/SOURCE'
rm osrm-data.tgz
```

## Update of 2026-12-17: route lines for business trips

The business trip map draws the road line between its points, so `compose.osrm.yaml` no longer
switches off OSRM's route geometry (`ROUTE_GEOMETRY`). Turn-by-turn steps stay off. The prepared
data already contains the geometry, so nothing has to be prepared again; the server only needs the
new file and a restart. Memory grows by a few megabytes, still far below the 512 MB limit.

**Where: Windows PowerShell, then VPS as lado.** Upload the new `compose.osrm.yaml` as in step 2
(only that file), then copy it into the deployment folder:

```bash
sudo install -o team-adwings-deploy -g "$(id -gn team-adwings-deploy)" -m 0640 \
  /home/lado/compose.osrm.yaml /var/www/team-adwings/ &&
  rm /home/lado/compose.osrm.yaml &&
  sudo -iu team-adwings-deploy
```

**Where: VPS as deploy.** Restart OSRM with the new settings and check that a route now has a line:

```bash
cd /var/www/team-adwings
osrm=(docker compose -p team-adwings-osrm -f compose.osrm.yaml)
"${osrm[@]}" config --quiet
"${osrm[@]}" up -d
slot=$(sed -n 's/^# slot=//p' .deploy/caddy/Caddyfile)
# Expect Ok and a few hundred line points.
docker exec "team-adwings-$slot-1" node -e \
  "fetch('http://osrm:5000/route/v1/driving/44.793074,41.782061;41.6367,41.6417?overview=simplified&geometries=geojson&skip_waypoints=true').then(r=>r.json()).then(b=>console.log(b.code,b.routes[0].geometry.coordinates.length+' points'))"
```

During the few seconds OSRM restarts, saving a trip uses Geoapify. Until this restart the trip map
still works: OSRM refuses the line, the map asks Geoapify for it, and without Geoapify it draws a
dashed straight line with OSRM's distance and time.

## Monthly data update

Roads change slowly; once a month is enough. Routing is unavailable for a few
seconds during the switch; legs asked in that moment use Geoapify. Payroll is
never affected. Do not run this while the Next.js app is building.

**Where: VPS as deploy.**

```bash
cd /var/www/team-adwings
osrm=(docker compose -p team-adwings-osrm -f compose.osrm.yaml)

# 1. Prepare new data next to the live data. OSRM keeps serving meanwhile.
#    Add the two -e lines from Step 4 if Geofabrik cannot be reached.
docker run --rm --memory 1500m --memory-swap 1500m \
  -v team-adwings-osrm-data:/data \
  -v "$PWD/osrm-import.sh:/osrm-import.sh:ro" \
  ghcr.io/project-osrm/osrm-backend:v26.11.0-debian bash /osrm-import.sh

# 2. Stop OSRM, keep the old data as "previous", switch to the new data.
"${osrm[@]}" stop osrm
docker run --rm -v team-adwings-osrm-data:/data ghcr.io/project-osrm/osrm-backend:v26.11.0-debian \
  bash -c 'rm -rf /data/previous && mv /data/current /data/previous && mv /data/next /data/current'
"${osrm[@]}" up -d

# 3. After about a minute, check it and try a route from Step 5.
"${osrm[@]}" ps
```

If the new data does not work, go back to the old one:

```bash
"${osrm[@]}" stop osrm
docker run --rm -v team-adwings-osrm-data:/data ghcr.io/project-osrm/osrm-backend:v26.11.0-debian \
  bash -c 'rm -rf /data/current && mv /data/previous /data/current'
"${osrm[@]}" up -d
```

When a new OSRM version comes out, change the image tag in
`compose.osrm.yaml`, in this guide and in the local guide, test it locally,
upload `compose.osrm.yaml` again as in Step 2, and prepare the data again with
the new version: data prepared by one OSRM version is not guaranteed to work
with another.

## Turning things off

**Where: VPS as deploy.**

- **Stop OSRM for a while:** `"${osrm[@]}" stop osrm`. Start again with
  `"${osrm[@]}" up -d`. While it is stopped, routes come from Geoapify.
- **Stop using OSRM:** remove the `ROUTING_OSRM_URL` line from `.env.docker`,
  then restart the web app: open the repository's **Actions** tab, choose
  **Team Adwings production deployment**, click **Run workflow**, choose
  `main`, and run it.
- **Remove OSRM completely:** first stop using it as above, then:

  ```bash
  "${osrm[@]}" down
  docker volume rm team-adwings-osrm-data
  rm compose.osrm.yaml osrm-import.sh
  ```

## Troubleshooting

| Problem                                               | What to check                                                                                                                                           |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| OSRM keeps restarting and the log is empty            | A `--max-*-size` value in `compose.osrm.yaml` is below 3; OSRM exits without a message then. Keep the file as in the repository.                       |
| OSRM keeps restarting and the log mentions `.osrm`    | `"${osrm[@]}" logs --tail 50`. A missing file means the move in Step 4 did not run.                                                                     |
| A route answer says `DisabledDataset`                 | The request lacks `skip_waypoints=true`. The app always sends it; add it to manual test requests.                                                       |
| Step 4 ends with `Killed`                             | It ran out of memory (it needs about 1.2 GB). Wait until no build is running and retry, or use Plan B.                                                |
| Step 4 says `The download is only ... bytes`          | The download address returned an error page. Check the address, or use the mirror from Step 4.                                                          |
| `Permission denied` under `/data`                     | Run Step 4 again; its last part gives the files to the OSRM user.                                                                                       |
| The web container cannot reach `osrm`                 | OSRM is on a different network. Compare `docker network ls` with the `name:` under `networks` in `compose.osrm.yaml`.                                  |
| New legs still show `geoapify` after Step 7           | Check the `printenv` output in Step 7 and the web log for `ROUTING_OSRM_URL is invalid`. A leg between the same places as an older leg reuses its route. |

## Sources

- [OSRM backend README](https://github.com/Project-OSRM/osrm-backend), Docker
  usage, `osrm-extract`, `osrm-partition`, `osrm-customize` and
  `osrm-routed --algorithm mld`.
- [OSRM HTTP API](https://project-osrm.org/docs/v5.24.0/api/), the `route`
  service, `overview`, `skip_waypoints` and the `distance` and `duration`
  fields.
- [OSRM container images](https://github.com/Project-OSRM/osrm-backend/pkgs/container/osrm-backend),
  tag `v26.11.0-debian`.
- [Geofabrik Georgia extract](https://download.geofabrik.de/europe/georgia.html)
  and its MD5 file; [OpenStreetMap France extracts](https://download.openstreetmap.fr/extracts/asia/)
  as the mirror.
- [OpenStreetMap copyright and attribution](https://www.openstreetmap.org/copyright).
