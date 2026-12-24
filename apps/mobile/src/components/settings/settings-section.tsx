import { colors } from '@/theme';
import { memo, type ReactNode } from 'react';
import { StyleSheet, Text } from 'react-native';
import { Card } from '../card';

type TSettingsSectionProps = {
  title: string;
  children: ReactNode;
};

export const SettingsSection = memo(
  ({ title, children }: TSettingsSectionProps) => (
    <Card>
      <Text style={styles.title} accessibilityRole="header">
        {title}
      </Text>
      {children}
    </Card>
  )
);

const styles = StyleSheet.create({
  title: { color: colors.foreground, fontSize: 16, fontWeight: '600' }
});
