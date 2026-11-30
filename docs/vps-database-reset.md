# Team Adwings Production Database Reset and Switching Runbook

Use this runbook to reset the production PostgreSQL database (`team_adwings`) to a clean state while keeping the existing database renamed for safe rollback, or to switch which database the production application uses.

See [vps-production-reference.md](vps-production-reference.md) for host layout and environment templates, and [vps-deployment.md](vps-deployment.md) for GPS image releases.

## Important rules before you start

1. **Schedule a brief maintenance window** and pause deployments to `main` (do not push or merge to `main` while running this procedure).
2. **Confirm live host values first.** Run Step 1 before executing any write commands to confirm actual container names, active slot (`blue` or `green`), extensions, and roles.
3. **Never use `NOLOGIN` for `gps_receiver`.** The GPS worker connects directly to PostgreSQL as `gps_receiver` using `GPS_DATABASE_URL` from `.env.gps`. The role must be created with **`LOGIN`** (`CREATE ROLE gps_receiver LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;`). Using `NOLOGIN` blocks the GPS container from connecting.
4. **Roles are cluster-wide, grants are per-database.** Renaming the old database and creating a fresh `team_adwings` database inside the same PostgreSQL volume preserves the `gps_receiver` login and password, but the new database starts with **no grants**. You must reapply the `GRANT` statements after migrations finish.
5. **Keep `.env.docker` and `.env.gps` secrets stable.** Keep `BETTER_AUTH_SECRET` and `GPS_AUTH_SECRET` unchanged across the reset.

---

## Step 1: Connect and run read-only pre-flight checks

SSH into the VPS and switch to the deployment user:

```bash
sudo -iu team-adwings-deploy
cd /var/www/team-adwings
```

Inspect the live deployment state and save reusable helper variables for this shell session:

```bash
readlink -f current
active_slot=$(sed -n 's/^# slot=\(blue\|green\)$/\1/p' .deploy/caddy/Caddyfile)
echo "Active web slot: ${active_slot}"

docker ps -a --filter label=com.docker.compose.project=team-adwings \
  --format 'table {{.Names}}\t{{.Status}}\t{{.Networks}}'
docker ps -a --filter label=com.docker.compose.project=team-adwings-gps \
  --format 'table {{.Names}}\t{{.Status}}\t{{.Ports}}\t{{.Networks}}'

db_id=$(docker ps -q \
  --filter label=com.docker.compose.project=team-adwings \
  --filter label=com.docker.compose.service=db)
echo "DB container ID: ${db_id}"

app=(docker compose -p team-adwings --profile release --profile backups
  --project-directory /var/www/team-adwings
  --env-file /var/www/team-adwings/.env.docker
  --env-file /var/www/team-adwings/current/images.env
  -f /var/www/team-adwings/current/compose.yaml
  -f /var/www/team-adwings/current/compose.vps.yaml
  -f /var/www/team-adwings/current/compose.nginx.yaml)

gps=(docker compose -p team-adwings-gps
  --env-file /var/www/team-adwings/.env.gps
  -f /var/www/team-adwings/compose.gps.yaml
  -f /var/www/team-adwings/compose.gps.database.yaml)
```

Inspect the existing databases, roles, and installed extensions (read-only):

```bash
docker exec -i "$db_id" sh -c \
  'exec psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' <<'SQL'
SELECT current_database(), current_user, version();
SELECT datname, datallowconn FROM pg_database WHERE NOT datistemplate ORDER BY datname;
SELECT rolname, rolcanlogin, rolsuper FROM pg_roles WHERE rolname IN ('team_adwings', 'gps_receiver') ORDER BY rolname;
SELECT extname, extversion FROM pg_extension ORDER BY extname;
SQL
```

Check the output:
- Confirm `active_slot` prints `blue` or `green`.
- Confirm `db_id` is non-empty.
- Note whether `postgis` appears in `pg_extension` (the database image is `postgis/postgis:18-3.7`).
- Confirm `gps_receiver` exists with `rolcanlogin = t`.

---

## Step 2: Take and verify a pre-reset backup

`/var/www/team-adwings/backups` is owned by the `backup` container (`umask 077`), so run `pg_dump` and `pg_restore --list` inside the running `backup` container. It already has PostgreSQL connection variables and `/backups` mounted to `/var/www/team-adwings/backups`:

```bash
backup_id=$(docker ps -q \
  --filter label=com.docker.compose.project=team-adwings \
  --filter label=com.docker.compose.service=backup)
stamp=$(date -u +%Y%m%dT%H%M%SZ)
backup_name="pre-reset-${stamp}.dump"

docker exec "$backup_id" sh -c \
  "umask 077 && pg_dump --format=custom --no-owner --no-acl --file='/backups/${backup_name}' && pg_restore --list '/backups/${backup_name}' >/dev/null && ls -lh '/backups/${backup_name}'"
```

Do not continue if `pg_restore --list` fails or the file size is unexpectedly tiny.

---

## Step 3: Stop application writers (keep PostgreSQL running)

Stop both web slots, the scheduled backup container, and the GPS receiver so nothing writes to `team_adwings` during the rename:

```bash
"${app[@]}" stop blue green backup
"${gps[@]}" stop gps
```

Confirm `db` is still running and the writers are stopped:

```bash
docker ps -a --filter label=com.docker.compose.project=team-adwings \
  --format 'table {{.Names}}\t{{.Status}}'
docker ps -a --filter label=com.docker.compose.project=team-adwings-gps \
  --format 'table {{.Names}}\t{{.Status}}'
```

---

## Step 4: Rename the old database and create a fresh `team_adwings` database

Set a clear backup database name (for example using today's date):

```bash
old_db="team_adwings_old_$(date -u +%Y%m%d)"
echo "Old database will be renamed to: ${old_db}"
```

Connect to the **`postgres` maintenance database** (never `team_adwings`, because PostgreSQL refuses to rename a database that has active sessions), terminate any remaining sessions, rename the old database, disable connections to it so nothing accidentally writes to it, and create the fresh `team_adwings` database:

```bash
docker exec -i "$db_id" sh -c \
  "exec psql -X -v ON_ERROR_STOP=1 -U \"\$POSTGRES_USER\" -d postgres" <<SQL
SELECT pg_terminate_backend(pid)
FROM pg_stat_activity
WHERE datname = 'team_adwings'
  AND pid <> pg_backend_pid();

ALTER DATABASE team_adwings RENAME TO ${old_db};
ALTER DATABASE ${old_db} ALLOW_CONNECTIONS false;

CREATE DATABASE team_adwings OWNER team_adwings;
SQL
```

If `postgis` or other extensions beyond `plpgsql` were listed in Step 1 (on the `postgis/postgis:18-3.7` image these are `postgis`, `postgis_topology`, and `fuzzystrmatch`), enable them on the new `team_adwings` database now:

```bash
docker exec -i "$db_id" sh -c \
  'exec psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d team_adwings' <<'SQL'
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS postgis_topology;
CREATE EXTENSION IF NOT EXISTS fuzzystrmatch;
SQL
```

Note: PostgreSQL 18 provides `uuidv7()` natively, so no UUID extension is required.

---

## Step 5: Run Drizzle migrations on the fresh database

Run the currently deployed migration image against the fresh `team_adwings` database:

```bash
"${app[@]}" run --rm --no-deps migrate
```

Verify that migrations were applied:

```bash
docker exec -i "$db_id" sh -c \
  'exec psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d team_adwings' <<'SQL'
SELECT count(*) AS applied_migrations FROM drizzle.__drizzle_migrations;
SELECT count(*) AS public_tables FROM information_schema.tables WHERE table_schema = 'public';
SQL
```

---

## Step 6: Ensure `gps_receiver` role exists and apply GPS grants

### 6A. Only if `gps_receiver` does NOT exist (for example on a brand-new PostgreSQL cluster)

If Step 1 showed that `gps_receiver` is already present with `rolcanlogin = t`, **skip 6A and go straight to 6B**.

If `gps_receiver` is missing, create it with **`LOGIN`** (never `NOLOGIN`):

```bash
docker exec -i "$db_id" sh -c \
  'exec psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d team_adwings' <<'SQL'
CREATE ROLE gps_receiver LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;
SQL
```

Then set its password interactively (never pass secrets on the command line) so it matches `GPS_DATABASE_URL` in `/var/www/team-adwings/.env.gps`:

```bash
docker exec -it "$db_id" sh -c \
  'exec psql -U "$POSTGRES_USER" -d team_adwings -c "\password gps_receiver"'
```

If `gps_receiver` already exists but was accidentally created with `NOLOGIN`, fix it with:

```sql
ALTER ROLE gps_receiver WITH LOGIN;
```

### 6B. Apply the required table grants to the fresh `team_adwings` database (REQUIRED after every reset)

Grants belong to the database objects, so every fresh `team_adwings` database needs them reapplied after migrations succeed:

```bash
docker exec -i "$db_id" sh -c \
  'exec psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d team_adwings' <<'SQL'
BEGIN;
GRANT CONNECT ON DATABASE team_adwings TO gps_receiver;
GRANT USAGE ON SCHEMA public TO gps_receiver;
GRANT SELECT, UPDATE (last_contact_at)
  ON TABLE public.gps_device TO gps_receiver;
GRANT INSERT, SELECT (device_id, fingerprint)
  ON TABLE public.gps_position TO gps_receiver;
GRANT SELECT, INSERT, UPDATE (received_at, error_code)
  ON TABLE public.gps_device_diagnostic TO gps_receiver;
COMMIT;
SQL
```

Keep employee, account, payroll, job, and audit tables outside `gps_receiver`'s grants.

Verify that the GPS container can connect and read `gps_device`:

```bash
"${gps[@]}" run --rm --no-deps -T gps node --input-type=module - <<'JS'
import pg from 'pg'

const client = new pg.Client({
  connectionString: process.env.GPS_DATABASE_URL,
  connectionTimeoutMillis: 5000,
})
try {
  await client.connect()
  const { rows } = await client.query(
    'SELECT current_user AS role, current_database() AS database, (SELECT count(*)::int FROM public.gps_device) AS device_count',
  )
  console.log(rows[0])
} finally {
  await client.end()
}
JS
```

Expected output: `{ role: 'gps_receiver', database: 'team_adwings', device_count: 0 }`.

---

## Step 7: Bootstrap the first owner or admin account

Run **one** of the bootstrap scripts below inside the deployed `migrate` container to create the first privileged account. Replace the `--code` (login username), `--name` (display name), and optional `--email` with your real production values.

Option A - Bootstrap an **owner** account:

```bash
"${app[@]}" run --rm --no-deps migrate \
  pnpm exec tsx scripts/bootstrap-owner.ts \
  --code owner --name 'Lado'
```

Option B - Bootstrap an **admin** account instead:

```bash
"${app[@]}" run --rm --no-deps migrate \
  pnpm exec tsx scripts/bootstrap-admin.ts \
  --code admin --name 'Lado'
```

You can also pass `--email 'name@example.com'` to either script if you want to record a contact email.

Save the printed one-time activation code privately. It is displayed only once and expires automatically. Both scripts refuse to run once any privileged account (`owner` or `admin`) already exists; create all subsequent accounts through the authenticated admin UI after activating this first account.

If you ever need to reissue an activation or password-reset code for an existing owner or admin account from the VPS, pass `--recover --reason '...'` to the matching script:

```bash
# Example for admin recovery (or use scripts/bootstrap-owner.ts for an owner account)
"${app[@]}" run --rm --no-deps migrate \
  pnpm exec tsx scripts/bootstrap-admin.ts \
  --code admin --recover --reason 'Initial activation code expired'
```

---

## Step 8: Start the production services and verify

Start only the active web slot (from Step 1), plus `edge`, `backup`, and `gps`:

```bash
"${app[@]}" up -d --no-deps --no-recreate "$active_slot" edge backup
"${gps[@]}" up -d --no-build --no-deps gps
```

Run post-reset checks:

```bash
curl -fsS -H 'X-Real-IP: 127.0.0.1' http://127.0.0.1:3006/api/health
curl -fsS https://team.adwings.ge/api/health
"${gps[@]}" ps gps
```

Then complete the initial production setup in the browser:
1. Open `https://team.adwings.ge/auth/register` and activate the bootstrapped owner or admin account using the one-time code from Step 7.
2. Configure company settings: company work schedule, leave/day-off settings, and payroll settings (if enabled).
3. Register each live GPS tracker under `https://team.adwings.ge/manage/gps`, then check `"${gps[@]}" logs --since 5m -f gps` to confirm authenticated `0102` and valid `0200` location reports arrive.
4. Create real employee accounts through the authenticated admin UI.
5. Copy the pre-reset backup (`backups/pre-reset-*.dump`) off the VPS if you want an archive before deleting old test data.

---

## How to rollback or switch databases for the production app

There are two ways to change which database the production app uses. **Method A is strongly recommended for rollback** because it requires no `.env` changes and preserves all existing grants.

### Method A (Recommended for rollback): Swap database names in PostgreSQL

Use this to switch back to the renamed database (`team_adwings_old_YYYYMMDD`) without editing `.env.docker` or `.env.gps`.

```bash
sudo -iu team-adwings-deploy
cd /var/www/team-adwings

active_slot=$(sed -n 's/^# slot=\(blue\|green\)$/\1/p' .deploy/caddy/Caddyfile)
db_id=$(docker ps -q \
  --filter label=com.docker.compose.project=team-adwings \
  --filter label=com.docker.compose.service=db)

app=(docker compose -p team-adwings --profile release --profile backups
  --project-directory /var/www/team-adwings
  --env-file /var/www/team-adwings/.env.docker
  --env-file /var/www/team-adwings/current/images.env
  -f /var/www/team-adwings/current/compose.yaml
  -f /var/www/team-adwings/current/compose.vps.yaml
  -f /var/www/team-adwings/current/compose.nginx.yaml)

gps=(docker compose -p team-adwings-gps
  --env-file /var/www/team-adwings/.env.gps
  -f /var/www/team-adwings/compose.gps.yaml
  -f /var/www/team-adwings/compose.gps.database.yaml)

# 1. Stop writers
"${app[@]}" stop blue green backup
"${gps[@]}" stop gps

# 2. Replace with the exact old database name from Step 4
old_db="team_adwings_old_YYYYMMDD"
failed_db="team_adwings_failed_$(date -u +%Y%m%dT%H%M%SZ)"

# 3. Swap names back and re-enable connections
docker exec -i "$db_id" sh -c \
  "exec psql -X -v ON_ERROR_STOP=1 -U \"\$POSTGRES_USER\" -d postgres" <<SQL
SELECT pg_terminate_backend(pid)
FROM pg_stat_activity
WHERE datname IN ('team_adwings', '${old_db}')
  AND pid <> pg_backend_pid();

ALTER DATABASE team_adwings RENAME TO ${failed_db};
ALTER DATABASE ${failed_db} ALLOW_CONNECTIONS false;

ALTER DATABASE ${old_db} RENAME TO team_adwings;
ALTER DATABASE team_adwings ALLOW_CONNECTIONS true;
SQL

# 4. Restart services (original database already has all original GPS grants)
"${app[@]}" up -d --no-deps --no-recreate "$active_slot" edge backup
"${gps[@]}" up -d --no-build --no-deps gps
curl -fsS https://team.adwings.ge/api/health
```

### Method B: Point the production app to a differently named database via environment files

Use this only if you intentionally want the production app to connect to a database with a different name (for example `team_adwings_v2`) without renaming it to `team_adwings`.

Important behaviors in this repository's Compose files:
- `compose.vps.yaml` builds `DATABASE_URL` for `blue`, `green`, and `migrate` from `POSTGRES_DB` in `/var/www/team-adwings/.env.docker`.
- `compose.yaml` sets `PGDATABASE` for `backup` and the `db` container healthcheck (`pg_isready -d "$POSTGRES_DB"`) from `POSTGRES_DB` in `.env.docker`.
- `compose.gps.yaml` reads `GPS_DATABASE_URL` from `/var/www/team-adwings/.env.gps`, which contains the database name at the end of the URL (for example `.../team_adwings`).
- Changing `POSTGRES_DB` in `.env.docker` does **not** automatically create or rename a database inside an already-initialized PostgreSQL data volume. The target database must already exist, allow connections, have migrations applied, and have `gps_receiver` grants applied.

Steps to point production to another existing database name:

1. Ensure the target database exists and accepts connections:
   ```sql
   ALTER DATABASE your_target_db ALLOW_CONNECTIONS true;
   ```
2. Ensure `gps_receiver` has `GRANT CONNECT ON DATABASE your_target_db TO gps_receiver;` plus the `USAGE` and table grants from Step 6B inside `your_target_db`.
3. Update `POSTGRES_DB=your_target_db` in `/var/www/team-adwings/.env.docker`.
4. Update the database name at the end of `GPS_DATABASE_URL` in `/var/www/team-adwings/.env.gps`.
5. Force-recreate the active web slot, `backup`, and `gps` so containers reload the new environment variables (a plain `restart` does not reload `.env` changes):
   ```bash
   "${app[@]}" up -d --no-deps --force-recreate "$active_slot" backup
   "${gps[@]}" up -d --no-build --no-deps --force-recreate gps
   ```
6. Verify health and GPS connection:
   ```bash
   curl -fsS https://team.adwings.ge/api/health
   "${gps[@]}" logs --since 2m gps
   ```

---

## Later cleanup: Removing the old renamed database

After production has been running cleanly for several days and you have verified scheduled backups (and copied an off-VPS archive if needed), you can permanently drop the old renamed database:

```bash
docker exec -i "$db_id" sh -c \
  'exec psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d postgres' <<'SQL'
-- Replace with the exact old database name
DROP DATABASE team_adwings_old_YYYYMMDD;
SQL
```

---

## Things to remember after a reset

- **Active user sessions:** Existing browser sessions will stop working after the reset and users will be redirected to sign in again.
- **GPS raw journal:** The `team-adwings-gps_gps_data` volume (`/data/journal.jsonl`) is separate from PostgreSQL and is not cleared by a database reset. That is safe to leave intact.
- **Backups directory:** Old dumps in `/var/www/team-adwings/backups/` remain until the backup worker prunes files older than `BACKUP_RETENTION_DAYS` (7 days). Manual `pre-reset-*.dump` files are not automatically deleted by `docker/backup.sh` because the retention rule matches `database-*.dump`; remove them manually when no longer needed.
