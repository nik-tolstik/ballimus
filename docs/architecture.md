# Architecture

## Runtime boundary

```text
Telegram Mini App         -- HTTPS + X-Telegram-Init-Data --> apps/api
apps/web ----------------- generated client ----------------> apps/api /v1/*
Telegram ----------------- secret poll webhook ------------> apps/api /v1/telegram/webhook
apps/api ----------------- outbound Bot API ---------------> Telegram
apps/api <-------------- PostgreSQL ------------------------> packages/db
Railway Cron or local command ------------------------------> apps/api jobs:run
```

`apps/api` is a NestJS API. It exposes `/health`, the Mini App REST API under `/v1`, a secret-authenticated poll and poll-answer webhook, and one bounded jobs command. It has no callback handler, long-polling loop, or in-process scheduler.

`apps/web` is a React/Vite Mini App. It sends signed Telegram `initData` through the generated client and uses TanStack Query for current cards, polls, templates, access and venues. `packages/domain` owns static card, poll-notification, and weather formatting. `packages/db` owns PostgreSQL, migrations, idempotency, and the information-card outbox.

## Mini App REST API

- The signed-in account reads its ID and role at `GET /v1/access/session`.
- The owner manages administrators under `/v1/access/admins`, can load an optional group directory, and sends weather with `POST /v1/weather/current`.
- The owner and administrators manage matches, venues, polls, vote history, and reusable poll templates.
- Templates use `GET` and `POST /v1/poll-templates` and versioned `PATCH` and `DELETE /v1/poll-templates/:id`. Writes use the same content validation as native polls. No template operation contacts Telegram. Only publishing an independent copy through `POST /v1/polls` creates a poll.

Match creation requires an exact date/time and an active venue. It writes the match, a pending public-card reference, and a `publish_public_card` outbox event in one transaction. A best-effort delivery is attempted after commit; the jobs process provides retry recovery. Manual archival marks the match archived, removes it from active lists, and queues deletion of its Telegram card while retaining the match as repeatable history. Archived records are listed newest first and can be permanently removed; that removal preserves a matchless deletion event when a Telegram message still needs deleting.

Edits enqueue a refresh of the existing message. Active cards are archived rather than deleted from their action menus. Archiving never restores a match or runs automatically. Repeating an archived match creates a separate new card from its saved schedule, duration, venue, and price. Poll creation writes an independent `telegram_polls` row and makes one bounded Telegram publication attempt after the transaction commits. A venue can be permanently deleted only when no match references it; referenced venues and existing matches are preserved. There are no player, roster, match-vote, or forecast endpoints.

## Telegram delivery

The Telegram card is a read-only projection. It is rendered as HTML text with no reply markup or callback data. The outbox supports publishing, refreshing, and deleting cards. Refresh and delete failures retry with backoff; an ambiguous first send is marked uncertain rather than blindly resent.

New polls are non-anonymous and target the configured General topic. Creation performs one bounded Bot API call and records `published`, `failed`, or `uncertain` immediately; it does not queue automatic or manual publication retries. Failed and uncertain polls remain visible with their status and can be archived after the owner checks General. Telegram `poll` updates refresh ordered option counts, and the visible Polls screen periodically reloads those persisted counts. A poll can have one notification threshold, and every option stores a direct notification-enabled flag. After creation, the owner or an administrator may change only those ordered option flags; the question, option text and order, threshold, Telegram references, and native poll remain immutable. The edit and webhook paths lock the same poll row, so a count update cannot overwrite notification settings. Each upward crossing of the threshold on an enabled option atomically marks that crossing and makes one bounded send to the configured Chat topic; falling below the threshold rearms the option for a later crossing. Enabling an option that is already above the threshold does not send a message until a later fresh upward crossing. Individual voter answers detect downward crossings, wait for a 10-second grace period, and recheck both the current total and the voter's latest answer before making one direct alert attempt. Disabling an option cancels its pending delayed withdrawal check and suppresses both transitions. Failures are not retried. Archiving a poll hides it immediately, suppresses threshold work, prevents notification edits, and makes one bounded attempt to delete its Telegram message. Archived polls are listed by archival time and can then be permanently deleted without another Telegram deletion attempt. Polls and notifications never reference a match or use the durable outbox.

Current weather is fetched from Open-Meteo for Minsk only when the owner invokes the endpoint. The formatted result is sent directly to the configured Telegram topic and is neither persisted nor rate limited.

## Persistence

The current application tables are:

- `mini_app_admins` — Telegram user IDs granted access by the configured owner.
- `poll_templates` — named, versioned poll content scoped to the configured Telegram chat.
- `venues` — venue catalog.
- `matches` — exact schedule, required venue, price, owner, version, archival state, and deletion marker;
- `match_messages` — durable Telegram card references and publication state;
- `telegram_polls` — independent native poll settings, Telegram references, option counts, and queued threshold markers;
- `telegram_poll_voter_answers` and `telegram_poll_vote_events` — current selections and vote history.
- `http_idempotency_keys` — replay-safe mutations scoped to the acting user.
- `outbox` — durable information-card delivery queue;
- `job_claims` — jobs lease.

Migration `0010_information_cards` queues deletion of legacy Telegram card messages before deleting legacy match, player, vote, roster, notification, webhook-update, and old-outbox data. Migration `0014_native_telegram_polls` adds the isolated poll store. Migration `0016_non_anonymous_general_polls` changes the default for newly created poll records without rewriting already published Telegram polls. Migration `0017_archive_native_polls` adds poll archival state. Migration `0018_manual_poll_publication` converts incomplete legacy poll sends into terminal publication states. Migration `0019_remove_poll_outbox` deletes legacy poll events and restricts the outbox to information-card work. Migration `0020_poll_voter_answers` retains the latest answer per voter for active polls and supports idempotent below-threshold withdrawal alerts. Migration `0021_remove_venue_archiving` removes the obsolete venue archive marker and deletes only archived venues that are not referenced by a match; referenced venues and their matches are preserved. Migration `0023_dazzling_scream` adds an immutable vote-event journal; archiving removes only current answers, while permanent poll deletion cascades to its journal. `pnpm db:cleanup-legacy-cards` removes only delivered migration-only card deletion events.

Migrations `0024_mini_app_admins` and `0025_poll_templates` add independent tables. Apply both before enabling the new features.

## Security and environments

The Mini App guard verifies Telegram HMAC signatures and session freshness. The configured owner can manage administrator grants and send weather. For other accounts, the guard checks PostgreSQL on each request that requires administrator access. Matches, polls, templates and venues are accessible to the owner and appointed administrators. A signed-in user can read their own ID and role at `/v1/access/session`. CORS allows only the configured web origin. The webhook requires Telegram's secret-token header, whose expected value is derived from the bot token, and only applies updates for known Telegram poll IDs. `/health`, the poll webhook, and the jobs CLI are the only non-Mini-App boundaries.

The owner-only group member directory uses a read-only MTProto connection as the configured administrator bot. The API checks current group membership through the Bot API before creating a grant. The directory requires `TELEGRAM_API_ID` and `TELEGRAM_API_HASH` in the API environment. With no credentials or an unavailable directory, the owner can still grant and revoke access by Telegram ID.

Local and production configurations are isolated. No production deployment, migration, Telegram configuration, or messages are implied by code changes.
