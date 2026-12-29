# Project Structure

```text
apps/
  api/       NestJS Mini App API, outbound Telegram delivery, jobs
  web/       Telegram Mini App
packages/
  api-client/ generated OpenAPI React Query client
  db/        Drizzle schema, migrations, repositories, outbox
  domain/    card, poll-notification, and weather formatting
scripts/     local PostgreSQL, Cloudflare Tunnel, contract, and release verification helpers
docs/        product and operational documentation
```

`apps/api/src/auth` verifies Telegram sessions and resolves Mini App roles. `apps/api/src/rest` exposes the role-protected HTTP API. `apps/api/src/telegram` owns group membership checks, outbound Bot API effects, card and poll publication, and the authenticated poll-update webhook. `apps/api/src/weather` fetches and sends current Minsk weather. `apps/api/src/jobs` drains the durable outbox.

Native polls live in `telegram_polls`. The independent `poll_templates` table stores reusable poll content. The `mini_app_admins` table holds administrator grants.
