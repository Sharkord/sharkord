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
