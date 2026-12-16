import { getPlainTextFromHtml } from '@sharkord/shared';
import { and, desc, eq, inArray, lt, or, sql, type SQL } from 'drizzle-orm';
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
const BATCH_SIZE = 1000; // rows read from the database per round
const MAX_BATCHES = 5; // bounds a search whose glob keeps matching markup only

const GLOB_SPECIAL_CHARS = new Set(['*', '?', '[']);

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;'
};

const normalizeSearchText = (text: string) =>
  text.toLowerCase().replace(/\s+/g, ' ').trim();

const buildCaseInsensitiveGlobPart = (value: string) => {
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

  return pattern;
};

const buildCaseInsensitiveGlob = (value: string) =>
  `*${buildCaseInsensitiveGlobPart(value)}*`;

const buildHtmlGlob = (query: string) => {
  const escaped = query.replace(/[&<>]/g, (char) => HTML_ESCAPES[char]!);
  const words = escaped.split(' ').map(buildCaseInsensitiveGlobPart);

  return `*${words.join('*')}*`;
};

type TSearchMessagesOptions = {
  query: string;
  channelIds: number[];
  limit: number;
  before?: number;
};

type TSearchCursor = { createdAt: number; id: number };

type TSearchMatch = {
  message: typeof messages.$inferSelect;
  channelName: string;
  channelIsDm: boolean;
  plainContent: string;
};

// the glob runs on the stored html, so a tag or a link target can match too.
// the plain text filter drops those, and reading goes on in batches until
// enough real matches are found, so markup cannot crowd them out
const searchMessages = async ({
  query,
  channelIds,
  limit,
  before
}: TSearchMessagesOptions) => {
  const glob = buildHtmlGlob(query);
  const matches: TSearchMatch[] = [];
  let cursor: TSearchCursor | undefined;
  let exhausted = false;

  for (let batch = 0; batch < MAX_BATCHES && matches.length <= limit; batch++) {
    const conditions: (SQL | undefined)[] = [
      inArray(messages.channelId, channelIds),
      sql`${messages.content} GLOB ${glob}`
    ];

    if (before !== undefined) {
      conditions.push(lt(messages.createdAt, before));
    }

    if (cursor) {
      conditions.push(
        or(
          lt(messages.createdAt, cursor.createdAt),
          and(
            eq(messages.createdAt, cursor.createdAt),
            lt(messages.id, cursor.id)
          )
        )
      );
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
      .limit(BATCH_SIZE);

    for (const row of rows) {
      const plainContent = getPlainTextFromHtml(row.message.content ?? '');

      if (normalizeSearchText(plainContent).includes(query)) {
        matches.push({ ...row, plainContent });
      }
    }

    const last = rows[rows.length - 1];

    if (!last || rows.length < BATCH_SIZE) {
      exhausted = true;

      break;
    }

    cursor = { createdAt: last.message.createdAt, id: last.message.id };
  }

  return {
    matches: matches.slice(0, limit),
    truncated: matches.length > limit || !exhausted
  };
};

export {
  buildCaseInsensitiveGlob,
  normalizeSearchText,
  SEARCH_QUERY_MAX_LENGTH,
  SEARCH_QUERY_MIN_LENGTH,
  searchMessages
};
