import { getPlainTextFromHtml, type TMessagesCursor } from '@sharkord/shared';
import { and, desc, eq, inArray, sql, type SQL } from 'drizzle-orm';
import { db } from '..';
import { channels, messages } from '../schema';
import { olderThanCursor } from './messages';

// this search is pretty basic and it CAN be optimized, however it might not be worth it
// some things things we can do:
// check https://sqlite.org/fts5.html for full text search capabilities, but it might be an overkill and add complexity to the codebase
// save an already pre-processed plain text version of the message content in the database to avoid having to do it in JS and speed up the search (this would require updating the existing messages and keeping it in sync for new messages, but it would make the search much faster and more accurate)
// for files the same applies, we could save a pre-processed version of the original name in lowercase to speed up the search and make it more accurate
// however, the quick test I did with close to 10k messages the request was taking around 4-8 ms, which is more than good enough

const SEARCH_QUERY_MIN_LENGTH = 2; // minimum length for search query to prevent too broad searches
const SEARCH_QUERY_MAX_LENGTH = 24; // maximum length for search query to prevent performance issues and potential abuse
const BATCH_SIZE = 1000; // rows read per round once markup got in the way of the first one
const MAX_BATCHES = 5; // bounds a search whose glob keeps matching markup only

const GLOB_SPECIAL_CHARS = new Set(['*', '?', '[']);

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;'
};

// formatting can split a word in the stored html (hel<strong>lo</strong>), so
// these tags are dropped before matching. the sanitizer never lets them keep an
// attribute, so the bare tag is the only form they are stored in
const INLINE_TAGS = [
  '<strong>',
  '</strong>',
  '<em>',
  '</em>',
  '<code>',
  '</code>'
];

const contentWithoutInlineTags = INLINE_TAGS.reduce<SQL>(
  (expression, tag) => sql`replace(${expression}, ${tag}, '')`,
  sql`${messages.content}`
);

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
  before?: TMessagesCursor;
};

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
  const normalizedQuery = normalizeSearchText(query);
  const glob = buildHtmlGlob(normalizedQuery);
  const matches: TSearchMatch[] = [];
  let cursor = before;
  let exhausted = false;

  for (let batch = 0; batch < MAX_BATCHES && matches.length <= limit; batch++) {
    // the glob rarely matches markup alone, so the first round asks for just
    // enough rows to fill the page and tell whether there is more
    const size = batch === 0 ? limit + 1 : BATCH_SIZE;
    const conditions: (SQL | undefined)[] = [
      inArray(messages.channelId, channelIds),
      sql`${contentWithoutInlineTags} GLOB ${glob}`
    ];

    if (cursor) {
      conditions.push(olderThanCursor(cursor));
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
      .limit(size);

    for (const row of rows) {
      // one past the limit is all truncated needs, the rest would be wasted work
      if (matches.length > limit) break;

      const plainContent = getPlainTextFromHtml(row.message.content ?? '');

      if (normalizeSearchText(plainContent).includes(normalizedQuery)) {
        matches.push({ ...row, plainContent });
      }
    }

    const last = rows[rows.length - 1];

    if (!last || rows.length < size) {
      exhausted = true;

      break;
    }

    cursor = { createdAt: last.message.createdAt, id: last.message.id };
  }

  const page = matches.slice(0, limit);
  const truncated = matches.length > limit || !exhausted;
  let nextBefore: number | undefined;

  if (matches.length > limit) {
    nextBefore = page[limit - 1]?.message.id;
  } else if (!exhausted) {
    // a scan can hit the batch limit without a single visible text match
    nextBefore = cursor?.id;
  }

  return { matches: page, truncated, nextBefore };
};

export {
  buildCaseInsensitiveGlob,
  normalizeSearchText,
  SEARCH_QUERY_MAX_LENGTH,
  SEARCH_QUERY_MIN_LENGTH,
  searchMessages
};
