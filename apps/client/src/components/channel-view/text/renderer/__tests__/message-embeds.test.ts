import { describe, expect, test } from 'bun:test';
import { buildMessageEmbeds, extractLinkHrefs } from '../helpers';
import type { TFoundOpenGraph } from '../types';

const preview = (url: string): TFoundOpenGraph => ({
  key: `open-graph:${url}`,
  url,
  hostname: new URL(url).hostname,
  title: url
});

describe('buildMessageEmbeds', () => {
  test('should find youtube links nested inside a paragraph', () => {
    const embeds = buildMessageEmbeds(
      extractLinkHrefs(
        '<p>look <a href="https://youtu.be/abc123">here</a> and <strong><a href="https://www.youtube.com/watch?v=def456">here</a></strong></p>'
      ),
      []
    );

    expect(embeds.map(({ key }) => key)).toEqual([
      'youtube:abc123',
      'youtube:def456'
    ]);
  });

  test('should return each video once', () => {
    const embeds = buildMessageEmbeds(
      extractLinkHrefs(
        '<p><a href="https://youtu.be/abc123">a</a> <a href="https://www.youtube.com/watch?v=abc123">b</a></p>'
      ),
      []
    );

    expect(embeds).toHaveLength(1);
  });

  test('should ignore links without a preview and invalid hrefs', () => {
    const embeds = buildMessageEmbeds(
      extractLinkHrefs(
        '<p><a href="https://example.com">a</a> <a href="not a url">b</a></p>'
      ),
      []
    );

    expect(embeds).toEqual([]);
  });

  test('should keep the order of the links in the message', () => {
    const github = preview('https://github.com/sharkord/sharkord');
    const bun = preview('https://bun.sh/');

    const embeds = buildMessageEmbeds(
      extractLinkHrefs(
        '<p><a href="https://bun.sh">a</a> <a href="https://youtu.be/abc123">b</a> <a href="https://github.com/sharkord/sharkord">c</a></p>'
      ),
      [github, bun]
    );

    expect(embeds.map(({ key }) => key)).toEqual([
      bun.key,
      'youtube:abc123',
      github.key
    ]);
  });

  test('should put previews of urls that are not links last', () => {
    const linked = preview('https://bun.sh/');
    const bare = preview('https://github.com/sharkord/sharkord');

    const embeds = buildMessageEmbeds(
      extractLinkHrefs('<p><a href="https://bun.sh/">a</a></p>'),
      [bare, linked]
    );

    expect(embeds.map(({ key }) => key)).toEqual([linked.key, bare.key]);
  });
});

describe('plugin link previews', () => {
  const message = { id: 2, channelId: 3, userId: 4, metadata: [] };
  const provider = {
    id: 'docs',
    matches: (url: URL) => url.hostname === 'docs.example',
    component: () => null
  };

  test('uses the first matching provider once, retaining the native key and metadata', () => {
    const docs = preview('https://docs.example/api');
    const other = preview('https://other.example/');
    const broken = {
      ...provider,
      id: 'broken',
      matches: () => {
        throw new Error('invalid matcher');
      }
    };
    const providers = [
      { pluginId: 'first', renderers: [broken, provider] },
      { pluginId: 'second', renderers: [provider] }
    ];

    const embeds = buildMessageEmbeds(
      [docs.url, docs.url + '#section', other.url],
      [other, docs],
      { providers, message }
    );

    expect(embeds).toHaveLength(2);
    expect(embeds[0]).toMatchObject({
      key: docs.key,
      type: 'plugin',
      pluginId: 'first',
      props: { messageId: 2, channelId: 3, userId: 4, preview: docs }
    });
    expect(embeds[1]).toMatchObject({ type: 'open_graph', preview: other });
  });

  test('keeps native media and YouTube and skips invalid or non-web destinations', () => {
    const providers = [
      { pluginId: 'all', renderers: [{ ...provider, matches: () => true }] }
    ];
    const url = 'https://docs.example/image';
    const embeds = buildMessageEmbeds(
      [
        url,
        'https://youtu.be/abc123',
        'mailto:test@example.org',
        'https://',
        'relative'
      ],
      [],
      {
        providers,
        message: {
          ...message,
          metadata: [{ kind: 'media', mediaType: 'image', url }]
        }
      }
    );

    expect(embeds).toEqual([
      { type: 'youtube', videoId: 'abc123', key: 'youtube:abc123' }
    ]);
  });
});
