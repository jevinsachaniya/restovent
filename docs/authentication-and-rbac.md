# RESTOVENT — Authentication, RBAC & Tenant Isolation

## 1. Authentication Architecture

RESTOVENT separates internal staff/platform authentication from customer QR ordering:

- **Internal Users (`users` table):**
  - `SUPER_ADMIN` (`scope = PLATFORM_ADMIN`)
  - `RESTAURANT_MANAGER` (`scope = RESTAURANT_STAFF`)
  - `KITCHEN_STAFF` (`scope = RESTAURANT_STAFF`)
- **Customers:** No account or password required. Customers will use the QR table-session system (`table_sessions`) in Week 3–4.

## 2. Login, Session & Cookie Security

- **Password Hashing:** Argon2id (`argon2.argon2id`) via `argon2`.
- **Access Token:** Short-lived JWT (15 minutes) signed with `JWT_ACCESS_SECRET` (`iss: restovent-api`, `aud: restovent-web`), stored in `HttpOnly`, `SameSite=Lax`, `Path=/api` cookie (`rv_access_token`), `Secure` in production.
- **Refresh Token & Rotation:** 48-byte cryptographically random token stored in `HttpOnly`, `SameSite=Lax`, `Path=/api/auth` cookie (`rv_refresh_token`). Only its SHA-256 hash is stored in `auth_sessions.refreshTokenHash`.
- **Reuse Detection:** Presenting an already-rotated/revoked refresh token revokes every active session in that `familyId`.
- **Login Protection:** Global rate limiting (`ThrottlerModule`) + per-email/IP temporary lockout after 5 consecutive failed attempts + generic `Invalid email or password` responses.
- **CSRF Protection:** `CsrfGuard` validates `Origin`/`Referer` against `FRONTEND_URL` on state-changing methods (`POST`, `PUT`, `PATCH`, `DELETE`) and requires `X-CSRF-Protection: 1` when cookie auth is used without an `Origin` header.

## 3. RBAC Permission Matrix

| Role | Permissions |
| :--- | :--- |
| `SUPER_ADMIN` | `platform:restaurants:manage`, `platform:users:manage`, `platform:subscriptions:manage`, `platform:payments:read`, `platform:support:manage`, `platform:audit:read`, `platform:settings:manage` |
| `RESTAURANT_MANAGER` | `restaurant:read`, `restaurant:update`, `menu:manage`, `tables:manage`, `orders:manage`, `kitchen:monitor`, `billing:manage`, `reports:read`, `subscription:read`, `kitchen:orders:read` |
| `KITCHEN_STAFF` | `kitchen:access`, `kitchen:orders:read`, `kitchen:orders:update`, `kitchen:items:report` |

Backend guards (`JwtAuthGuard`, `RolesGuard`, `PermissionsGuard`, `TenantGuard`) are registered globally as **deny-by-default**. Routes must opt in to public access with `@Public()`.

## 4. Tenant & Branch Isolation

- `TenantGuard` (`@RequireTenantScope({ requireBranch })`) derives `restaurantId` and `branchId` exclusively from the authenticated user's `RestaurantUser` membership.
- Cross-restaurant `restaurantId` or `branchId` parameters are rejected with `403 Forbidden`.
- Branch-assigned `KITCHEN_STAFF` can only access their assigned `branchId`.
- `SUPER_ADMIN` cannot access restaurant-scoped tenant endpoints without an active `SupportAccessGrant` (read-only by default).

## 5. Initial Super Admin Setup

Never hardcode Super Admin credentials. Set environment variables (e.g. in `apps/api/.env` or your shell) and run:

```bash
npm run build:api
npm --workspace=apps/api run super-admin:init
```

Required variables:
- `SUPER_ADMIN_EMAIL`
- `SUPER_ADMIN_PASSWORD` (minimum 12 characters)
- `SUPER_ADMIN_NAME` (optional)

The script prevents duplicate `SUPER_ADMIN` creation and never prints passwords or hashes.

## 6. Password Reset Readiness

- `POST /api/auth/password-reset/request` generates a 32-byte cryptographic token, stores only its SHA-256 hash in `password_reset_tokens` with a 30-minute expiry.
- `POST /api/auth/password-reset/confirm` verifies the hash, expiry, and `usedAt === null`, updates the Argon2id hash, marks the token used, and revokes all active `auth_sessions`.
- **Email Integration Note:** Email delivery is not configured yet (`emailDeliveryConfigured: false`). Integrate an SMTP/transactional provider (e.g. Resend/Postmark) before enabling self-service reset emails in production.

## 7. API Endpoints

- `POST /api/auth/login` (Public)
- `POST /api/auth/refresh` (Public, cookie-based rotation)
- `POST /api/auth/logout` (Authenticated)
- `POST /api/auth/logout-all` (Authenticated)
- `GET /api/auth/me` (Authenticated)
- `POST /api/auth/change-password` (Authenticated)
- `POST /api/auth/password-reset/request` (Public, throttled)
- `POST /api/auth/password-reset/confirm` (Public, throttled)
- `POST /api/auth/register-restaurant` (Public, locked to `RESTAURANT_MANAGER`)
- `GET /api/super-admin/overview` (`SUPER_ADMIN`)
- `GET /api/manager/restaurants/:restaurantId/summary` (`RESTAURANT_MANAGER` + Tenant isolation)
- `GET /api/kitchen/branches/:branchId/queue` (`KITCHEN_STAFF` / `RESTAURANT_MANAGER` + Branch isolation)
- `GET /api/customer/public-check` (Public)

## 8. Test Commands

```bash
npm --workspace=apps/api run test
npm --workspace=apps/api run test:e2e
```
