import { i18n } from '@/i18n';
import { classifyLink } from '@sharkord/shared';
import { Alert, Linking } from 'react-native';

const open = async (url: string) => {
  try {
    await Linking.openURL(url);
  } catch (error) {
    console.error(error);
    Alert.alert(i18n.t('somethingWentWrong'));
  }
};

export const openLink = (url: string) => {
  const kind = classifyLink(url);

  if (kind === 'blocked') return;

  if (kind === 'web') {
    open(url);

    return;
  }

  Alert.alert(i18n.t('externalLinkDialog.title'), url, [
    { text: i18n.t('externalLinkDialog.cancel'), style: 'cancel' },
    { text: i18n.t('externalLinkDialog.open'), onPress: () => open(url) }
  ]);
};
