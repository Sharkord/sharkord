import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  spyOn,
  test
} from 'bun:test';
import { eq } from 'drizzle-orm';
import { tdb } from '../../../__tests__/setup';
import { messages, settings } from '../../../db/schema';
import * as network from '../../../helpers/network';
import { processMessageMetadata } from '../get-message-metadata';
import { createOpenGraphMetadata, getDirectMediaMetaFromUrl } from '../helpers';

const insertMessage = async (content: string) => {
  const [row] = await tdb
    .insert(messages)
    .values({
      channelId: 1,
      userId: 1,
      content,
      metadata: null,
      createdAt: Date.now()
    })
    .returning();

  return row!.id;
};

const storedMetadata = async (messageId: number) => {
  const row = await tdb
    .select({ metadata: messages.metadata })
    .from(messages)
    .where(eq(messages.id, messageId))
    .get();

  return row?.metadata ?? null;
};

// a literal address is refused before anything is fetched, and a media extension resolves from
// the url alone, so both sides of this run without touching the network. what cannot be tested
// here is the dns path, which needs a hostname that really resolves into a reserved range
describe('link preview ssrf guard', () => {
  test('should refuse a link pointing straight at a private address', async () => {
    const content = 'look at http://10.0.0.1/photo.png';
    const messageId = await insertMessage(content);

    const result = await processMessageMetadata(content, messageId);

    expect(result).toBeUndefined();
    expect(await storedMetadata(messageId)).toBeNull();
  });

  test('should refuse a link pointing at the carrier grade nat range', async () => {
    const content = 'look at http://100.64.0.1/photo.png';
    const messageId = await insertMessage(content);

    const result = await processMessageMetadata(content, messageId);

    expect(result).toBeUndefined();
    expect(await storedMetadata(messageId)).toBeNull();
  });

  test('should refuse a link pointing at the cloud metadata endpoint', async () => {
    const content = 'look at http://169.254.169.254/latest/meta-data.png';
    const messageId = await insertMessage(content);

    const result = await processMessageMetadata(content, messageId);

    expect(result).toBeUndefined();
    expect(await storedMetadata(messageId)).toBeNull();
  });

  test('should still build metadata for a routable address', async () => {
    const content = 'look at http://93.184.216.34/photo.png';
    const messageId = await insertMessage(content);

    const result = await processMessageMetadata(content, messageId);

    expect(result).toBeDefined();
    expect(await storedMetadata(messageId)).not.toBeNull();
  });
});

describe('link previews after an edit', () => {
  test('should drop the previews once the links are edited out', async () => {
    const content = 'look at http://93.184.216.34/photo.png';
    const messageId = await insertMessage(content);

    await processMessageMetadata(content, messageId);

    expect(await storedMetadata(messageId)).not.toBeNull();

    const result = await processMessageMetadata('no links anymore', messageId);

    expect(result).toBeDefined();
    expect(await storedMetadata(messageId)).toBeNull();
  });

  test('should leave a message without previews untouched', async () => {
    const content = 'no links here';
    const messageId = await insertMessage(content);

    const result = await processMessageMetadata(content, messageId);

    expect(result).toBeUndefined();
    expect(await storedMetadata(messageId)).toBeNull();
  });
});

describe('link previews setting', () => {
  test('should not build previews while link previews are off', async () => {
    await tdb.update(settings).set({ enableLinkPreviews: false });

    const content = 'look at http://93.184.216.34/photo.png';
    const messageId = await insertMessage(content);

    const result = await processMessageMetadata(content, messageId);

    expect(result).toBeUndefined();
    expect(await storedMetadata(messageId)).toBeNull();
  });
});

// passes the public check as the upstream address but has no real dns record, so a
// preview can only be fetched by connecting to the address the check returned. the
// redirect to `localhost` goes through the real check and stands in for an internal host
const PREVIEW_HOST = 'preview.invalid';

let upstream: ReturnType<typeof Bun.serve>;
let previewUrl: string;

beforeAll(() => {
  upstream = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    fetch: (req) => {
      const { pathname } = new URL(req.url);

      if (!req.headers.get('host')?.startsWith(`${PREVIEW_HOST}:`)) {
        return new Response('wrong host', { status: 404 });
      }

      switch (pathname) {
        case '/page':
          return new Response(
            '<html><head><title>fetched page</title></head></html>',
            { headers: { 'Content-Type': 'text/html' } }
          );
        case '/to-public':
          return Response.redirect(`${previewUrl}/page`, 302);
        case '/to-private':
          return Response.redirect(
            `http://localhost:${upstream.port}/page`,
            302
          );
        default:
          return new Response('not found', { status: 404 });
      }
    }
  });

  previewUrl = `http://${PREVIEW_HOST}:${upstream.port}`;
});

afterAll(() => {
  upstream.stop(true);
});

describe('link preview fetching', () => {
  beforeEach(() => {
    const originalResolve = network.resolvePublicAddress;

    spyOn(network, 'resolvePublicAddress').mockImplementation((hostname) => {
      if (hostname === PREVIEW_HOST) return Promise.resolve('127.0.0.1');

      return originalResolve(hostname);
    });
  });

  test('should connect to the checked address instead of resolving the host again', async () => {
    const content = `look at ${previewUrl}/page`;
    const messageId = await insertMessage(content);

    await processMessageMetadata(content, messageId);

    const metadata = await storedMetadata(messageId);

    expect(metadata?.[0]).toMatchObject({
      kind: 'open_graph',
      title: 'fetched page'
    });
  });

  test('should refuse a public link that redirects to a private address', async () => {
    const content = `look at ${previewUrl}/to-private`;
    const messageId = await insertMessage(content);

    const result = await processMessageMetadata(content, messageId);

    expect(result).toBeUndefined();
    expect(await storedMetadata(messageId)).toBeNull();
  });

  test('should follow a redirect that stays on a public address', async () => {
    const content = `look at ${previewUrl}/to-public`;
    const messageId = await insertMessage(content);

    await processMessageMetadata(content, messageId);

    const metadata = await storedMetadata(messageId);

    expect(metadata?.[0]).toMatchObject({
      kind: 'open_graph',
      title: 'fetched page'
    });
  });
});

describe('message metadata normalization', () => {
  test('normalizes link-preview-js style previews into open graph metadata', () => {
    const metadata = createOpenGraphMetadata(
      {
        title: 'Example page',
        siteName: 'Example',
        description: 'A useful preview.',
        mediaType: 'website',
        images: ['https://example.com/cover.png'],
        favicons: ['https://example.com/favicon.ico']
      },
      'https://example.com/article'
    );

    expect(metadata).toEqual({
      kind: 'open_graph',
      url: 'https://example.com/article',
      title: 'Example page',
      siteName: 'Example',
      description: 'A useful preview.',
      mediaType: 'website',
      images: ['https://example.com/cover.png'],
      videos: undefined,
      favicons: ['https://example.com/favicon.ico']
    });
  });

  test('normalizes open-graph-scraper style previews and resolves relative urls', () => {
    const metadata = createOpenGraphMetadata(
      {
        ogTitle: 'OG title',
        ogSiteName: 'OG site',
        ogDescription: 'OG description',
        ogType: 'article',
        ogImage: [{ url: '/cover.png' }],
        favicon: '/favicon.ico'
      },
      'https://example.com/posts/123'
    );

    expect(metadata).toEqual({
      kind: 'open_graph',
      url: 'https://example.com/posts/123',
      title: 'OG title',
      siteName: 'OG site',
      description: 'OG description',
      mediaType: 'article',
      images: ['https://example.com/cover.png'],
      videos: undefined,
      favicons: ['https://example.com/favicon.ico']
    });
  });

  test('drops image, video and favicon urls that are not http or https', () => {
    const metadata = createOpenGraphMetadata(
      {
        title: 'Example page',
        images: ['javascript:alert(1)', 'https://example.com/cover.png'],
        videos: ['data:video/mp4;base64,AAAA'],
        favicons: ['data:image/png;base64,AAAA', 'file:///etc/passwd']
      },
      'https://example.com/article'
    );

    expect(metadata?.images).toEqual(['https://example.com/cover.png']);
    expect(metadata?.videos).toBeUndefined();
    expect(metadata?.favicons).toBeUndefined();
  });

  test('skips previews without renderable open graph content', () => {
    const metadata = createOpenGraphMetadata(
      {
        mediaType: 'website'
      },
      'https://example.com/article'
    );

    expect(metadata).toBeUndefined();
  });

  test('detects direct media links from file extensions', () => {
    expect(
      getDirectMediaMetaFromUrl(new URL('https://example.com/photo.jpeg'))
    ).toEqual({
      isDirectMediaLink: true,
      mediaType: 'image'
    });

    expect(
      getDirectMediaMetaFromUrl(new URL('https://example.com/page'))
    ).toEqual({
      isDirectMediaLink: false,
      mediaType: 'none'
    });
  });
});
