import type { TAddServerError } from '@/hooks/use-servers';
import { colors } from '@/theme';
import { memo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Alert,
  KeyboardAvoidingView,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View
} from 'react-native';
import { SharkordNative } from '../../../modules/sharkord-native';
import { Button } from '../button';
import { AddServerForm } from './add-server-form';

type TAddServerProps = {
  hasServers: boolean;
  onAdd: (url: string) => Promise<TAddServerError | null>;
  onClose: () => void;
};

export const AddServer = memo(
  ({ hasServers, onAdd, onClose }: TAddServerProps) => {
    const { t } = useTranslation();

    const handleShareLog = useCallback(async () => {
      try {
        const log = SharkordNative.readVoiceLog();

        if (!log) {
          Alert.alert(t('voiceLogEmpty'));

          return;
        }

        await Share.share({ message: log });
      } catch (error) {
        console.error(error);
        Alert.alert(t('somethingWentWrong'));
      }
    }, [t]);

    const handleAllowBattery = useCallback(() => {
      try {
        SharkordNative.requestUnrestrictedBattery();
      } catch (error) {
        console.error(error);
        Alert.alert(t('somethingWentWrong'));
      }
    }, [t]);

    return (
      <KeyboardAvoidingView style={styles.screen} behavior="padding">
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          {!hasServers && (
            <Text style={styles.title} accessibilityRole="header">
              {t('welcomeTitle')}
            </Text>
          )}
          <AddServerForm onAdd={onAdd} />
          {hasServers && (
            <View style={styles.footer}>
              <Button
                isSecondary
                label={t('backToServers')}
                onPress={onClose}
              />
              <Button
                isSecondary
                label={t('allowBattery')}
                onPress={handleAllowBattery}
              />
              <Button
                isSecondary
                label={t('shareVoiceLog')}
                onPress={handleShareLog}
              />
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    );
  }
);

const styles = StyleSheet.create({
  screen: { ...StyleSheet.absoluteFill, backgroundColor: colors.background },
  content: { padding: 16, gap: 12 },
  title: {
    color: colors.foreground,
    fontSize: 28,
    fontWeight: '700',
    paddingVertical: 8
  },
  footer: { gap: 12, paddingTop: 24 }
});
