import { RateLimiter, type TFile } from '@sharkord/shared';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db';
import { getChannelsForUser } from '../../db/queries/channels';
import {
  buildCaseInsensitiveGlob,
  SEARCH_QUERY_MAX_LENGTH,
  SEARCH_QUERY_MIN_LENGTH,
  searchMessages
} from '../../db/queries/search-messages';
import { getSettings } from '../../db/queries/server';
import { channels, files, messageFiles, messages } from '../../db/schema';
import { attachFileToken } from '../../helpers/files-crypto';
import { invariant } from '../../utils/invariant';
import { protectedProcedure } from '../../utils/trpc';

const MESSAGES_LIMIT = 25;
const FILES_LIMIT = 25;

const searchMessagesRoute = protectedProcedure
  .meta({ rateLimit: RateLimiter.SEARCH })
  .input(
    z.object({
      query: z
        .string()
        .trim()
        .toLowerCase()
        .min(SEARCH_QUERY_MIN_LENGTH)
        .max(SEARCH_QUERY_MAX_LENGTH)
    })
  )
  .query(async ({ ctx, input }) => {
    const settings = await getSettings();

    invariant(settings.enableSearch, {
      code: 'FORBIDDEN',
      message: 'Search is disabled on this server'
    });

    const accessibleChannels = await getChannelsForUser(ctx.userId);

    const accessibleChannelIds = accessibleChannels
      .filter((channel) => !channel.isDm)
      .map((channel) => channel.id);

    if (accessibleChannelIds.length === 0) {
      return {
        messages: [],
        files: [],
        truncated: false
      };
    }

    const [
      { matches: matchedMessages, truncated: messagesTruncated },
      fileRows
    ] = await Promise.all([
      searchMessages({
        query: input.query,
        channelIds: accessibleChannelIds,
        limit: MESSAGES_LIMIT
      }),
      db
        .select({
          file: files,
          messageId: messages.id,
          channelId: messages.channelId,
          messageContent: messages.content,
          messageCreatedAt: messages.createdAt,
          channelName: channels.name,
          channelIsDm: channels.isDm
        })
        .from(messageFiles)
        .innerJoin(files, eq(files.id, messageFiles.fileId))
        .innerJoin(messages, eq(messages.id, messageFiles.messageId))
        .innerJoin(channels, eq(channels.id, messages.channelId))
        .where(
          and(
            inArray(messages.channelId, accessibleChannelIds),
            sql`${files.originalName} GLOB ${buildCaseInsensitiveGlob(input.query)}`
          )
        )
        .orderBy(desc(messages.createdAt))
        .limit(FILES_LIMIT + 1)
    ]);

    const matchedMessageIds = matchedMessages.map((row) => row.message.id);

    const attachedFileRows =
      matchedMessageIds.length > 0
        ? await db
            .select({
              messageId: messageFiles.messageId,
              file: files
            })
            .from(messageFiles)
            .innerJoin(files, eq(files.id, messageFiles.fileId))
            .where(inArray(messageFiles.messageId, matchedMessageIds))
        : [];

    const filesByMessageId = new Map<number, TFile[]>();

    for (const row of attachedFileRows) {
      const list = filesByMessageId.get(row.messageId) ?? [];

      list.push({ ...row.file });
      filesByMessageId.set(row.messageId, list);
    }

    const matchedMessagesWithFiles = matchedMessages.map((row) => {
      const attachedFiles = filesByMessageId.get(row.message.id) ?? [];

      const preparedFiles = attachedFiles.map((file) =>
        attachFileToken(
          file,
          settings.storageSignedUrlsEnabled,
          settings.storageSignedUrlsTtlSeconds
        )
      );

      return {
        ...row.message,
        channelName: row.channelName,
        channelIsDm: row.channelIsDm,
        plainContent: row.plainContent,
        files: preparedFiles,
        reactions: []
      };
    });

    const page = fileRows.slice(0, FILES_LIMIT);
    const matchedFiles = page.map((row) => {
      const file = attachFileToken(
        row.file,
        settings.storageSignedUrlsEnabled,
        settings.storageSignedUrlsTtlSeconds
      );

      return {
        file,
        messageId: row.messageId,
        channelId: row.channelId,
        messageContent: row.messageContent,
        messageCreatedAt: row.messageCreatedAt,
        channelName: row.channelName,
        channelIsDm: row.channelIsDm
      };
    });

    const truncated = messagesTruncated || fileRows.length > FILES_LIMIT;

    return {
      messages: matchedMessagesWithFiles,
      files: matchedFiles,
      truncated
    };
  });

export { searchMessagesRoute };
