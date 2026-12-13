import type { BrowserWindow } from 'electron';
import type { TServer } from '../../shared/types';
import { showConfirmDialog } from '../dialogs/show-confirm-dialog';
import { i18n } from '../i18n';
import { createLogger } from '../logs/logger';
import type { TServerController } from './server-controller';

const serversLogger = createLogger('servers');

const confirmExternalLink = async (
  win: BrowserWindow,
  controller: TServerController,
  server: TServer,
  url: string
) => {
  const { protocol } = new URL(url);

  if (controller.isLinkSchemeAllowed(server.id, protocol)) {
    return true;
  }

  const { isConfirmed, isChecked } = await showConfirmDialog(win, {
    type: 'warning',
    message: i18n.t('externalLinkDialog.title'),
    detail: i18n.t('externalLinkDialog.message', { url }),
    confirmLabel: i18n.t('externalLinkDialog.open'),
    cancelLabel: i18n.t('externalLinkDialog.cancel'),
    checkboxLabel: i18n.t('externalLinkDialog.alwaysAllow', {
      name: server.name,
      scheme: protocol.slice(0, -1)
    })
  });

  if (isConfirmed && isChecked) {
    controller.allowLinkScheme(server.id, protocol);

    serversLogger.info('link scheme always allowed', {
      serverId: server.id,
      scheme: protocol
    });
  }

  return isConfirmed;
};

export { confirmExternalLink };
