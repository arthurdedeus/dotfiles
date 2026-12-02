---
name: setting-up-customer-analytics-devbox
description: Gives a seeded PostHog devbox for testing Customer analytics by cloning the `ca-golden` box, then hands over the Coder URL of the Accounts page. Also builds and refreshes `ca-golden` itself. Use when asked to set up, seed, clone, or validate a Customer analytics devbox, or to refresh the golden box. Covers the clone, branch migrations, Hedgebox demo data, accounts, roles, notes, feature flags, and which steps run in parallel.
---

# Setting up a Customer analytics devbox

Read `setting-up-devbox` for access and Coder basics. This skill covers the order, the parallel steps, and the known failures.

Every Customer analytics box is a clone of `ca-golden`, a box on `master` that is already migrated and seeded.
Cloning skips migrations, demo data, the accounts seed, and the flag sync.
Build from scratch only to create or rebuild `ca-golden` itself.

The result:

- team 1 (Hedgebox) with events, persons, and account groups at group type index `0`
- Customer analytics accounts, role assignments, and notes
- every `customer-analytics-*` flag active
- the Accounts page rendering at its Coder URL

## Checklist

```text
Clone (default):
- [ ] C1. ca-golden exists, runs, and has its stack stopped
- [ ] C2. Clone it under a new label
- [ ] C3. Check out the branch and apply its migrations
- [ ] C4. Start Docker services and the stack
- [ ] V.  Validate the data
- [ ] U.  Hand over the Coder URL

Build or refresh ca-golden (only when C1 says so):
- [ ] G0. GH_TOKEN secret exists
- [ ] G1. Create the box
- [ ] G2. Migrations (two processes in parallel)
- [ ] G3. Stack up, in parallel with demo data
- [ ] G4. Accounts seed and flag sync, in parallel
- [ ] V.  Validate the data
- [ ] G5. Stop the stack and Docker services
```

## Run commands on the box

A login shell on the box has no toolchain, so wrap every command in flox.
Base64 avoids quoting trouble through `devbox:exec`:

```bash
bx() {
  local b64; b64=$(printf '%s' "$1" | base64)
  hogli devbox:exec -n <label> -- bash -lc "cd ~/posthog && echo $b64 | base64 -d > /tmp/bx.sh && flox activate -- bash /tmp/bx.sh"
}
```

`devbox:exec` prints output only when the command exits.
Run any step over a few minutes as `nohup ... > ~/ca-<step>.log 2>&1 &`, then poll the log.
The first `flox activate` on a new box installs Python packages and builds tools, which takes about 3 minutes.

## C1. Check ca-golden

```bash
coder list --output json | jq -r '.[] | select(.name == "devbox-<coder-user>-ca-golden") | .latest_build.status'
```

- No such box: build it with the G steps first.
- `stopped`: run `hogli devbox:start -n ca-golden`. A clone needs a running source.
- Its `master` is more than a week old: refresh it with G2 and G5 first, so the clone needs fewer migrations.

A clone copies the stack's state mid-write unless the stack is down. `hogli down` stops only phrocs and leaves Docker running, so stop both:

```bash
bx './bin/hogli down; ./bin/hogli docker:services:down; docker ps -q | wc -l'
```

Expect `0` running containers.

## C2. Clone ca-golden

From a worktree, so the box is tied to it:

```bash
hogli devbox:worktree --clone-from ca-golden -y
```

Without a worktree:

```bash
hogli devbox:clone -n ca-golden --as <label> -y
```

- The clone copies the source's secrets. Pass `-y` only after the user agrees.
- Use a new label. Never drive a box another session uses.
- The first clone after `ca-golden` is built or heavily refreshed copies the full disk and takes about 25 minutes. Later clones copy only the changes and take about 6 minutes. Run the clone in the background.

## C3. Check out the branch and migrate

```bash
bx 'git fetch -q origin <branch> && git checkout <branch> && git log -1 --format="%h %s"'
```

`ca-golden` is on `master`, so a clone has no orphaned migrations. Apply only what the branch adds, persons in its own process:

```bash
bx 'nohup bin/migrate --scope=postgres --scope=clickhouse > ~/ca-migrate.log 2>&1 &
nohup bin/migrate --scope=persons > ~/ca-persons.log 2>&1 &'
```

Poll until both exit and check both logs for errors.
When the box later switches to another branch, run `hogli migrations:sync -y`. It rolls back migrations the new branch lacks before applying its own.

## C4. Start the stack

A clone starts with Docker services down, because `ca-golden` stopped them for C1.

```bash
bx './bin/hogli docker:services:up && nohup ./bin/hogli up -d -y > ~/ca-up.log 2>&1 &'
```

After `hogli up` returns, rerun the etcd init. `hogli up` recreates etcd while `personhog-etcd-init` runs, so the init often fails:

```bash
bx 'docker exec posthog-etcd-1 etcdctl put /personhog/config/total_partitions 4'
```

`hogli wait` may still report `crashed` for `personhog-etcd-init`. Ignore it.
Team 1 already exists on a clone, so Django can take requests as soon as it is up. Go to V.

## G0. Before creating ca-golden

`gh` is not signed in on a new box. If `hogli devbox:secret:list` has no `GH_TOKEN`, ask the user to run `hogli devbox:secret:set GH_TOKEN`.
A secret reaches only boxes started after it is set.

## G1. Create ca-golden

```bash
hogli devbox:start -n ca-golden
```

- The box pulls `master` on boot. Record the SHA and skip any pull.
- Docker services already run. Skip `hogli docker:services:up`.
- Skip `hogli dev:reset`. The prewarmed schema has 0 teams, so there is nothing to reset.

To refresh an existing `ca-golden` instead, run `hogli docker:services:up` and `git pull --ff-only` on `master`, then continue at G2 and skip G3 and G4.

## G2. Migrate

`bin/migrate` already runs ClickHouse beside Postgres, but it runs persons after Postgres. Start persons as its own process:

```bash
bx 'nohup bin/migrate --scope=postgres --scope=clickhouse > ~/ca-migrate.log 2>&1 &
nohup bin/migrate --scope=persons > ~/ca-persons.log 2>&1 &'
```

Poll until both processes exit, then check both logs for errors.

## G3. Start the stack and generate demo data in parallel

Demo generation needs only the migrated databases.
Starting the stack at the same time warms Vite and the Rust services.
It also brings up personhog and capture, which removes the personhog traceback and the capture 502 warnings the seeds print when the stack is down.

```bash
bx 'nohup ./bin/hogli up -d -y > ~/ca-up.log 2>&1 &
nohup python manage.py generate_demo_data --seed customer-analytics-devbox --n-clusters 30 --days-past 120 --days-future 30 > ~/ca-demo.log 2>&1 &'
```

After `hogli up` returns, rerun the etcd init from C4.

Do not send any request to Django until G4 has finished. That includes a health `curl`.
Each ASGI worker sets up server-side flag evaluation on its first request (`self_capture_wrapper` in `posthog/asgi.py`), and it never retries.
If team 1 does not exist yet, the worker leaves `posthoganalytics` disabled. Every flag-gated API then returns 403 "This action requires feature flag ...", even though the frontend shows the page.
V restarts the worker before the health check.

The saved dev config starts `product_analytics` only. That is enough for the Accounts page.

Never rerun a finished `generate_demo_data` against the same team. It duplicates analytics data.
If it created team 1 and then failed, fix the cause and rerun with `--team-id 1`.

## G4. Seed accounts and sync flags in parallel

Both need team 1 and its groups. An exited `generate_demo_data` is not proof that it worked: it can exit after one log line and create nothing.
Confirm team 1 exists before you start. `sync_feature_flags` run without team 1 succeeds, but creates no flags for it.

```bash
bx 'PGPASSWORD=posthog psql -h localhost -U posthog -d posthog -Atc "select id, name from posthog_team"'
```

If no team is listed, rerun `generate_demo_data` without `--team-id`.
The rerun, the seed, and the flag sync can print a `personhog client not configured` traceback and still succeed. Judge them by the counts in V.

```bash
bx 'nohup python manage.py seed_customer_analytics_accounts --team-id 1 --users 5 --accounts-with-notes 5 --notes-per-account 1 > ~/ca-seed.log 2>&1 &
nohup python manage.py sync_feature_flags > ~/ca-flags.log 2>&1 &'
```

The seed is safe to rerun. It creates accounts for the group type index `0` keys, three role definitions, org-member users, role assignments, and notes.

Take the flag list from `frontend/src/lib/constants.tsx` (`customer-analytics-*` keys). Do not hardcode it.

## G5. Leave ca-golden ready to clone

After V passes, stop the stack and Docker services as in C1. Leave the box running, or stop it with `hogli devbox:stop -n ca-golden` and start it again before the next clone.

## V. Validate

On a freshly seeded `ca-golden`, restart the Django worker first, so it sets up flag evaluation against team 1. Touching any Python file makes granian start a new worker:

```bash
bx 'touch posthog/asgi.py; sleep 25; pgrep -f "granian.*worker"; curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:8010/'
```

Expect a new worker PID and `200` or `302`. On a clone, only the `curl` is needed.

`psql` waits forever for a password over `devbox:exec`, so always pass `PGPASSWORD`.

```bash
bx 'q() { PGPASSWORD=posthog psql -h localhost -U posthog -d "$1" -Atc "$2"; }
q posthog "select count(*) from customer_analytics_account where team_id = 1"
q posthog "select count(*) from customer_analytics_accountrelationship where team_id = 1 and ended_at is null"
q posthog "select key, active from posthog_featureflag where team_id = 1 and key like '"'"'customer-analytics-%'"'"' order by key"
q posthog_persons "select group_type_index, count(*) from posthog_group where team_id = 1 group by 1"
docker exec posthog-clickhouse-1 clickhouse-client -d posthog -q "SELECT count(), uniqExact(person_id) FROM events WHERE team_id = 1"'
```

Expect about 15 accounts, 45 active relationships, 15 groups at index `0`, every `customer-analytics-*` flag active, and about 10,000 events.
A clone must match `ca-golden`. Missing data on a clone means the copy failed, not the seed.

## U. Hand over the Coder URL

Never forward ports to give the user a URL. `devbox:forward` tunnels only Django, and the page also needs Vite.
The flox shell on the box has the Coder host in `SITE_URL`:

```bash
bx 'echo "$SITE_URL/project/1/customer_analytics/accounts"'
```

The URL goes through Coder sign-in, which a Playwright browser cannot pass.
Ask the user to open it, or use Claude in Chrome with their signed-in profile.
The page must show account rows, notes, and the three relationship columns.

If the page is blank, check that the enforced `Content-Security-Policy` header allows the `JS_URL` host.
`JS_URL` must stay the Coder frontend host. Do not unset it or point it at `localhost`.

## Timings (December 2026)

| Step | Time |
| --- | --- |
| Clone, first after a build or refresh of ca-golden | ~25 min |
| Clone, later | ~6 min |
| Docker services and `hogli up` to `302` on a clone | ~6 min |
| Create ca-golden (dotfiles Brewfile takes ~6 min of it) | ~8.5 min |
| First `flox activate` on a new box | ~3 min |
| Migrations on a new box | ~2 min |
| `generate_demo_data` and `hogli up`, in parallel | ~1 min |
| Accounts seed and flag sync, in parallel | ~1 min |
