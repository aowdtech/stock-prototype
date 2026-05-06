# 10 — Deployment

## Purpose

Set up local development, staging, and production environments. The prototype targets:

- **Web app:** Vercel (Next.js)
- **Database:** Self-hosted MariaDB on the user's existing server (already provisioned)
- **No background workers:** all jobs run inline. (Future: cron via Vercel scheduled functions for nightly tasks like marking expired lots.)

## Environments

| Env | Web | DB | Notes |
|---|---|---|---|
| `local` | `pnpm dev` on dev machine | local Docker MariaDB OR remote dev DB | hot reload |
| `preview` | Vercel preview (per PR) | shared `wind_stock_preview` DB | auto-resets on merge |
| `production` | Vercel production | `wind_stock_prod` DB | manual deploys from `main` |

## MariaDB Setup

### Server requirements

- MariaDB 10.11+ (10.6+ may work but 10.11 is LTS).
- Server timezone: UTC (`SET GLOBAL time_zone = '+00:00';` and in my.cnf).
- Default character set: `utf8mb4`.
- Default row format: `DYNAMIC` (for long string columns).
- Max connections: at least 50 (Vercel may open many concurrent serverless connections).

### my.cnf snippet

```ini
[mysqld]
character-set-server = utf8mb4
collation-server = utf8mb4_unicode_ci
default-time-zone = '+00:00'
innodb_default_row_format = DYNAMIC
max_connections = 100
innodb_buffer_pool_size = 512M       # adjust to host
innodb_log_file_size = 128M
sql_mode = STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION
```

### Database & user

```sql
CREATE DATABASE wind_stock_prod CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE DATABASE wind_stock_preview CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE USER 'wind_stock'@'%' IDENTIFIED BY '<strong-random-password>';
GRANT ALL PRIVILEGES ON wind_stock_prod.* TO 'wind_stock'@'%';
GRANT ALL PRIVILEGES ON wind_stock_preview.* TO 'wind_stock'@'%';
FLUSH PRIVILEGES;
```

The `'%'` host is required for Vercel (ephemeral IPs). Restrict by IP allowlist on the firewall instead — Vercel publishes egress IP ranges; for prototype, accept all-IP and rely on the strong password + TLS.

### TLS (recommended)

Generate a server cert signed by a public CA (Let's Encrypt via cert-only flow) or self-signed for prototype. Update connection string with `?ssl-mode=REQUIRED&sslaccept=accept_invalid_certs=true` for self-signed.

For the prototype, plain TCP is acceptable on a private network; add TLS before any real PII lands.

## Connection Strings

```
DATABASE_URL=mysql://wind_stock:<password>@<host>:3306/wind_stock_prod
```

For local dev:
```
DATABASE_URL=mysql://wind_stock:dev@localhost:3306/wind_stock_dev
```

For Docker local:
```
DATABASE_URL=mysql://wind_stock:dev@host.docker.internal:3306/wind_stock_dev
```

## Local Development

### Prerequisites

- Node.js 20.x LTS
- pnpm 9.x (`corepack enable && corepack prepare pnpm@9 --activate`)
- Docker (optional — for local MariaDB)

### Local MariaDB via Docker

```yaml
# docker-compose.dev.yml
services:
  db:
    image: mariadb:10.11
    container_name: wind_stock_db
    restart: unless-stopped
    environment:
      MARIADB_ROOT_PASSWORD: rootdev
      MARIADB_DATABASE: wind_stock_dev
      MARIADB_USER: wind_stock
      MARIADB_PASSWORD: dev
    ports:
      - "3306:3306"
    volumes:
      - wind_stock_db:/var/lib/mysql
    command:
      - --character-set-server=utf8mb4
      - --collation-server=utf8mb4_unicode_ci
      - --default-time-zone=+00:00
      - --innodb-default-row-format=DYNAMIC

volumes:
  wind_stock_db:
```

Start: `docker compose -f docker-compose.dev.yml up -d`

### Bootstrapping a fresh checkout

```bash
git clone <repo>
cd wind-clinic-stock
cp .env.example .env.local
# edit .env.local — set DATABASE_URL
pnpm install
pnpm prisma migrate dev          # creates schema and runs initial migration
pnpm db:seed                     # pnpm run db:seed → tsx prisma/seed.ts
pnpm dev                         # starts Next at http://localhost:3000
```

### Useful scripts (`package.json`)

```json
{
  "scripts": {
    "dev": "next dev --turbo",
    "build": "next build",
    "start": "next start",
    "lint": "next lint",
    "typecheck": "tsc --noEmit",
    "format": "prettier --write .",

    "db:migrate": "prisma migrate dev",
    "db:migrate:deploy": "prisma migrate deploy",
    "db:seed": "tsx prisma/seed.ts",
    "db:reset": "prisma migrate reset --force --skip-seed && pnpm db:seed",
    "db:studio": "prisma studio"
  }
}
```

## Environment Variables

`.env.example` (committed) lists all variables; `.env.local` (gitignored) holds actual values.

```env
# Database
DATABASE_URL="mysql://wind_stock:dev@localhost:3306/wind_stock_dev"

# Application
NEXT_PUBLIC_APP_NAME="WIND Stock"
NODE_ENV=development

# Session / cookie
SESSION_COOKIE_NAME=wind_stock_session
SESSION_COOKIE_SECRET="change-me-32-byte-random-string-32"

# Locale / timezone
NEXT_PUBLIC_DISPLAY_TZ=Asia/Bangkok
NEXT_PUBLIC_DEFAULT_LOCALE=en-GB

# Feature toggles (all default true in prototype)
FEATURE_FEFO_ENFORCED=true
FEATURE_APPROVAL_THRESHOLD=true
```

`SESSION_COOKIE_SECRET` must be at least 32 bytes. Generate with `openssl rand -hex 32`.

## Vercel Setup

### Connecting

1. Push repo to GitHub (or GitLab/Bitbucket).
2. Vercel → Add New Project → import the repo.
3. Framework preset: Next.js (auto-detected).
4. Root directory: `./`.
5. Build command: `pnpm prisma generate && pnpm build` (override default).
6. Install command: `pnpm install --frozen-lockfile`.
7. Output directory: `.next` (default).

### Environment variables (Vercel project settings)

For each environment (Production, Preview, Development), set:

- `DATABASE_URL` — points to the appropriate DB (`_prod` or `_preview`).
- `SESSION_COOKIE_SECRET` — different secret per environment.
- `NEXT_PUBLIC_APP_NAME`, `NEXT_PUBLIC_DISPLAY_TZ`, `NEXT_PUBLIC_DEFAULT_LOCALE` — same.
- `NODE_ENV` — `production` (Vercel sets this automatically; don't override).

Mark `DATABASE_URL` and `SESSION_COOKIE_SECRET` as **secrets**.

### Migrations on deploy

Vercel does not run a post-build hook by default. Use one of:

**Option A (recommended for prototype):** run migrations manually before deploy.

```
DATABASE_URL='mysql://...prod...' pnpm prisma migrate deploy
```

**Option B:** add `prisma migrate deploy` to the build command:

```
pnpm prisma generate && pnpm prisma migrate deploy && pnpm build
```

Risk: if a deploy fails after migration but build succeeds, the DB is one schema version ahead. Acceptable for prototype.

### Connection pooling

Vercel serverless functions can spawn many short-lived connections. MariaDB tolerates more than Postgres but consider:

- Keep `max_connections` at 100+ on MariaDB.
- Use Prisma's connection limit hints in the URL: `?connection_limit=5&pool_timeout=10`.

If connection thrashing becomes an issue, introduce PgBouncer (or for MariaDB, ProxySQL) — but that's beyond prototype scope.

### Cold start mitigation

For prototype: not necessary. Document that the first request after idle may take 1-3 seconds.

## Build & Type Checking

`pnpm build` runs:

1. `prisma generate` — generates Prisma client.
2. `next build` — builds Next.js app, type-checks, ESLint.

If TypeScript errors block build, fix them. `// @ts-ignore` and `any` are forbidden in committed code (per CLAUDE.md).

## Initial Deploy Checklist

- [ ] MariaDB created and accessible from Vercel egress.
- [ ] `DATABASE_URL` set in Vercel for Production.
- [ ] `SESSION_COOKIE_SECRET` set in Vercel for Production.
- [ ] Initial migration: `DATABASE_URL='...prod...' pnpm prisma migrate deploy`.
- [ ] Initial seed (one-time): run a script that's safe to re-run, OR seed locally then `mysqldump` to prod. (Re-running `seed.ts` in prod will fail because of the `NODE_ENV !== 'production'` guard — intentional. Use a separate `seed-prod.ts` or do a one-time DB dump.)
- [ ] First deploy via Vercel.
- [ ] Smoke test: log in as each seeded user, verify dashboard renders, create a receipt, confirm it posts.

## Logging & Observability (light)

- Vercel collects all `console.*` output and request logs.
- For the prototype, structured logs to `console` are sufficient.
- Errors thrown in route handlers should be caught and logged with `console.error('[stock]', err)`.
- No paid observability (Sentry, Datadog) for prototype.

## Backups

The user's MariaDB server should have its own backup process (`mysqldump` daily, retained 7 days). Document this externally — out of scope for the application.

## Domain & TLS

- Vercel provides `wind-clinic-stock.vercel.app` automatically (TLS included).
- For a custom domain (e.g., `stock.wind.clinic`), add it in Vercel's Domains panel and configure DNS CNAME.
- TLS to MariaDB: see "TLS" above. Until enabled, the connection runs in plaintext; safe within a private network only.

## Disaster Recovery (lightweight)

If the database is lost:

1. Restore most recent `mysqldump` backup.
2. Re-run any migrations not in the dump.
3. No application-side DR — Vercel deploys are stateless and re-deployable from git.

If the application is lost (repo loss):

- Code is in git remote (GitHub) — clone again.
- Configuration lives in Vercel env vars — re-create from this spec.
- Schema lives in `prisma/migrations` — replayable.
