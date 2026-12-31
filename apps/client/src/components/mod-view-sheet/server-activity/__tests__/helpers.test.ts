import { expect, test } from 'bun:test';
import { getActivitySources } from '../helpers';

test('links and files point to the newest visible occurrence, including thread replies', () => {
  const url = 'https://example.com/post';
  const reply = {
    id: 3,
    channelId: 1,
    parentMessageId: 1,
    content: url,
    fileIds: [1, 2]
  };
  const sources = getActivitySources(
    [
      { ...reply, id: 4, channelId: 2, fileIds: [1, 3] },
      reply,
      { ...reply, id: 2, parentMessageId: null }
    ],
    [{ id: 1 }]
  );

  expect(sources.links).toEqual([url]);
  expect(sources.linkSources.get(url)).toBe(reply);
  expect(sources.fileSources.get(1)).toBe(reply);
  expect(sources.fileSources.get(2)).toBe(reply);
  expect(sources.fileSources.has(3)).toBe(false);
});

test('hidden channel links stay listed without a jump target', () => {
  const url = 'https://example.com/hidden';
  const sources = getActivitySources(
    [{ id: 1, channelId: 2, parentMessageId: null, content: url, fileIds: [] }],
    []
  );

  expect(sources.links).toEqual([url]);
  expect(sources.linkSources.has(url)).toBe(false);
});
