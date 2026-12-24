import { colors } from '@/theme';
import { memo } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';

type TButtonProps = {
  label: string;
  onPress: () => void;
  isSecondary?: boolean;
  isDestructive?: boolean;
  isDisabled?: boolean;
  isBusy?: boolean;
};

export const Button = memo(
  ({
    label,
    onPress,
    isSecondary,
    isDestructive,
    isDisabled,
    isBusy
  }: TButtonProps) => (
    <Pressable
      accessibilityRole="button"
      disabled={isDisabled || isBusy}
      onPress={onPress}
      android_ripple={{ color: colors.border }}
      style={[
        styles.button,
        isSecondary && styles.secondary,
        isDestructive && styles.destructive,
        (isDisabled || isBusy) && styles.disabled
      ]}
    >
      {isBusy && (
        <ActivityIndicator size="small" color={colors.primaryForeground} />
      )}
      <Text
        style={[
          styles.label,
          isSecondary && styles.secondaryLabel,
          isDestructive && styles.destructiveLabel
        ]}
      >
        {label}
      </Text>
    </Pressable>
  )
);

const styles = StyleSheet.create({
  button: {
    minHeight: 48,
    paddingHorizontal: 16,
    borderRadius: 8,
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary
  },
  secondary: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: colors.border
  },
  destructive: { backgroundColor: colors.destructiveBackground },
  disabled: { opacity: 0.5 },
  label: { color: colors.primaryForeground, fontSize: 15, fontWeight: '600' },
  secondaryLabel: { color: colors.foreground },
  destructiveLabel: { color: '#ffffff' }
});
