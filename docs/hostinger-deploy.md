# lenaqar.com on the Hostinger VPS

Moved from Vercel on 2026-11-28 (Vercel returned `402 DEPLOYMENT_DISABLED`).

## Layout
| What | Where |
| --- | --- |
| VPS | `root@76.13.144.250` (srv2029194.hstgr.cloud), shared with lenaai.net |
| Env (build on GitHub + runtime) | `/opt/lenaai/secrets/lenaqar.env` (600) |
| Compose | `/opt/lenaai/compose/docker-compose.lenaqar.yml` (copy of `.deploy/`) |
| Containers | `lenaqar-web-blue` → 127.0.0.1:3010, `lenaqar-web-green` → 127.0.0.1:3011 |
| Live color | `/opt/lenaai/lenaqar_active_color` |
| nginx | site `/etc/nginx/sites-available/lenaqar` (= `.deploy/nginx/lenaqar.conf`), upstream `/etc/nginx/conf.d/lenaqar_upstream.conf` |
| TLS | Let's Encrypt `/etc/letsencrypt/live/lenaqar.com/`, webroot `/var/www/certbot`, `certbot.timer` renews, deploy hook reloads nginx |
| DNS | Namecheap: `@` A and `www` A → 76.13.144.250. MX/SPF (Private Email) untouched |

## Deploy
Merging to `main` is enough. `.github/workflows/deploy-hostinger.yml` builds the site on GitHub (the VPS never compiles
it) and sends the finished package over SSH to `/opt/lenaai/incoming/`. There `.deploy/hostinger-lenaqar-deploy.sh` runs:
`docker build` (copies files only) → take `/opt/lenaai/.deploy.lock` → start the inactive color → `/api/version` must
report the SHA → `/api/ready` must answer 200 (the color holds the full opportunity catalogue, ~35 s walk) → switch the
upstream → check through nginx → stop the old color → clean up old images.
If the catalogue does not load within 180 s (API down), the deploy stops and the live color keeps serving;
`SKIP_CATALOG_READY=1` skips this gate in an emergency.

The build calls the API with the private keys of `lenaqar.env`. The workflow reads that file over SSH, masks its values
in the log, and `.deploy/package.sh` removes it from the package. Nothing of the build is cached or uploaded on GitHub.

Docs, designs and CI changes do not deploy. Telegram gets `[deploy] LIVE` or `FAILED`; the log is the GitHub run.

```bash
npm run deploy                  # GitHub deploys main again; waits until live
npm run deploy -- --rollback    # back to the version that was live before (seconds)
npm run deploy -- --status      # live sha, build time, color
```
Vercel auto-deploys are off (`vercel.json` `git.deploymentEnabled: false`).

Verify: `curl -s https://www.lenaqar.com/api/version` and `node scripts/seo-health.mjs`.

## Catalogue snapshots (restarts are instant)
The running container saves its last complete catalogue and the Arabic name maps to the Docker
volume `lenaqar-cache` (`/app/.lenaqar-cache`, shared by blue and green). After a restart or an
env-change recreate of the same image it serves them at once and refreshes from the API in the
background. Files are keyed by the Next build id, so a new release never reads an old build's file.
`curl -s http://127.0.0.1:3010/api/ready` (or 3011) shows `units` and `ageSeconds`.
Container log: `[lenaqar] catalog loaded all <n> units in <ms>ms` on every walk.

## Rollback (seconds)
`npm run deploy -- --rollback`, or on the VPS `/opt/lenaai/deployer/lenaqar-deploy.sh rollback`. It starts the previous
image (name in `/opt/lenaai/releases/lenaqar.previous`) with the same checks as a deploy. It holds until the next deploy.

## Env changes
Edit `/opt/lenaai/secrets/lenaqar.env`. `NEXT_PUBLIC_*` are inlined at build: redeploy (re-run the
workflow). Server-only values: `docker compose -p lenaqar-<color> -f /opt/lenaai/compose/docker-compose.lenaqar.yml up -d --force-recreate`
with `LENAQAR_COLOR`, `LENAQAR_HOST_PORT`, `LENAQAR_IMAGE` set, or just redeploy.
`BFF_SECRET` and `REQUIREMENTS_REVALIDATE_SECRET` must equal the backend's values in `agent.env`.

## TLS
`certbot renew --dry-run` tests renewal. Re-issue on a fresh box: install `.deploy/nginx/lenaqar-bootstrap.conf`,
then `certbot certonly --webroot -w /var/www/certbot -d lenaqar.com -d www.lenaqar.com`, then `lenaqar.conf`.
