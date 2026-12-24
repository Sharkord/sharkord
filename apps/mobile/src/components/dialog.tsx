import { answerDialog, useCurrentDialog } from '@/helpers/dialog';
import { colors } from '@/theme';
import { memo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from './button';

export const Dialog = memo(() => {
  const { t } = useTranslation();
  const { bottom } = useSafeAreaInsets();
  const dialog = useCurrentDialog();

  const handleConfirm = useCallback(() => {
    answerDialog(true);
  }, []);

  const handleCancel = useCallback(() => {
    answerDialog(false);
  }, []);

  if (!dialog) {
    return null;
  }

  const { title, message, confirmLabel, cancelLabel, isDestructive } = dialog;

  return (
    <Modal
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType="fade"
      onRequestClose={handleCancel}
    >
      <View style={styles.overlay}>
        <Pressable
          style={styles.backdrop}
          importantForAccessibility="no"
          onPress={handleCancel}
        />
        <View style={[styles.sheet, { paddingBottom: 24 + bottom }]}>
          <View style={styles.header}>
            <Text style={styles.title} accessibilityRole="header">
              {title}
            </Text>
            {message && <Text style={styles.message}>{message}</Text>}
          </View>
          <View style={styles.buttons}>
            <Button
              label={confirmLabel ?? t('ok')}
              isDestructive={isDestructive}
              onPress={handleConfirm}
            />
            {cancelLabel && (
              <Button isSecondary label={cancelLabel} onPress={handleCancel} />
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
});

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.5)'
  },
  backdrop: { flex: 1 },
  sheet: {
    width: '100%',
    maxWidth: 512,
    alignSelf: 'center',
    gap: 24,
    paddingTop: 24,
    paddingHorizontal: 24,
    borderTopLeftRadius: 14,
    borderTopRightRadius: 14,
    borderTopWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background
  },
  header: { gap: 8 },
  title: {
    color: colors.foreground,
    fontSize: 18,
    fontWeight: '600',
    textAlign: 'center'
  },
  message: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center'
  },
  buttons: { gap: 8 }
});
