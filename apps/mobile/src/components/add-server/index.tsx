import type { TAddServerError } from '@/hooks/use-servers';
import { colors } from '@/theme';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { Image, StyleSheet, Text, View } from 'react-native';
import logo from '../../../assets/logo-large.png';
import { Card } from '../card';
import { Screen } from '../screen';
import { AddServerForm } from './add-server-form';

type TAddServerProps = {
  hasServers: boolean;
  onAdd: (url: string) => Promise<TAddServerError | null>;
  onClose: () => void;
};

export const AddServer = memo(
  ({ hasServers, onAdd, onClose }: TAddServerProps) => {
    const { t } = useTranslation();

    return (
      <Screen
        isCentered
        title={t('addServerTitle')}
        onClose={hasServers ? onClose : undefined}
      >
        <Card>
          <View style={styles.intro}>
            <Image source={logo} style={styles.logo} />
            {!hasServers && (
              <Text style={styles.title} accessibilityRole="header">
                {t('welcomeTitle')}
              </Text>
            )}
            <Text style={styles.description} textBreakStrategy="balanced">
              {t('addServerDescription')}
            </Text>
          </View>
          <AddServerForm shouldFocus={hasServers} onAdd={onAdd} />
        </Card>
      </Screen>
    );
  }
);

const styles = StyleSheet.create({
  intro: { alignItems: 'center', gap: 8 },
  logo: { width: 96, height: 96, marginBottom: 8 },
  title: {
    color: colors.foreground,
    fontSize: 22,
    fontWeight: '700',
    textAlign: 'center'
  },
  description: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center'
  }
});
