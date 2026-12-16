# Road routing: run OSRM locally

Local development only. This guide runs our own
[OSRM](https://project-osrm.org/) road-routing server with Georgia data on a
Windows development PC, so paid GPS travel legs get real road routes during
`pnpm dev` and the tests can be checked against a real server. For the
production VPS setup, see [the VPS guide](osrm-routing.md), which also explains
how routing works and which setting the app reads.

It uses the same image, import script, user and server options as the VPS, and
does not touch the VPS.

`compose.osrm.yaml` is not used here. It has no `ports:` section and only joins
the private Docker network, but during development the app runs on the host
with `pnpm dev` and cannot reach that network. Instead, the commands below start
the same image with a port that only your own PC can reach (`127.0.0.1`).

Port `5000`, OSRM's usual port, is taken by Windows itself on many PCs, so the
local copy listens on `127.0.0.1:15000`.

You need Docker Desktop running, about 1.5 GB of free memory while the data is
prepared and about 1 GB of free disk.

**Where: Windows PowerShell**, in the project folder (the folder that contains
`compose.osrm.yaml`).

## 1. Create the data volume

```powershell
docker volume create team-adwings-osrm-data
```

## 2. Prepare the Georgia road data

This downloads about 115 MB and takes one to three minutes. At the end it
prints `New routing data ready in /data/next`.

Geofabrik, the default download, is blocked from some networks (the request
times out). This command uses the OpenStreetMap France mirror, which has the
same Georgia file but no checksum file, so the checksum check is switched off
and HTTPS plus OSRM's own file checks protect the download:

```powershell
docker run --rm --memory 1500m -v team-adwings-osrm-data:/data -v "${PWD}/docker/osrm/osrm-import.sh:/osrm-import.sh:ro" -e OSRM_PBF_URL=https://download.openstreetmap.fr/extracts/asia/georgia-latest.osm.pbf -e OSRM_PBF_CHECKSUM=none ghcr.io/project-osrm/osrm-backend:v26.11.0-debian bash /osrm-import.sh
```

If Geofabrik works from your network, leave out both `-e` settings to download
from Geofabrik with its MD5 check.

If it fails with `bash\r` or `$'\r': command not found`, Git converted the
script to Windows line endings. `.gitattributes` should prevent this; run
`git add --renormalize docker/osrm/osrm-import.sh` or check out the file again,
then retry.

## 3. Move the data into place

```powershell
docker run --rm -v team-adwings-osrm-data:/data ghcr.io/project-osrm/osrm-backend:v26.11.0-debian bash -c 'rm -rf /data/current && mv /data/next /data/current && cat /data/current/SOURCE'
```

## 4. Start OSRM

The same command and options as `compose.osrm.yaml`, plus a port open only to
this PC:

```powershell
docker run -d --name team-adwings-osrm-local --user 10001:10001 --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges:true --memory 512m -p 127.0.0.1:15000:5000 -v team-adwings-osrm-data:/data:ro ghcr.io/project-osrm/osrm-backend:v26.11.0-debian osrm-routed --algorithm mld --threads 2 --disable-feature-dataset ROUTE_STEPS --disable-feature-dataset ROUTE_GEOMETRY --max-viaroute-size 3 --max-trip-size 3 --max-table-size 3 --max-matching-size 3 --max-nearest-size 1 --max-alternatives 0 /data/current/georgia.osrm
```

## 5. Check that it answers

Wait about 10 seconds after starting, then ask for a drive across Tbilisi
(coordinates are longitude,latitude):

```powershell
(Invoke-RestMethod 'http://127.0.0.1:15000/route/v1/driving/44.793074,41.782061;44.79658,41.695777?overview=false&skip_waypoints=true').routes | Select-Object distance, duration
```

Expect a distance of about `12100` meters and a duration of about `900`
seconds. `skip_waypoints=true` is required: the server has street names
switched off to save memory and refuses a request that would need them. If
nothing answers, look at the log with
`docker logs --tail 50 team-adwings-osrm-local`.

## 6. Point the app at it

Add this line to your local `.env`:

```dotenv
ROUTING_OSRM_URL=http://127.0.0.1:15000
```

Restart `pnpm dev` so it reads the setting. The next run of the GPS presence
task gives new travel legs their road route from OSRM. On the payroll review
sheet, a GPS travel card with a route shows **გზის მარშრუტი** and, below the
facts, "© OpenStreetMap · OSRM". Legs whose route request failed are asked
again after an hour.

The local database must have migration `0112_gps_travel_route_provider`
applied (`pnpm db:migrate`), because the app saves which service gave each
route.

## Stopping, starting and removing

```powershell
docker stop team-adwings-osrm-local
```

```powershell
docker start team-adwings-osrm-local
```

To turn routing off again, remove the `ROUTING_OSRM_URL` line from `.env` and
restart `pnpm dev`. To remove OSRM from the PC completely (steps 1 to 3 must
then be repeated to use it again):

```powershell
docker rm -f team-adwings-osrm-local
```

```powershell
docker volume rm team-adwings-osrm-data
```

To update the data later, run steps 2 and 3 again while the server keeps
running, then restart it with `docker restart team-adwings-osrm-local`.
