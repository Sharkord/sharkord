import { showDialog, showError } from '@/helpers/dialog';
import { i18n } from '@/i18n';
import { classifyLink } from '@sharkord/shared';
import { Linking } from 'react-native';

const open = async (url: string) => {
  try {
    await Linking.openURL(url);
  } catch (error) {
    showError(error);
  }
};

export const openLink = async (url: string) => {
  const kind = classifyLink(url);

  if (kind === 'blocked') return;

  if (kind === 'web') {
    open(url);

    return;
  }

  const isConfirmed = await showDialog({
    title: i18n.t('externalLinkDialog.title'),
    message: url,
    confirmLabel: i18n.t('externalLinkDialog.open'),
    cancelLabel: i18n.t('externalLinkDialog.cancel')
  });

  if (!isConfirmed) return;

  open(url);
};
