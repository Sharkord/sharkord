import fs from 'fs';
import path from 'path';
import { logger } from '../logger';

const VC_REDIST_URL = 'https://aka.ms/vs/17/release/vc_redist.x64.exe';

const REQUIRED_DLLS = [
  'msvcp140.dll',
  'vcruntime140.dll',
  'vcruntime140_1.dll'
];

const getMissingDlls = (systemDir: string) =>
  REQUIRED_DLLS.filter((dll) => !fs.existsSync(path.join(systemDir, dll)));

const checkWindowsRuntime = () => {
  if (process.platform !== 'win32') return;

  const systemRoot = process.env.SystemRoot ?? 'C:\\Windows';
  const missingDlls = getMissingDlls(path.join(systemRoot, 'System32'));

  if (missingDlls.length === 0) return;

  logger.error(
    'Sharkord needs the Microsoft Visual C++ Redistributable (x64), missing: %s. Install it from %s and start Sharkord again.',
    missingDlls.join(', '),
    VC_REDIST_URL
  );

  if (process.stdin.isTTY) {
    alert('Press Enter to exit');
  }

  process.exit(1);
};

export { checkWindowsRuntime, getMissingDlls };
