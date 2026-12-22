import { colors } from '@/theme';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '../button';

type TLoadErrorProps = {
  name: string;
  onRetry: () => void;
};

export const LoadError = memo(({ name, onRetry }: TLoadErrorProps) => {
  const { t } = useTranslation();

  return (
    <View style={styles.container}>
      <Text style={styles.title}>{t('loadError.title', { name })}</Text>
      <Button label={t('loadError.retry')} onPress={onRetry} />
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'center',
    gap: 12,
    padding: 24,
    backgroundColor: colors.background
  },
  title: {
    color: colors.foreground,
    fontSize: 18,
    fontWeight: '600',
    textAlign: 'center',
    paddingBottom: 12
  }
});
