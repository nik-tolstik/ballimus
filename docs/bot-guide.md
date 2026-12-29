# Bot and Mini App Guide

Ballimus is a Telegram Mini App for publishing match information and independent native Telegram polls. The configured owner and appointed administrators can manage them.

## Telegram card

Creating a match publishes one read-only Telegram card in the configured General topic. The card contains:

- date and local time range, for example `17:00-18:30`;
- a required catalog venue with a map link;
- venue type (indoor or outdoor);
- optional field price.

The card has no inline keyboard, vote status, player list, threshold, or lifecycle controls. Polls remain separate from cards and matches.

Editing a match updates the same Telegram message. A jobs invocation retries transient Telegram card-delivery failures. The owner can manually archive a match from its actions: the Telegram card is deleted, the match disappears from the active list, and its details remain available in the Mini App archive. Archived matches can be repeated into a new card or permanently deleted after confirmation; they cannot be restored and are never archived automatically.

## Mini App access

Open the Mini App from Telegram. Ballimus checks the signed Telegram session and the account's current role on every API request. A group member without access sees their Telegram ID and can share it with the owner. Reload the Mini App after an invitation.

In **Actions → Administrators**, the owner selects a current group member by name or enters the member's numeric Telegram ID when the directory is unavailable. The bot verifies group membership before granting access. Access lasts until the owner revokes it. Revocation takes effect on the next API request and does not change Telegram chat permissions.

The **Actions** tab also provides the light, dark and automatic theme settings. The choice is saved on the current device. Administrators can manage the following sections.

- **Polls** — create Telegram polls in the configured General topic, manage templates and open archived polls, newest first.
- **Matches** — browse matches by date and tap a card to edit it. The actions menu contains **Archive**. The archive button beside **New match** opens archived matches, newest first.
- **Venues** — tap a venue to edit it. The separate **Map** link opens the location from either a venue or a match. A venue can be permanently deleted when no match uses it.

## Polls and templates

The bars on a poll card show how selections are distributed across answers. A voter can contribute to several bars when multiple answers are enabled. Tap **History** to see vote changes or **Repeat** to open an editable copy. In the editor, Enter advances to the next field. Only the publish button sends the poll.

Open **Polls → Templates** to create, edit or delete a named template shared by the group’s administrators. **Save as template** in an active or archived poll copies its question, ordered options, bells, threshold and multiple-answer setting. It excludes votes and publication history. Tap a template to open an editable copy. Only **Publish poll** sends it to Telegram. Later changes to the template leave existing polls intact.

A poll has a question, 2–12 ordered options, and an optional multiple-answer setting. The editor starts with a dedicated “New option” draft row that has a plus icon and no option actions. Entering text promotes the draft to a regular option and adds a fresh draft row. A cleared regular option remains visible until the user presses Backspace or Delete again, then it is removed and focus moves to an adjacent row. At least two populated options are required to publish. Polls are non-anonymous regular polls and explicitly allow voters to change or retract their choices. The bell beside an option directly enables or disables count notifications for that option. New options have the bell enabled by default.

Open a published poll and select the people icon beside an answer to copy its voters' Telegram mentions as a space-separated line. The list uses the latest recorded individual answers and excludes voters who removed that option. The sheet shows separate counts for voters without a username and votes without individual answer data.

Count notifications are enabled by default at 10 people, and the organizer can change or disable the poll-level setting before publication. Bell controls are shown beside the options only while the poll-level setting is enabled. After a native poll has been created, the large **Save** action in its view changes only the bells for its existing ordered options; it cannot change the question, options, threshold, Telegram references, or the native poll. Its **Options** menu contains **Repeat**, **Save as template** and **Archive**. **Repeat** opens the creation editor pre-filled with the poll's question, options, bells, threshold, and multiple-answer setting, and publishing it creates a new poll without touching the source one. The archived-poll menu also offers **Repeat** with the same pre-filled editor. Re-enabling a bell while its option is already above the threshold does not send a message until that option falls below and later crosses upward again. Disabling a bell suppresses future notices and cancels its pending delayed withdrawal alert. When Telegram reports that an option with an enabled bell crossed the threshold upward, the bot makes one bounded attempt to send a message to the Chat topic even though the poll itself is published in General. The option is rearmed after its count falls below the threshold, so a later upward crossing can notify again. Options with a disabled bell never trigger notifications. The Polls screen refreshes active results while it is visible, and selecting a poll card opens the “Poll” view with its current option counts. Archived polls cannot be edited. Archiving from that view removes the poll from the active list and makes one attempt to delete its Telegram message. An archived poll can then be permanently deleted after a separate confirmation; that deletion does not attempt Telegram deletion again. Sent threshold notifications are never deleted.

Creating a poll makes one bounded Telegram request. A confirmed Telegram rejection is shown as “Not published”; a timeout or network interruption asks the owner to check General because the poll may still have arrived. The application never resends a poll automatically or manually. Failed and uncertain polls remain visible with their status and may be archived.

The owner's **Actions → Send weather** button sends the current Minsk weather to the configured Telegram chat/topic after confirmation. It is independent of matches, has no daily cap, and can be pressed repeatedly.

Administrator grants and revocations are idempotent by Telegram ID. Poll, template, match and venue mutations use idempotency keys scoped to the acting account. Match changes, venue edits and deletions, and template edits and deletions use `If-Match` versions to prevent silent overwrites. A venue cannot be deleted while any match references it.

## Operational boundary

The API accepts authenticated native `poll` and `poll_answer` updates at `/v1/telegram/webhook`. Aggregate poll updates refresh displayed totals and trigger each distinct upward threshold crossing. Individual voter answers retain the latest selected options for active polls so a downward crossing can identify the voter. The API waits 10 seconds before that alert and suppresses it if the threshold is restored or the voter selects the option again during the grace period. The endpoint ignores unrelated updates and unknown poll identifiers. It has no callback-query, message, or roster handling. Outbound cards, polls, threshold notifications, and weather messages use bounded Bot API calls. Poll publication, archival deletion, and threshold notifications each use direct one-shot calls; only information-card effects use the durable outbox.

Local and production bots, chats, databases, origins, and secrets must remain separate. Production deployment, migration, webhook registration, and Telegram messages require separate explicit owner authorization.
