import { z } from 'zod';
import { IpcChannel } from '../../shared/constants';
import { defineIpc } from './define-ipc';
import { handleIpc } from './handle-ipc';
import type { TIpcContext } from './types';

const revokeLinkSchemeCall = defineIpc({
  channel: IpcChannel.REVOKE_LINK_SCHEME,
  args: z.tuple([z.string().max(200), z.string().max(200)]),
  result: z.void()
});

const registerRevokeLinkScheme = ({ controller, isShell }: TIpcContext) => {
  handleIpc(
    revokeLinkSchemeCall,
    (serverId, protocol) => {
      controller.revokeLinkScheme(serverId, protocol);
    },
    isShell
  );
};

export { registerRevokeLinkScheme, revokeLinkSchemeCall };
