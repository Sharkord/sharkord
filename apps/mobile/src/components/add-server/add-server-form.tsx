import { showDialog } from '@/helpers/dialog';
import type { TAddServerError } from '@/hooks/use-servers';
import { colors } from '@/theme';
import { normalizeServerUrl } from '@sharkord/shared';
import { memo, useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { Button } from '../button';

type TAddServerFormProps = {
  shouldFocus: boolean;
  onAdd: (url: string) => Promise<TAddServerError | null>;
};

export const AddServerForm = memo(
  ({ shouldFocus, onAdd }: TAddServerFormProps) => {
    const { t } = useTranslation();
    const [address, setAddress] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [isFocused, setIsFocused] = useState(false);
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

    const handleChange = useCallback((value: string) => {
      setAddress(value);
      setError(null);
    }, []);

    const handleFocus = useCallback(() => {
      setIsFocused(true);
    }, []);

    const handleBlur = useCallback(() => {
      setIsFocused(false);
    }, []);

    const isEmpty = !address.trim();

    const handleSubmit = useCallback(async () => {
      if (isConnecting || isEmpty) return;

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

      const isConfirmed = await showDialog({
        title: t('unencryptedDialog.title'),
        message: t('unencryptedDialog.message', { url }),
        confirmLabel: t('unencryptedDialog.confirm'),
        cancelLabel: t('cancel')
      });

      if (!isConfirmed) return;

      connect(url);
    }, [address, connect, isConnecting, isEmpty, t]);

    return (
      <View style={styles.form}>
        <Text style={styles.label}>{t('serverAddress')}</Text>
        <TextInput
          style={[
            styles.input,
            isFocused && styles.focused,
            error !== null && styles.invalid
          ]}
          value={address}
          onChangeText={handleChange}
          onFocus={handleFocus}
          onBlur={handleBlur}
          autoFocus={shouldFocus}
          onSubmitEditing={handleSubmit}
          editable={!isConnecting}
          accessibilityLabel={t('serverAddress')}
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
        <View style={styles.submit}>
          <Button
            label={isConnecting ? t('connecting') : t('connect')}
            onPress={handleSubmit}
            isDisabled={isEmpty}
            isBusy={isConnecting}
          />
        </View>
      </View>
    );
  }
);

const styles = StyleSheet.create({
  form: { gap: 8 },
  label: { color: colors.foreground, fontSize: 14, fontWeight: '500' },
  input: {
    minHeight: 48,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.input,
    backgroundColor: colors.inputBackground,
    color: colors.foreground,
    fontSize: 16
  },
  focused: { borderColor: colors.ring },
  invalid: { borderColor: colors.destructive },
  error: { color: colors.destructive, fontSize: 13 },
  submit: { marginTop: 8 }
});
