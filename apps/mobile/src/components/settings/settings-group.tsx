import { colors } from '@/theme';
import { memo, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

type TSettingsGroupProps = {
  label: string;
  description: string;
  children: ReactNode;
};

export const SettingsGroup = memo(
  ({ label, description, children }: TSettingsGroupProps) => (
    <View style={styles.group}>
      <View style={styles.text}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.description}>{description}</Text>
      </View>
      {children}
    </View>
  )
);

const styles = StyleSheet.create({
  group: { alignItems: 'flex-start', gap: 12 },
  text: { gap: 4 },
  label: { color: colors.foreground, fontSize: 14, fontWeight: '500' },
  description: { color: colors.muted, fontSize: 13, lineHeight: 18 }
});
