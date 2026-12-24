import { colors } from '@/theme';
import { memo, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

type TCardProps = {
  children: ReactNode;
};

export const Card = memo(({ children }: TCardProps) => (
  <View style={styles.card}>{children}</View>
));

const styles = StyleSheet.create({
  card: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    gap: 24,
    padding: 24,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card
  }
});
