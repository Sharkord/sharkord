import { colors } from '@/theme';
import { memo } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

type TButtonProps = {
  label: string;
  onPress: () => void;
  isSecondary?: boolean;
  isDisabled?: boolean;
};

export const Button = memo(
  ({ label, onPress, isSecondary, isDisabled }: TButtonProps) => (
    <Pressable
      accessibilityRole="button"
      disabled={isDisabled}
      onPress={onPress}
      android_ripple={{ color: colors.border }}
      style={[
        styles.button,
        isSecondary && styles.secondary,
        isDisabled && styles.disabled
      ]}
    >
      <Text style={[styles.label, isSecondary && styles.secondaryLabel]}>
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
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary
  },
  secondary: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: colors.border
  },
  disabled: { opacity: 0.5 },
  label: { color: colors.primaryForeground, fontSize: 15, fontWeight: '600' },
  secondaryLabel: { color: colors.foreground }
});
