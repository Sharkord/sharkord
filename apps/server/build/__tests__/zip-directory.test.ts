import { afterEach, beforeEach, expect, test } from 'bun:test';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { zipDirectory } from '../helpers';

let dir: string;

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sharkord-zip-'));
});

afterEach(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

test('should pack every file of a directory, nested, hidden, empty and binary ones included', async () => {
  const srcDir = path.join(dir, 'src');
  const zipPath = path.join(dir, 'out.zip');

  const contents: Record<string, Uint8Array> = {
    'index.html': Buffer.from('<html></html>'),
    'assets/nested/app.js.br': crypto.getRandomValues(new Uint8Array(4096)),
    '.hidden': Buffer.from('hidden'),
    empty: new Uint8Array()
  };

  for (const [filePath, content] of Object.entries(contents)) {
    await Bun.write(path.join(srcDir, filePath), content);
  }

  await zipDirectory(srcDir, zipPath);

  const archive = new Bun.Archive(Bun.file(zipPath), { format: 'zip' });
  const files = await archive.files();

  expect([...files.keys()].sort()).toEqual(Object.keys(contents).sort());

  for (const [filePath, content] of Object.entries(contents)) {
    const file = files.get(filePath);

    expect(await file?.bytes()).toEqual(new Uint8Array(content));
  }
});
