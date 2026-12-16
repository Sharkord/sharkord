import { getPlainTextFromHtml } from '@sharkord/shared';
import { and, desc, eq, inArray, lt, sql } from 'drizzle-orm';
import { db } from '..';
import { channels, messages } from '../schema';

// this search is pretty basic and it CAN be optimized, however it might not be worth it
// some things things we can do:
// check https://sqlite.org/fts5.html for full text search capabilities, but it might be an overkill and add complexity to the codebase
// save an already pre-processed plain text version of the message content in the database to avoid having to do it in JS and speed up the search (this would require updating the existing messages and keeping it in sync for new messages, but it would make the search much faster and more accurate)
// for files the same applies, we could save a pre-processed version of the original name in lowercase to speed up the search and make it more accurate
// however, the quick test I did with close to 10k messages the request was taking around 4-8 ms, which is more than good enough

const SEARCH_QUERY_MIN_LENGTH = 2; // minimum length for search query to prevent too broad searches
const SEARCH_QUERY_MAX_LENGTH = 24; // maximum length for search query to prevent performance issues and potential abuse
const MESSAGE_FETCH_MULTIPLIER = 4; // multiplier to fetch more messages than requested to account for filtering after fetching from the database
const MAX_MESSAGE_FETCH_LIMIT = 100; // absolute maximum number of messages to fetch from the database before filtering, to prevent performance issues

const GLOB_SPECIAL_CHARS = new Set(['*', '?', '[']);

const buildCaseInsensitiveGlob = (value: string) => {
  let pattern = '';

  for (const char of value) {
    const upper = char.toUpperCase();

    if (upper !== char && [...upper].length === 1) {
      pattern += `[${char}${upper}]`;
    } else if (GLOB_SPECIAL_CHARS.has(char)) {
      pattern += `[${char}]`;
    } else {
      pattern += char;
    }
  }

  return `*${pattern}*`;
};

type TSearchMessagesOptions = {
  // trimmed and lowercased
  query: string;
  channelIds: number[];
  limit: number;
  before?: number;
};

// the glob runs on the stored html, so tags and attributes can match too: the
// plain text filter afterwards drops those, which is why more rows are fetched
// than asked for
const searchMessages = async ({
  query,
  channelIds,
  limit,
  before
}: TSearchMessagesOptions) => {
  const fetchLimit = Math.min(
    limit * MESSAGE_FETCH_MULTIPLIER,
    MAX_MESSAGE_FETCH_LIMIT
  );

  const conditions = [
    inArray(messages.channelId, channelIds),
    sql`${messages.content} GLOB ${buildCaseInsensitiveGlob(query)}`
  ];

  if (before !== undefined) {
    conditions.push(lt(messages.createdAt, before));
  }

  const rows = await db
    .select({
      message: messages,
      channelName: channels.name,
      channelIsDm: channels.isDm
    })
    .from(messages)
    .innerJoin(channels, eq(channels.id, messages.channelId))
    .where(and(...conditions))
    .orderBy(desc(messages.createdAt), desc(messages.id))
    .limit(fetchLimit);

  const matches = rows
    .map((row) => ({
      ...row,
      plainContent: getPlainTextFromHtml(row.message.content ?? '').trim()
    }))
    .filter(({ plainContent }) => plainContent.toLowerCase().includes(query))
    .slice(0, limit);

  return {
    matches,
    truncated: rows.length >= fetchLimit || matches.length >= limit
  };
};

export {
  buildCaseInsensitiveGlob,
  SEARCH_QUERY_MAX_LENGTH,
  SEARCH_QUERY_MIN_LENGTH,
  searchMessages
};
