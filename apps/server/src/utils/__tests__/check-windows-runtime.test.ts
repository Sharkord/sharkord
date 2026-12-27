import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { getMissingDlls } from '../check-windows-runtime';

// the exit itself only happens on Windows, so only the detection is covered here
describe('check-windows-runtime', () => {
  let systemDir: string;

  beforeEach(async () => {
    systemDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sharkord-dlls-'));
  });

  afterEach(async () => {
    await fs.rm(systemDir, { recursive: true, force: true });
  });

  test('should report every dll when the redistributable is not installed', () => {
    expect(getMissingDlls(systemDir)).toEqual([
      'msvcp140.dll',
      'vcruntime140.dll',
      'vcruntime140_1.dll'
    ]);
  });

  test('should report only the dll an older redistributable lacks', async () => {
    await fs.writeFile(path.join(systemDir, 'msvcp140.dll'), '');
    await fs.writeFile(path.join(systemDir, 'vcruntime140.dll'), '');

    expect(getMissingDlls(systemDir)).toEqual(['vcruntime140_1.dll']);
  });

  test('should report nothing when all of them are installed', async () => {
    await fs.writeFile(path.join(systemDir, 'msvcp140.dll'), '');
    await fs.writeFile(path.join(systemDir, 'vcruntime140.dll'), '');
    await fs.writeFile(path.join(systemDir, 'vcruntime140_1.dll'), '');

    expect(getMissingDlls(systemDir)).toEqual([]);
  });
});
