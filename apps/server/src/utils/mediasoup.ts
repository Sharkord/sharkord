import { getErrorMessage } from '@sharkord/shared';
import mediasoup from 'mediasoup';
import { config, SERVER_PUBLIC_IP, SERVER_PUBLIC_IPV6 } from '../config.js';
import { getPrivateIp } from '../helpers/network.js';
import { MEDIASOUP_BINARY_PATH } from '../helpers/paths.js';
import { updater } from '../helpers/updater.js';
import { logger } from '../logger.js';
import {
  patchSpawnForMediasoup,
  restoreSpawn
} from './bun-mediasoup-workaround.js';
import { IS_PRODUCTION } from './env.js';

// getrusage only reports the peak, linux is the one place we can easily and cheaply read current memory from /proc
const WORKER_MEMORY_IS_PEAK = process.platform !== 'linux';

let mediaSoupWorker: mediasoup.types.Worker<mediasoup.types.AppData>;
let webRtcServer: mediasoup.types.WebRtcServer<mediasoup.types.AppData>;
let webRtcServerListenInfo: { ip: string; announcedAddress?: string };

const shutdown = () => {
  process.exit(updater.isInstalling() ? 1 : 0);
};

const loadMediasoup = async () => {
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);

  const port = +config.webRtc.port;

  const workerConfig: mediasoup.types.WorkerSettings = {
    logLevel: 'debug',
    workerBin: MEDIASOUP_BINARY_PATH
  };

  logger.debug(
    `Loading mediasoup worker with config ${JSON.stringify(workerConfig, null, 2)}`
  );

  // On Bun/Windows, extra stdio pipes (fd 3/4) are broken (oven-sh/bun#11044).
  // This patches child_process.spawn to use Bun.spawn() for the mediasoup
  // worker, which correctly supports extra stdio pipe handles.
  try {
    patchSpawnForMediasoup();
    mediaSoupWorker = await mediasoup.createWorker(workerConfig);
  } catch (error) {
    logger.error('Failed to load mediasoup worker: %s', getErrorMessage(error));
  } finally {
    restoreSpawn();
  }

  mediaSoupWorker.on('died', (error) => {
    logger.error('Mediasoup worker died: %s', getErrorMessage(error));

    setTimeout(() => process.exit(0), 2000);
  });

  logger.debug('Mediasoup worker loaded, pid: %d', mediaSoupWorker.pid);

  if (IS_PRODUCTION) {
    const announcedAddress = SERVER_PUBLIC_IP;
    const listenInfos: mediasoup.types.TransportListenInfo[] = [
      { protocol: 'udp', ip: '0.0.0.0', announcedAddress, port },
      { protocol: 'tcp', ip: '0.0.0.0', announcedAddress, port }
    ];

    if (SERVER_PUBLIC_IPV6) {
      const flags = { ipv6Only: true };

      listenInfos.push(
        {
          protocol: 'udp',
          ip: '::',
          announcedAddress: SERVER_PUBLIC_IPV6,
          port,
          flags
        },
        {
          protocol: 'tcp',
          ip: '::',
          announcedAddress: SERVER_PUBLIC_IPV6,
          port,
          flags
        }
      );
    }

    webRtcServer = await mediaSoupWorker.createWebRtcServer({ listenInfos });

    webRtcServerListenInfo = { ip: '0.0.0.0', announcedAddress };

    logger.debug(
      `WebRtcServer created on port ${port} with announcedAddress ${announcedAddress} and IPv6 announcedAddress ${SERVER_PUBLIC_IPV6 ?? 'disabled'}`
    );
  } else {
    // workaround to get firefox working in dev mode (announce LAN address if available)
    const announcedAddress = await getPrivateIp();
    const ip = announcedAddress ? '0.0.0.0' : '127.0.0.1';

    webRtcServer = await mediaSoupWorker.createWebRtcServer({
      listenInfos: [
        { protocol: 'udp', ip, announcedAddress, port },
        { protocol: 'tcp', ip, announcedAddress, port }
      ]
    });

    webRtcServerListenInfo = { ip: '127.0.0.1' };

    logger.debug(
      `WebRtcServer created on ${ip}:${port} with announcedAddress ${announcedAddress ?? 'none'} (dev mode)`
    );
  }
};

export {
  loadMediasoup,
  mediaSoupWorker,
  webRtcServer,
  webRtcServerListenInfo,
  WORKER_MEMORY_IS_PEAK
};
