# Address search: run Photon locally

Local development only. This guide runs our own [Photon](https://github.com/komoot/photon)
address-search server with Georgia data on a Windows development PC, so you can
test jobs map street search with `pnpm dev`. For the production VPS setup, see
[the VPS guide](photon-geocoder.md), which also explains how address search
works and which settings the app reads.

It uses the same image, import script, user and memory settings as the VPS,
and does not touch the VPS.

`compose.photon.yaml` is not used here. It has no `ports:` section and only
joins the private Docker network, but during development the app runs on the
host with `pnpm dev` and cannot reach that network. Instead, the commands below
start the same image with a port that only your own PC can reach
(`127.0.0.1`).

You need Docker Desktop running, about 1 GB of free memory while the index is
built and about 300 MB of free disk.

**Where: Windows PowerShell**, in the project folder (the folder that contains
`compose.photon.yaml`).

## 1. Create the data volume

```powershell
docker volume create team-adwings-photon-data
```

## 2. Build the Georgia index

This downloads about 125 MB, checks the file fingerprints and takes a few
minutes. At the end it prints `New index ready in /photon/next/photon_data`.
If a fingerprint check says `FAILED`, stop: the download was damaged or
changed.

```powershell
docker run --rm -v team-adwings-photon-data:/photon -v "${PWD}/docker/photon/photon-import.sh:/photon-import.sh:ro" eclipse-temurin:21-jre-noble bash /photon-import.sh
```

If it fails with `bash\r` or `$'\r': command not found`, Git converted the
script to Windows line endings. `.gitattributes` should prevent this; run
`git add --renormalize docker/photon/photon-import.sh` or check out the file
again, then retry.

## 3. Move the index into place

```powershell
docker run --rm -v team-adwings-photon-data:/photon eclipse-temurin:21-jre-noble bash -c 'mv /photon/next/photon_data /photon/photon_data && ls -la /photon'
```

## 4. Start Photon

The same command as `compose.photon.yaml`, plus a port open only to this PC:

```powershell
docker run -d --name team-adwings-photon-local --user 10001:10001 -w /photon -p 127.0.0.1:2322:2322 --memory 1g -v team-adwings-photon-data:/photon eclipse-temurin:21-jre-noble java -Xmx512m -jar /photon/photon-1.3.0.jar serve -data-dir /photon -listen-ip 0.0.0.0 -listen-port 2322
```

## 5. Check that it answers

Wait about 30 seconds after starting, then:

```powershell
Invoke-RestMethod http://127.0.0.1:2322/status
```

Expect `status` `Ok` and `version` `1.3.0`. Try a street in Georgian and in
English:

```powershell
(Invoke-RestMethod http://127.0.0.1:2322/api -Body @{ q = 'რუსთაველის გამზირი'; lang = 'default'; limit = 3 }).features.properties | Select-Object name, city, countrycode
```

```powershell
(Invoke-RestMethod http://127.0.0.1:2322/api -Body @{ q = 'Rustaveli Avenue'; lang = 'en'; limit = 3 }).features.properties | Select-Object name, city, countrycode
```

Each should list streets in Tbilisi with `countrycode` `GE`. If nothing comes
back, look at the log with `docker logs --tail 100 team-adwings-photon-local`.

## 6. Point the app at it

Add this line to your local `.env`:

```dotenv
GEOCODING_BASE_URL=http://127.0.0.1:2322
```

Restart `pnpm dev` so it reads the setting. Open the jobs map, search for a
street such as `რუსთაველი`, and check that results appear with
"OpenStreetMap · Photon" at the bottom. Saved search results are stored per
server address, so old answers from the public server do not hide the test.
After a failed lookup the app pauses for one minute before asking again.

## Stopping, starting and removing

```powershell
docker stop team-adwings-photon-local
```

```powershell
docker start team-adwings-photon-local
```

To go back to the public server, remove the `GEOCODING_BASE_URL` line from
`.env` and restart `pnpm dev`. To remove Photon from the PC completely (steps
1 to 3 must then be repeated to use it again):

```powershell
docker rm -f team-adwings-photon-local
```

```powershell
docker volume rm team-adwings-photon-data
```

To update the data later, stop the container, run steps 2 and 3 again with
`rm -rf /photon/photon_data && ` added at the start of the step 3 command, and
start the container.
