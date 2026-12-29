import { and, asc, eq, sql } from "drizzle-orm";

import { pollTemplates, type PollTemplate } from "../schema.js";
import { nonEmpty, type DatabaseExecutor } from "./common.js";
import { NotFoundRepositoryError, RepositoryConflictError } from "./errors.js";
import { normalizePollContent, type PollContent } from "./polls.js";

export interface PollTemplateInput extends PollContent {
  readonly name: string;
}

function templateValues(input: PollTemplateInput) {
  return { name: nonEmpty(input.name, "name", 80), ...normalizePollContent(input) };
}

function inChat(chatId: bigint, id: bigint) {
  return and(eq(pollTemplates.telegramChatId, chatId), eq(pollTemplates.id, id));
}

export class PollTemplatesRepository {
  public constructor(private readonly db: DatabaseExecutor) {}

  public async list(chatId: bigint): Promise<PollTemplate[]> {
    return this.db.select().from(pollTemplates).where(eq(pollTemplates.telegramChatId, chatId))
      .orderBy(asc(pollTemplates.name), asc(pollTemplates.id));
  }

  public async create(chatId: bigint, input: PollTemplateInput): Promise<PollTemplate> {
    const [template] = await this.db.insert(pollTemplates)
      .values({ telegramChatId: chatId, ...templateValues(input) }).returning();
    if (template === undefined) throw new Error("Missing inserted poll template");
    return template;
  }

  public async update(chatId: bigint, id: bigint, version: number, input: PollTemplateInput): Promise<PollTemplate> {
    const [template] = await this.db.update(pollTemplates)
      .set({ ...templateValues(input), version: sql`${pollTemplates.version} + 1` })
      .where(and(inChat(chatId, id), eq(pollTemplates.version, version))).returning();
    return template ?? this.throwWriteFailure(chatId, id);
  }

  public async delete(chatId: bigint, id: bigint, version: number): Promise<void> {
    const [deleted] = await this.db.delete(pollTemplates)
      .where(and(inChat(chatId, id), eq(pollTemplates.version, version))).returning({ id: pollTemplates.id });
    if (deleted === undefined) await this.throwWriteFailure(chatId, id);
  }

  private async throwWriteFailure(chatId: bigint, id: bigint): Promise<never> {
    const [current] = await this.db.select({ id: pollTemplates.id }).from(pollTemplates).where(inChat(chatId, id));
    if (current === undefined) throw new NotFoundRepositoryError("Poll template not found");
    throw new RepositoryConflictError("Poll template has changed");
  }
}
