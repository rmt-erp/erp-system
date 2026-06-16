# Refactoring Notes — Travel ERP Backend

## Build Fixes (breaks `npm run build`)
1. **`nest-cli.json`** — Removed `messaging` project that referenced non-existent `libs/messaging/`. This was the primary build failure.
2. **`tsconfig.json`** — Removed JSON comments (illegal in strict JSON parsers). Removed commented-out `@app/messaging` paths.
3. **`webpack: false`** — Disabled webpack bundler; tsc works more reliably in NestJS monorepos with library path aliases.

## Security Fixes
4. **`auth.service.ts`** — Replaced `process.env.JWT_REFRESH_SECRET || "refresh-secret"` with `configService.getOrThrow()`. Hardcoded fallback secrets silently used in production if `.env` is misconfigured.
5. **`jwt.strategy.ts`** — Same fix: `configService.getOrThrow('JWT_SECRET')`.
6. **`database.module.ts`** — Removed hardcoded `DB_PASSWORD: "9842"` fallback. Now throws on missing password.
7. **`data-source.ts`** — Same password fix for migrations CLI.
8. **`database.module.ts`** — `DB_SYNCHRONIZE` is now forced false in production regardless of env var.
9. **Config validation** — Added `libs/common/src/config/env.validation.ts`. `ConfigModule.forRoot({ validate })` now throws at startup with a clear message if required variables are missing.

## Runtime Bug Fixes
10. **`auth.module.ts`** — Removed duplicate `APP_GUARD` registration. Guards were registered in both `auth.module.ts` (global) AND `app.module.ts`, causing every request to run each guard twice — doubling DB queries on every authenticated call.
11. **`jwt-auth.guard.ts`** — `handleRequest` now throws `UnauthorizedException` (401) instead of bare `new Error()` (500). Clients were receiving 500 Internal Server Error for expired/missing tokens.
12. **`settings.module.ts`** — Removed duplicate `ExpenseHeadModule` import.

## Code Quality
13. **`audit-log.subscriber.ts`** — Removed `console.log` debug statements. Replaced with `Logger`. Added `try/catch` around audit writes so a logging failure never breaks the main request. Made skipped tables/schemas configurable via Sets.
14. **`auth.controller.ts`** — Replaced untyped `@Body()` raw objects for `forgotPassword`, `resetPassword`, `logout` with proper typed DTOs and class-validator decorators.
15. **`bookings/controllers/bookings.controller.ts`** — Replaced deep relative import `../../../../../../libs/auth/src/decorators/...` with `@app/auth`. Replaced `@Body() dto: any` with typed DTOs.
16. **`crm/controllers/customers.controller.ts`** — Replaced `@Body() memberData: any` with `CreateFamilyMemberDto`.

## New Infrastructure
17. **`GlobalExceptionFilter`** (`libs/common/src/filters/`) — Catches all exceptions globally. Handles TypeORM `QueryFailedError` (e.g. unique constraint → 409 Conflict). Prevents internal DB error details from leaking to clients.
18. **`ResponseInterceptor`** (`libs/common/src/interceptors/`) — Wraps all responses in `{ success, statusCode, data, timestamp }` envelope.
19. **`LoggerMiddleware`** (`libs/common/src/middleware/`) — Logs `METHOD /path STATUS DURATIONms` for every request.
20. **`main.ts`** — Wired up: GlobalExceptionFilter, ResponseInterceptor, CORS from env var, Swagger only in non-production, bootstrap error handling with `process.exit(1)`.

## Bookings Module
21. **Created `dto/create-booking.dto.ts`** — Full validation with class-validator.
22. **Created `dto/update-booking.dto.ts`** — Extends CreateBookingDto via PartialType.
23. **Created `dto/booking-filter.dto.ts`** — Filter/pagination DTO.
24. **`bookings.service.ts`** — Uses DTOs, proper QueryBuilder with filters, `NotFoundException` on missing records.

## Sequence Service
25. **`sequence.service.ts`** — Replaced in-memory counter (`let sequences = {}`) with PostgreSQL-backed sequences via `CREATE SEQUENCE IF NOT EXISTS`. Safe across restarts and multiple instances. The standalone `generateSequenceNumber()` function is kept for backward compatibility but marked `@deprecated`.

## Files Added
- `libs/common/src/filters/http-exception.filter.ts`
- `libs/common/src/interceptors/response.interceptor.ts`
- `libs/common/src/middleware/logger.middleware.ts`
- `libs/common/src/config/env.validation.ts`
- `libs/settings/src/audit-log/request-context.middleware.ts` (renamed from `.middlewate.ts`)
- `apps/api-gateway/src/modules/bookings/dto/create-booking.dto.ts`
- `apps/api-gateway/src/modules/bookings/dto/update-booking.dto.ts`
- `apps/api-gateway/src/modules/bookings/dto/booking-filter.dto.ts`

## Action Required Before First Run
1. Copy `.env.example` → `.env` and fill in `DB_PASSWORD`, `JWT_SECRET`, `JWT_REFRESH_SECRET`
2. JWT secrets must be ≥32 characters (enforced at startup)
3. Run `npm run migration:run` — do NOT use `DB_SYNCHRONIZE=true` in production
4. Run `npm run seed:permissions` once to create superadmin and seed permissions
