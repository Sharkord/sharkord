import type { TAddServerError } from '@/hooks/use-servers';
import { colors } from '@/theme';
import { normalizeServerUrl } from '@sharkord/shared';
import { memo, useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button } from '../button';

type TAddServerFormProps = {
  onAdd: (url: string) => Promise<TAddServerError | null>;
};

export const AddServerForm = memo(({ onAdd }: TAddServerFormProps) => {
  const { t } = useTranslation();
  const [address, setAddress] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);

  const connect = useCallback(
    async (url: string) => {
      setIsConnecting(true);

      try {
        const failure = await onAdd(url);

        if (failure) {
          setError(t(`errors.${failure}`));
        } else {
          setAddress('');
        }
      } finally {
        setIsConnecting(false);
      }
    },
    [onAdd, t]
  );

  const handleSubmit = useCallback(() => {
    if (isConnecting) return;

    const url = normalizeServerUrl(address);

    setError(null);

    if (!url) {
      setError(t('errors.invalidUrl'));

      return;
    }

    if (url.startsWith('https:')) {
      connect(url);

      return;
    }

    Alert.alert(
      t('unencryptedDialog.title'),
      t('unencryptedDialog.message', { url }),
      [
        { text: t('cancel'), style: 'cancel' },
        { text: t('unencryptedDialog.confirm'), onPress: () => connect(url) }
      ]
    );
  }, [address, connect, isConnecting, t]);

  return (
    <View style={styles.form}>
      <Text style={styles.title}>{t('addServerTitle')}</Text>
      <Text style={styles.description}>{t('addServerDescription')}</Text>
      <TextInput
        style={styles.input}
        value={address}
        onChangeText={setAddress}
        onSubmitEditing={handleSubmit}
        editable={!isConnecting}
        accessibilityLabel={t('addServerDescription')}
        placeholder="chat.example.com"
        placeholderTextColor={colors.muted}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        returnKeyType="go"
      />
      {error && (
        <Text style={styles.error} accessibilityLiveRegion="polite">
          {error}
        </Text>
      )}
      <Button
        label={isConnecting ? t('connecting') : t('connect')}
        onPress={handleSubmit}
        isDisabled={isConnecting}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  form: { gap: 12, paddingTop: 24 },
  title: { color: colors.foreground, fontSize: 18, fontWeight: '600' },
  description: { color: colors.muted, fontSize: 14 },
  input: {
    minHeight: 48,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    color: colors.foreground,
    fontSize: 16
  },
  error: { color: colors.destructive, fontSize: 14 }
});
