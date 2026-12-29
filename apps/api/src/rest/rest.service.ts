import { Inject, Injectable } from "@nestjs/common";
import {
  calendarDateInTimeZone,
  formatTimeInTimeZone,
  parseLocalDateTime,
} from "@football/domain";
import {
  MatchMessagesRepository,
  MatchesRepository,
  OutboxRepository,
  PollTemplatesRepository,
  TelegramPollsRepository,
  VenuesRepository,
  withTransaction,
  type AppDatabase,
  type Match as DbMatch,
  type MatchMessage,
  type PollTemplate,
  type CreateTelegramPollInput,
  type TelegramPollNotificationSettingsInput,
  type TelegramPoll as DbTelegramPoll,
  type TelegramPollVoteEvent as DbTelegramPollVoteEvent,
  type TransactionRepositories,
  type Venue as DbVenue,
} from "@football/db";

import { API_CONFIG, type ApiConfig } from "../config/api-config.js";
import { APP_DATABASE } from "../database/database.constants.js";
import { OutboxBestEffortService } from "../telegram/outbox-best-effort.service.js";
import { TelegramPollPublicationService } from "../telegram/telegram-poll-publication.service.js";
import { TelegramPollUpdateService } from "../telegram/telegram-poll-update.service.js";
import { CurrentWeatherService } from "../weather/current-weather.service.js";
import { canonicalRequestHash } from "./rest.canonical.js";
import {
  type MatchCreateDto,
  type MatchListQueryDto,
  type PatchMatchDto,
  type PollCreateDto,
  type PollListQueryDto,
  type PollNotificationSettingsUpdateDto,
  type PollTemplateWriteDto,
  type PollVoteHistoryQueryDto,
  type VenueCreateDto,
  type VenueUpdateDto,
} from "./rest.dto.js";
import { restRequestError, toRestHttpException } from "./rest.errors.js";
import type { PollOptionVotersResponseDto } from "./rest.response.dto.js";
import { serializeRestObject, type RestJsonValue } from "./rest.serialization.js";

const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1_000;

type ReadRepositories = Pick<TransactionRepositories, "matches" | "matchMessages" | "polls" | "venues" | "outbox">;
type MutationRepositories = Pick<TransactionRepositories, "matches" | "matchMessages" | "polls" | "pollTemplates" | "venues" | "outbox" | "idempotency">;

function templateBody({ telegramChatId: _chatId, ...template }: PollTemplate) {
  return template;
}

export function pollCreationInput(
  config: Pick<ApiConfig, "telegramGroupChatId" | "telegramGeneralTopicId">,
  actorTelegramUserId: bigint,
  input: PollCreateDto,
): CreateTelegramPollInput {
  return {
    telegramChatId: config.telegramGroupChatId,
    telegramTopicId: config.telegramGeneralTopicId,
    question: input.question,
    options: input.options,
    notificationThreshold: input.notificationThreshold ?? null,
    isAnonymous: false,
    allowsMultipleAnswers: input.allowsMultipleAnswers,
    allowsRevoting: true,
    creatorTelegramUserId: actorTelegramUserId,
  };
}

export function pollNotificationSettingsInput(input: PollNotificationSettingsUpdateDto): TelegramPollNotificationSettingsInput {
  return { notificationEnabled: input.options.map((option) => option.notificationEnabled) };
}

function readRepositories(db: AppDatabase): ReadRepositories {
  return {
    matches: new MatchesRepository(db),
    matchMessages: new MatchMessagesRepository(db),
    polls: new TelegramPollsRepository(db),
    venues: new VenuesRepository(db),
    outbox: new OutboxRepository(db),
  };
}

function requiredKey(value: string | undefined): string {
  if (value === undefined || value.trim() === "") {
    throw toRestHttpException(restRequestError(400, "IDEMPOTENCY_KEY_REQUIRED", "Idempotency-Key is required for mutations."));
  }
  return value.trim();
}

function pollIdFromResponse(body: Record<string, unknown>): bigint | undefined {
  const poll = body["poll"];
  if (typeof poll !== "object" || poll === null || Array.isArray(poll)) return undefined;
  const id = (poll as Record<string, unknown>)["id"];
  return typeof id === "string" && /^[1-9]\d*$/u.test(id) ? BigInt(id) : undefined;
}

/** Parses a strong version value supplied through the HTTP If-Match header. */
export function parseIfMatch(value: string | undefined, required: true): number;
export function parseIfMatch(value: string | undefined, required: boolean): number | undefined;
export function parseIfMatch(value: string | undefined, required: boolean): number | undefined {
  if (value === undefined || value.trim() === "") {
    if (required) {
      throw toRestHttpException(restRequestError(428, "IF_MATCH_REQUIRED", "If-Match is required for this mutation."));
    }
    return undefined;
  }
  const normalized = value.trim().replace(/^"|"$/gu, "");
  if (!/^\d+$/u.test(normalized)) {
    throw toRestHttpException(restRequestError(400, "IF_MATCH_INVALID", "If-Match must contain a positive version."));
  }
  const parsed = Number(normalized);
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    throw toRestHttpException(restRequestError(400, "IF_MATCH_INVALID", "If-Match must contain a safe version."));
  }
  return parsed;
}

@Injectable()
export class RestService {
  public constructor(
    @Inject(APP_DATABASE) private readonly db: AppDatabase,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
    @Inject(OutboxBestEffortService) private readonly bestEffort: OutboxBestEffortService,
    @Inject(TelegramPollPublicationService) private readonly pollPublication: TelegramPollPublicationService,
    @Inject(TelegramPollUpdateService) private readonly pollUpdates: TelegramPollUpdateService,
    @Inject(CurrentWeatherService) private readonly weather: CurrentWeatherService,
  ) {}

  public async getBootstrap(): Promise<Record<string, unknown>> {
    const repositories = readRepositories(this.db);
    const matches = await repositories.matches.list({ telegramChatId: this.config.telegramGroupChatId, archived: false });
    return serializeRestObject({
      owner: { telegramUserId: this.config.telegramOwnerUserId },
      group: {
        telegramChatId: this.config.telegramGroupChatId,
        generalTopicId: this.config.telegramGeneralTopicId,
        weatherTopicId: this.config.telegramChatTopicId,
        timezone: this.config.groupTimezone,
      },
      matches: await Promise.all(matches.map(async (match) => this.matchBody(match, repositories))),
    });
  }

  public async listMatches(query: MatchListQueryDto): Promise<Record<string, unknown>> {
    const repositories = readRepositories(this.db);
    const matches = await repositories.matches.list({
      telegramChatId: this.config.telegramGroupChatId,
      archived: query.archived === true,
      ...(query.venueId === undefined ? {} : { venueId: BigInt(query.venueId) }),
    });
    return serializeRestObject({ matches: await Promise.all(matches.map(async (match) => this.matchBody(match, repositories))) });
  }

  public async getMatch(matchId: bigint): Promise<Record<string, unknown>> {
    try {
      const repositories = readRepositories(this.db);
      const match = await repositories.matches.getById(matchId);
      this.assertAccessibleMatch(match);
      return serializeRestObject({ match: await this.matchBody(match, repositories) });
    } catch (error) {
      throw toRestHttpException(error);
    }
  }

  public async listPollTemplates() {
    try {
      const templates = await new PollTemplatesRepository(this.db).list(this.config.telegramGroupChatId);
      return serializeRestObject({ templates: templates.map(templateBody) });
    } catch (error) {
      throw toRestHttpException(error);
    }
  }

  public async createPollTemplate(actorId: bigint, key: string | undefined, input: PollTemplateWriteDto) {
    const chatId = this.config.telegramGroupChatId;
    return this.mutate(actorId, key, { operation: "create-poll-template", chatId, input }, 201, async ({ pollTemplates }) => {
      const template = await pollTemplates.create(chatId, input);
      return serializeRestObject({ template: templateBody(template) });
    });
  }

  public async updatePollTemplate(
    actorId: bigint, key: string | undefined, ifMatch: string | undefined, id: bigint, input: PollTemplateWriteDto,
  ) {
    const chatId = this.config.telegramGroupChatId;
    const version = parseIfMatch(ifMatch, true);
    return this.mutate(actorId, key, { operation: "update-poll-template", chatId, id, version, input }, 200, async ({ pollTemplates }) => {
      const template = await pollTemplates.update(chatId, id, version, input);
      return serializeRestObject({ template: templateBody(template) });
    });
  }

  public async deletePollTemplate(actorId: bigint, key: string | undefined, ifMatch: string | undefined, id: bigint) {
    const chatId = this.config.telegramGroupChatId;
    const version = parseIfMatch(ifMatch, true);
    return this.mutate(actorId, key, { operation: "delete-poll-template", chatId, id, version }, 200, async ({ pollTemplates }) => {
      await pollTemplates.delete(chatId, id, version);
      return { deleted: true };
    });
  }

  public async listPolls(query: PollListQueryDto): Promise<Record<string, unknown>> {
    try {
      const polls = await new TelegramPollsRepository(this.db).listByChat(this.config.telegramGroupChatId, { archived: query.archived === true });
      return serializeRestObject({ polls: polls.map((poll) => this.pollBody(poll)) });
    } catch (error) {
      throw toRestHttpException(error);
    }
  }

  public async listPollVoteHistory(
    pollId: bigint,
    query: PollVoteHistoryQueryDto,
  ): Promise<Record<string, unknown>> {
    try {
      const polls = new TelegramPollsRepository(this.db);
      this.assertAccessiblePoll(await polls.getById(pollId));
      const limit = query.limit ?? 50;
      const page = await polls.listVoteHistory(pollId, {
        limit: limit + 1,
        ...(query.cursor === undefined ? {} : { beforeId: BigInt(query.cursor) }),
      });
      const events = page.slice(0, limit);
      return serializeRestObject({
        events: events.map((event) => this.pollVoteHistoryEventBody(event)),
        nextCursor: page.length > limit ? events.at(-1)?.id ?? null : null,
        timezone: this.config.groupTimezone,
      });
    } catch (error) {
      throw toRestHttpException(error);
    }
  }

  public async getPollOptionVoters(
    pollId: bigint,
    optionIndex: number,
  ): Promise<PollOptionVotersResponseDto> {
    try {
      const polls = new TelegramPollsRepository(this.db);
      const poll = await polls.getById(pollId);
      this.assertAccessiblePoll(poll);
      const option = poll.options[optionIndex];
      if (!Number.isSafeInteger(optionIndex) || option === undefined) {
        throw restRequestError(400, "POLL_OPTION_INVALID", "Select an existing poll option.");
      }
      if (poll.archivedAt !== null || poll.isAnonymous || poll.publicationState !== "published") {
        throw restRequestError(409, "POLL_VOTERS_UNAVAILABLE", "Voters are available for published non-anonymous polls outside the archive.");
      }

      const answers = await polls.listOptionVoterUsernames(pollId, optionIndex);
      const usernames = new Map<string, string>();
      let withoutUsernameCount = 0;
      for (const username of answers) {
        if (username === null || !/^[a-z0-9_]+$/iu.test(username)) {
          withoutUsernameCount += 1;
          continue;
        }
        usernames.set(username.toLowerCase(), username);
      }
      return {
        usernames: [...usernames.values()].sort((left, right) => left.localeCompare(right, "en")),
        withoutUsernameCount,
        unidentifiedVoteCount: Math.max(0, option.voterCount - answers.length),
      };
    } catch (error) {
      throw toRestHttpException(error);
    }
  }

  public async createPoll(
    actorTelegramUserId: bigint,
    idempotencyKey: string | undefined,
    input: PollCreateDto,
  ): Promise<Record<string, unknown>> {
    let createdPollId: bigint | undefined;
    const body = await this.mutate(actorTelegramUserId, idempotencyKey, { operation: "create-poll", input }, 201, async (repositories) => {
      try {
        const poll = await repositories.polls.create(pollCreationInput(this.config, actorTelegramUserId, input));
        createdPollId = poll.id;
        return serializeRestObject({ poll: this.pollBody(poll) });
      } catch (error) {
        throw toRestHttpException(error);
      }
    });
    const responsePollId = createdPollId ?? pollIdFromResponse(body);
    if (responsePollId === undefined) return body;
    const poll = createdPollId === undefined
      ? await new TelegramPollsRepository(this.db).getById(responsePollId)
      : await this.pollPublication.publishPending(responsePollId);
    return serializeRestObject({ poll: this.pollBody(poll) });
  }

  public async updatePollNotificationSettings(
    actorTelegramUserId: bigint,
    idempotencyKey: string | undefined,
    pollId: bigint,
    input: PollNotificationSettingsUpdateDto,
  ): Promise<Record<string, unknown>> {
    let disabledOptionIndexes: readonly number[] = [];
    let updatedPollId: bigint | undefined;
    const body = await this.mutate(actorTelegramUserId, idempotencyKey, { operation: "update-poll-notification-settings", pollId, input }, 200, async (repositories) => {
      try {
        const current = await repositories.polls.getByIdForUpdate(pollId);
        if (current.telegramChatId !== this.config.telegramGroupChatId) {
          throw toRestHttpException(restRequestError(404, "RESOURCE_NOT_FOUND", "The requested resource was not found."));
        }
        const updated = await repositories.polls.updateNotificationSettings(current, pollNotificationSettingsInput(input));
        disabledOptionIndexes = current.options.flatMap((option, index) => (
          option.notificationEnabled && input.options[index]?.notificationEnabled === false ? [index] : []
        ));
        updatedPollId = updated.id;
        return serializeRestObject({ poll: this.pollBody(updated) });
      } catch (error) {
        throw toRestHttpException(error);
      }
    });
    if (updatedPollId !== undefined && disabledOptionIndexes.length > 0) {
      this.pollUpdates.cancelWithdrawalNotifications(updatedPollId, disabledOptionIndexes);
    }
    return body;
  }

  public async republishPoll(
    actorTelegramUserId: bigint,
    idempotencyKey: string | undefined,
    pollId: bigint,
  ): Promise<Record<string, unknown>> {
    let publicationPollId: bigint | undefined;
    await this.mutate(actorTelegramUserId, idempotencyKey, { operation: "republish-poll", pollId }, 200, async (repositories) => {
      const current = await repositories.polls.getById(pollId);
      if (current.telegramChatId !== this.config.telegramGroupChatId) {
        throw toRestHttpException(restRequestError(404, "RESOURCE_NOT_FOUND", "The requested resource was not found."));
      }
      const poll = await repositories.polls.beginPublicationAttempt(pollId);
      publicationPollId = poll.id;
      return serializeRestObject({ poll: this.pollBody(poll) });
    });
    const poll = publicationPollId === undefined
      ? await new TelegramPollsRepository(this.db).getById(pollId)
      : await this.pollPublication.publishPending(publicationPollId);
    return serializeRestObject({ poll: this.pollBody(poll) });
  }

  public async archivePoll(
    actorTelegramUserId: bigint,
    idempotencyKey: string | undefined,
    pollId: bigint,
  ): Promise<Record<string, unknown>> {
    let archivedPollId: bigint | undefined;
    const body = await this.mutate(actorTelegramUserId, idempotencyKey, { operation: "archive-poll", pollId }, 200, async (repositories) => {
      const current = await repositories.polls.getById(pollId);
      if (current.telegramChatId !== this.config.telegramGroupChatId) {
        throw toRestHttpException(restRequestError(404, "RESOURCE_NOT_FOUND", "The requested resource was not found."));
      }
      let poll = await repositories.polls.archive(pollId);
      if (poll.publicationState === "pending") poll = await repositories.polls.markPublicationCancelled(poll.id);
      archivedPollId = poll.id;
      return serializeRestObject({ poll: this.pollBody(poll) });
    });
    if (archivedPollId !== undefined) await this.pollPublication.deleteArchived(archivedPollId);
    return body;
  }

  public async deleteArchivedPoll(
    actorTelegramUserId: bigint,
    idempotencyKey: string | undefined,
    pollId: bigint,
  ): Promise<Record<string, unknown>> {
    return this.mutate(actorTelegramUserId, idempotencyKey, { operation: "delete-archived-poll", pollId }, 200, async (repositories) => {
      try {
        const current = await repositories.polls.getByIdForUpdate(pollId);
        if (current.telegramChatId !== this.config.telegramGroupChatId) {
          throw toRestHttpException(restRequestError(404, "RESOURCE_NOT_FOUND", "The requested resource was not found."));
        }
        await repositories.polls.deleteArchived(pollId);
        return serializeRestObject({ deleted: true, pollId });
      } catch (error) {
        throw toRestHttpException(error);
      }
    });
  }

  public async createMatch(
    actorTelegramUserId: bigint,
    idempotencyKey: string | undefined,
    input: MatchCreateDto,
  ): Promise<Record<string, unknown>> {
    const scheduledAt = this.toScheduledAt(input.date, input.time);
    const body = await this.mutate(actorTelegramUserId, idempotencyKey, { operation: "create-match", input }, 201, async (repositories) => {
      try {
        const venue = await repositories.venues.getForUpdate(BigInt(input.venueId));
        const match = await repositories.matches.create({
          telegramChatId: this.config.telegramGroupChatId,
          scheduledAt,
          durationMinutes: input.durationMinutes,
          venueId: venue.id,
          ...(input.fieldPriceRubles === undefined ? {} : { fieldPriceRubles: input.fieldPriceRubles }),
          creatorTelegramUserId: actorTelegramUserId,
        });
        await repositories.matchMessages.createPending(match.id, this.config.telegramGroupChatId, this.config.telegramGeneralTopicId);
        await repositories.outbox.insertInTransaction({
          eventType: "publish_public_card",
          deduplicationKey: `match:${match.id.toString(10)}:publish`,
          matchId: match.id,
          telegramChatId: this.config.telegramGroupChatId,
          telegramTopicId: this.config.telegramGeneralTopicId,
        });
        return serializeRestObject({ match: await this.matchBody(match, repositories) });
      } catch (error) {
        throw toRestHttpException(error);
      }
    });
    await this.tryDeliverOutbox();
    return body;
  }

  public async patchMatch(
    actorTelegramUserId: bigint,
    idempotencyKey: string | undefined,
    ifMatch: string | undefined,
    matchId: bigint,
    input: PatchMatchDto,
  ): Promise<Record<string, unknown>> {
    const expectedVersion = parseIfMatch(ifMatch, true);
    if (input.date === undefined && input.time === undefined && input.durationMinutes === undefined && input.venueId === undefined && input.fieldPriceRubles === undefined) {
      throw toRestHttpException(restRequestError(400, "MATCH_PATCH_EMPTY", "Provide at least one match field to update."));
    }
    const body = await this.mutate(actorTelegramUserId, idempotencyKey, { operation: "patch-match", matchId, expectedVersion, input }, 200, async (repositories) => {
      try {
        const current = await repositories.matches.getForUpdate(matchId);
        this.assertCurrentMatch(current);
        const date = input.date ?? calendarDateInTimeZone(current.scheduledAt, this.config.groupTimezone);
        const time = input.time ?? formatTimeInTimeZone(current.scheduledAt, this.config.groupTimezone);
        const venueId = input.venueId === undefined ? undefined : BigInt(input.venueId);
        if (venueId !== undefined) await repositories.venues.getForUpdate(venueId);
        const updated = await repositories.matches.update(matchId, {
          expectedVersion,
          ...(input.date === undefined && input.time === undefined ? {} : { scheduledAt: this.toScheduledAt(date, time) }),
          ...(input.durationMinutes === undefined ? {} : { durationMinutes: input.durationMinutes }),
          ...(venueId === undefined ? {} : { venueId }),
          ...(input.fieldPriceRubles === undefined ? {} : { fieldPriceRubles: input.fieldPriceRubles }),
        });
        const reference = await repositories.matchMessages.findByMatchId(updated.id);
        if (reference?.publicationState === "published") await this.enqueueRefresh(repositories, updated);
        return serializeRestObject({ match: await this.matchBody(updated, repositories) });
      } catch (error) {
        throw toRestHttpException(error);
      }
    });
    await this.tryDeliverOutbox();
    return body;
  }

  public async deleteMatch(
    actorTelegramUserId: bigint,
    idempotencyKey: string | undefined,
    ifMatch: string | undefined,
    matchId: bigint,
  ): Promise<Record<string, unknown>> {
    const expectedVersion = parseIfMatch(ifMatch, true);
    const body = await this.mutate(actorTelegramUserId, idempotencyKey, { operation: "delete-match", matchId, expectedVersion }, 200, async (repositories) => {
      try {
        this.assertCurrentMatch(await repositories.matches.getForUpdate(matchId));
        const deleted = await repositories.matches.requestDeletion(matchId, expectedVersion);
        const reference = await repositories.matchMessages.findByMatchId(matchId);
        await repositories.outbox.insertInTransaction({
          eventType: "delete_public_card",
          deduplicationKey: `match:${matchId.toString(10)}:delete`,
          matchId,
          telegramChatId: deleted.telegramChatId,
          telegramTopicId: reference?.telegramTopicId ?? this.config.telegramGeneralTopicId,
          payload: reference?.telegramMessageId === null || reference?.telegramMessageId === undefined
            ? {}
            : { telegramMessageId: reference.telegramMessageId.toString(10) },
        });
        return serializeRestObject({ deleted: true, matchId });
      } catch (error) {
        throw toRestHttpException(error);
      }
    });
    await this.tryDeliverOutbox();
    return body;
  }

  public async archiveMatch(
    actorTelegramUserId: bigint,
    idempotencyKey: string | undefined,
    ifMatch: string | undefined,
    matchId: bigint,
  ): Promise<Record<string, unknown>> {
    const expectedVersion = parseIfMatch(ifMatch, true);
    const body = await this.mutate(actorTelegramUserId, idempotencyKey, { operation: "archive-match", matchId, expectedVersion }, 200, async (repositories) => {
      try {
        this.assertCurrentMatch(await repositories.matches.getForUpdate(matchId));
        const archived = await repositories.matches.archive(matchId, expectedVersion);
        const reference = await repositories.matchMessages.findByMatchId(matchId);
        if (reference?.telegramMessageId === null) await repositories.matchMessages.markDeleted(matchId);
        await repositories.outbox.insertInTransaction({
          eventType: "delete_public_card",
          deduplicationKey: `match:${matchId.toString(10)}:archive-delete`,
          matchId,
          telegramChatId: archived.telegramChatId,
          telegramTopicId: reference?.telegramTopicId ?? this.config.telegramGeneralTopicId,
          payload: reference?.telegramMessageId === null || reference?.telegramMessageId === undefined
            ? {}
            : { telegramMessageId: reference.telegramMessageId.toString(10) },
        });
        return serializeRestObject({ match: await this.matchBody(archived, repositories) });
      } catch (error) {
        throw toRestHttpException(error);
      }
    });
    await this.tryDeliverOutbox();
    return body;
  }

  public async deleteArchivedMatch(
    actorTelegramUserId: bigint,
    idempotencyKey: string | undefined,
    ifMatch: string | undefined,
    matchId: bigint,
  ): Promise<Record<string, unknown>> {
    const expectedVersion = parseIfMatch(ifMatch, true);
    const body = await this.mutate(actorTelegramUserId, idempotencyKey, { operation: "delete-archived-match", matchId, expectedVersion }, 200, async (repositories) => {
      try {
        const current = await repositories.matches.getForUpdate(matchId);
        this.assertArchivedMatch(current);
        const reference = await repositories.matchMessages.findByMatchId(matchId);
        if (reference?.telegramMessageId !== null && reference?.telegramMessageId !== undefined) {
          await repositories.outbox.insertInTransaction({
            eventType: "delete_public_card",
            deduplicationKey: `archived-match:${matchId.toString(10)}:delete-card`,
            telegramChatId: current.telegramChatId,
            telegramTopicId: reference.telegramTopicId ?? this.config.telegramGeneralTopicId,
            payload: { telegramMessageId: reference.telegramMessageId.toString(10) },
          });
        }
        await repositories.matches.deleteArchived(matchId, expectedVersion);
        return serializeRestObject({ deleted: true, matchId });
      } catch (error) {
        throw toRestHttpException(error);
      }
    });
    await this.tryDeliverOutbox();
    return body;
  }

  public async republishMatch(
    actorTelegramUserId: bigint,
    idempotencyKey: string | undefined,
    ifMatch: string | undefined,
    matchId: bigint,
  ): Promise<Record<string, unknown>> {
    const expectedVersion = parseIfMatch(ifMatch, true);
    const body = await this.mutate(actorTelegramUserId, idempotencyKey, { operation: "republish-match", matchId, expectedVersion }, 200, async (repositories) => {
      try {
        const current = await repositories.matches.getForUpdate(matchId);
        this.assertCurrentMatch(current);
        const match = await repositories.matches.update(matchId, { expectedVersion });
        const reference = await repositories.matchMessages.findByMatchId(match.id);
        if (reference?.publicationState === "published") {
          await this.enqueueRefresh(repositories, match);
        } else if (reference?.publicationState === "failed" || reference?.publicationState === "uncertain") {
          await repositories.matchMessages.resetForRetry(match.id);
          await this.enqueuePublicationRetry(repositories, match);
        } else if (reference === undefined) {
          await repositories.matchMessages.createPending(match.id, this.config.telegramGroupChatId, this.config.telegramGeneralTopicId);
          await this.enqueuePublicationRetry(repositories, match);
        } else {
          throw toRestHttpException(restRequestError(409, "MATCH_PUBLICATION_PENDING", "The match card is already queued for publication."));
        }
        return serializeRestObject({ match: await this.matchBody(match, repositories) });
      } catch (error) {
        throw toRestHttpException(error);
      }
    });
    await this.tryDeliverOutbox();
    return body;
  }

  public async listVenues(): Promise<Record<string, unknown>> {
    try {
      const venues = await new VenuesRepository(this.db).list();
      return serializeRestObject({ venues: venues.map((venue) => this.venueBody(venue)) });
    } catch (error) {
      throw toRestHttpException(error);
    }
  }

  public async createVenue(actorTelegramUserId: bigint, idempotencyKey: string | undefined, input: VenueCreateDto): Promise<Record<string, unknown>> {
    return this.mutate(actorTelegramUserId, idempotencyKey, { operation: "create-venue", input }, 201, async (repositories) => {
      try {
        const venue = await repositories.venues.create(input);
        return serializeRestObject({ venue: this.venueBody(venue) });
      } catch (error) {
        throw toRestHttpException(error);
      }
    });
  }

  public async updateVenue(
    actorTelegramUserId: bigint,
    idempotencyKey: string | undefined,
    ifMatch: string | undefined,
    venueId: bigint,
    input: VenueUpdateDto,
  ): Promise<Record<string, unknown>> {
    const expectedVersion = parseIfMatch(ifMatch, true);
    const body = await this.mutate(actorTelegramUserId, idempotencyKey, { operation: "update-venue", venueId, expectedVersion, input }, 200, async (repositories) => {
      try {
        const venue = await repositories.venues.update(venueId, { ...input, expectedVersion });
        const affectedMatches = await repositories.matches.list({ venueId: venue.id });
        for (const match of affectedMatches) {
          const reference = await repositories.matchMessages.findByMatchId(match.id);
          if (reference?.publicationState === "published") await this.enqueueRefresh(repositories, match);
        }
        return serializeRestObject({ venue: this.venueBody(venue) });
      } catch (error) {
        throw toRestHttpException(error);
      }
    });
    await this.tryDeliverOutbox();
    return body;
  }

  public async deleteVenue(
    actorTelegramUserId: bigint,
    idempotencyKey: string | undefined,
    ifMatch: string | undefined,
    venueId: bigint,
  ): Promise<Record<string, unknown>> {
    const expectedVersion = parseIfMatch(ifMatch, true);
    return this.mutate(actorTelegramUserId, idempotencyKey, { operation: "delete-venue", venueId, expectedVersion }, 200, async (repositories) => {
      try {
        const deleted = await repositories.venues.delete(venueId, expectedVersion);
        return serializeRestObject({ deleted, venueId });
      } catch (error) {
        throw toRestHttpException(error);
      }
    });
  }

  public async sendCurrentWeather(): Promise<Record<string, unknown>> {
    try {
      const weather = await this.weather.sendCurrentWeather();
      return serializeRestObject({ sent: true, observedAt: weather.observedAt });
    } catch {
      throw toRestHttpException(restRequestError(502, "WEATHER_UNAVAILABLE", "Current weather could not be sent. Try again shortly."));
    }
  }

  private async mutate(
    actorTelegramUserId: bigint,
    idempotencyKey: string | undefined,
    request: Record<string, unknown>,
    status: number,
    operation: (repositories: MutationRepositories) => Promise<Record<string, RestJsonValue>>,
  ): Promise<Record<string, unknown>> {
    const key = requiredKey(idempotencyKey);
    try {
      return await withTransaction(this.db, async (repositories) => {
        const begin = await repositories.idempotency.beginInTransaction({
          ownerTelegramUserId: actorTelegramUserId,
          idempotencyKey: key,
          requestHash: canonicalRequestHash(request),
          expiresAt: new Date(Date.now() + IDEMPOTENCY_TTL_MS),
        });
        if (begin.status === "in_progress") {
          throw toRestHttpException(restRequestError(409, "IDEMPOTENCY_IN_PROGRESS", "The same mutation is already being processed."));
        }
        if (begin.status === "replay") {
          if (begin.record.responseBody === null || begin.record.responseStatus === null) {
            throw toRestHttpException(restRequestError(409, "IDEMPOTENCY_RESPONSE_MISSING", "The stored mutation response is unavailable."));
          }
          return begin.record.responseBody;
        }
        const body = await operation(repositories);
        await repositories.idempotency.complete(begin.record.id, { status, body });
        return body;
      });
    } catch (error) {
      throw toRestHttpException(error);
    }
  }

  private async matchBody(match: DbMatch, repositories: ReadRepositories): Promise<Record<string, RestJsonValue>> {
    const [venue, reference] = await Promise.all([
      repositories.venues.getById(match.venueId),
      repositories.matchMessages.findByMatchId(match.id),
    ]);
    return serializeRestObject({
      id: match.id,
      chatId: match.telegramChatId,
      scheduledAt: match.scheduledAt,
      schedule: {
        date: calendarDateInTimeZone(match.scheduledAt, this.config.groupTimezone),
        time: formatTimeInTimeZone(match.scheduledAt, this.config.groupTimezone),
        timezone: this.config.groupTimezone,
      },
      durationMinutes: match.durationMinutes,
      venue: this.venueBody(venue),
      fieldPriceRubles: match.fieldPriceRubles,
      version: match.version,
      creatorTelegramUserId: match.creatorTelegramUserId,
      archivedAt: match.archivedAt,
      deletionRequestedAt: match.deletionRequestedAt,
      createdAt: match.createdAt,
      updatedAt: match.updatedAt,
      publicCard: this.publicCardBody(reference),
    });
  }

  private venueBody(venue: DbVenue): Record<string, RestJsonValue> {
    return serializeRestObject({
      id: venue.id,
      name: venue.name,
      mapUrl: venue.mapUrl,
      venueType: venue.venueType,
      bookingContacts: venue.bookingContacts,
      websiteUrl: venue.websiteUrl,
      version: venue.version,
      createdAt: venue.createdAt,
      updatedAt: venue.updatedAt,
    });
  }

  private pollBody(poll: DbTelegramPoll): Record<string, RestJsonValue> {
    return serializeRestObject({
      id: poll.id,
      question: poll.question,
      options: poll.options,
      notificationThreshold: poll.notificationThreshold,
      isAnonymous: poll.isAnonymous,
      allowsMultipleAnswers: poll.allowsMultipleAnswers,
      allowsRevoting: poll.allowsRevoting,
      publicationState: poll.publicationState,
      closedAt: poll.closedAt,
      archivedAt: poll.archivedAt,
      lastError: poll.lastError,
      createdAt: poll.createdAt,
      updatedAt: poll.updatedAt,
    });
  }

  private pollVoteHistoryEventBody(event: DbTelegramPollVoteEvent): Record<string, RestJsonValue> {
    return serializeRestObject({
      kind: event.kind,
      displayName: event.displayName,
      username: event.username,
      previousOptionIndexes: event.previousSelectedOptionIndexes,
      selectedOptionIndexes: event.selectedOptionIndexes,
      occurredAt: event.occurredAt,
    });
  }

  private publicCardBody(reference: MatchMessage | undefined): Record<string, RestJsonValue> {
    return serializeRestObject({
      publicationState: reference?.publicationState ?? "not_published",
      telegramMessageId: reference?.telegramMessageId ?? null,
      publicationAttemptedAt: reference?.publicationAttemptedAt ?? null,
      lastError: reference?.lastError ?? null,
    });
  }

  private async enqueueRefresh(repositories: Pick<TransactionRepositories, "outbox">, match: DbMatch): Promise<void> {
    await repositories.outbox.insertInTransaction({
      eventType: "refresh_public_card",
      deduplicationKey: `match:${match.id.toString(10)}:refresh:${match.version}`,
      matchId: match.id,
      telegramChatId: match.telegramChatId,
      telegramTopicId: this.config.telegramGeneralTopicId,
    });
  }

  private async enqueuePublicationRetry(repositories: Pick<TransactionRepositories, "outbox">, match: DbMatch): Promise<void> {
    await repositories.outbox.insertInTransaction({
      eventType: "publish_public_card",
      deduplicationKey: `match:${match.id.toString(10)}:publish:${String(match.version)}`,
      matchId: match.id,
      telegramChatId: match.telegramChatId,
      telegramTopicId: this.config.telegramGeneralTopicId,
    });
  }

  private toScheduledAt(date: string, time: string): Date {
    try {
      return parseLocalDateTime(date, time, this.config.groupTimezone);
    } catch {
      throw toRestHttpException(restRequestError(400, "SCHEDULE_INVALID", "Date and time must form a real local time."));
    }
  }

  private assertAccessibleMatch(match: DbMatch): void {
    if (match.telegramChatId !== this.config.telegramGroupChatId || match.deletionRequestedAt !== null) {
      throw toRestHttpException(restRequestError(404, "RESOURCE_NOT_FOUND", "The requested resource was not found."));
    }
  }

  private assertAccessiblePoll(poll: DbTelegramPoll): void {
    if (poll.telegramChatId !== this.config.telegramGroupChatId) {
      throw toRestHttpException(restRequestError(404, "RESOURCE_NOT_FOUND", "The requested resource was not found."));
    }
  }

  private assertCurrentMatch(match: DbMatch): void {
    this.assertAccessibleMatch(match);
    if (match.archivedAt !== null) {
      throw toRestHttpException(restRequestError(404, "RESOURCE_NOT_FOUND", "The requested resource was not found."));
    }
  }

  private assertArchivedMatch(match: DbMatch): void {
    this.assertAccessibleMatch(match);
    if (match.archivedAt === null) {
      throw toRestHttpException(restRequestError(404, "RESOURCE_NOT_FOUND", "The requested resource was not found."));
    }
  }

  private async tryDeliverOutbox(): Promise<void> {
    try {
      await this.bestEffort.dispatch();
    } catch {
      // The durable outbox runner retries delivery without failing the mutation.
    }
  }
}
