# RESTOVENT Production Deployment, Backup & Operations Guide

## 1. Prerequisites
- **Node.js** 20+ (tested on Node 24)
- **MySQL 8.0+**
- HTTPS reverse proxy (Nginx / Caddy / Cloudflare / platform load balancer) for `HttpOnly; Secure` cookies in production.

---

## 2. Environment Configuration

### Backend (`apps/api/.env`)
Copy `apps/api/.env.example` and configure production values:
- `NODE_ENV=production`
- `PORT=4000`
- `DATABASE_URL="mysql://USER:PASSWORD@HOST:3306/restovent_prod"`
- `FRONTEND_URL="https://app.yourdomain.com"` (comma-separated if multiple origins)
- `JWT_ACCESS_SECRET` (random string, minimum 32 chars)
- `JWT_REFRESH_SECRET` (random string, minimum 32 chars)
- `COOKIE_SECRET` (random string, minimum 32 chars)
- `COOKIE_DOMAIN=".yourdomain.com"` (if frontend and API share a root domain)
- `COOKIE_SAME_SITE=lax` (use `none` only if frontend and API are on separate public-suffix domains such as `*.onrender.com`, over HTTPS)
- `ENABLE_TEMP_TEST_PAYMENT=false` (keep `false` in production; temporary test payments are blocked when `NODE_ENV=production`)
- `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_PASSWORD` (min 12 chars), `SUPER_ADMIN_NAME`

> Note: In `NODE_ENV=production`, the API refuses to start if required secrets or `DATABASE_URL` / `FRONTEND_URL` are missing or shorter than 32 characters.

### Frontend (`apps/web/.env.local` or host environment)
- `NEXT_PUBLIC_API_URL="https://api.yourdomain.com/api"`
- `NEXT_PUBLIC_SOCKET_URL="https://api.yourdomain.com"`

---

## 3. Database Migration & Initial Setup

```bash
# Install dependencies
npm ci

# Generate Prisma Client & deploy migrations (never use prisma db push in production)
npm run prisma:generate
npm run prisma:deploy

# Build API & Web
npm run build

# Initialize the first Super Admin user (uses SUPER_ADMIN_* env vars)
npm --workspace=apps/api run super-admin:init
```

---

## 4. Starting Production Services

Run the API and Web processes (with PM2, systemd, or separate containers):

```bash
# Terminal / Service 1: NestJS API + Socket.IO (port 4000)
npm run start:api

# Terminal / Service 2: Next.js Web App (port 3000)
npm run start:web
```

---

## 5. Database Backup & Restore Procedure

Always take a backup **before** running `prisma migrate deploy` or any database maintenance, and schedule automated daily backups.

### Create a Consistent MySQL 8 Backup
```bash
mysqldump \
  --host="<HOST>" \
  --port=3306 \
  --user="<USER>" \
  --password \
  --single-transaction \
  --routines \
  --triggers \
  --set-gtid-purged=OFF \
  restovent_prod > "restovent_backup_$(date +%Y%m%d_%H%M%S).sql"
```

### Restore from Backup
```bash
# 1. Stop application API instances first so no writes occur during restore
# 2. Restore into target database
mysql \
  --host="<HOST>" \
  --port=3306 \
  --user="<USER>" \
  --password \
  restovent_prod < restovent_backup_YYYYMMDD_HHMMSS.sql

# 3. Verify migration state and start API
npm run prisma:deploy
npm run start:api
```

---

## 6. Health Check, Logging & Monitoring

- **API + Database Readiness:** `GET /api/health` returns `200 OK` with `{ "status": "ok", "database": "up" }`, or `503 Service Unavailable` if MySQL is unreachable.
- **Security & Audit Monitoring:** Monitor `audit_logs` for failed admin actions, `SupportAccessGrant` usage, subscription adjustments, and manual payment verifications.
- **Full Test Suite:**
  ```bash
  npm run test:api
  npm run test:e2e
  ```
