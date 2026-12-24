import { colors } from '@/theme';
import { memo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Image,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import backIcon from '../../assets/chevron-left.png';

type TScreenProps = {
  title: string;
  isCentered?: boolean;
  onClose?: () => void;
  children: ReactNode;
};

export const Screen = memo(
  ({ title, isCentered, onClose, children }: TScreenProps) => {
    const { t } = useTranslation();
    const { top } = useSafeAreaInsets();

    return (
      <KeyboardAvoidingView
        style={styles.screen}
        behavior="padding"
        keyboardVerticalOffset={top}
      >
        {onClose && (
          <View style={styles.header}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('backToServers')}
              android_ripple={{ color: colors.border, borderless: true }}
              style={styles.back}
              onPress={onClose}
            >
              <Image source={backIcon} style={styles.backIcon} />
            </Pressable>
            <Text
              style={styles.title}
              numberOfLines={1}
              accessibilityRole="header"
            >
              {title}
            </Text>
          </View>
        )}
        <ScrollView
          contentContainerStyle={[
            styles.content,
            isCentered && styles.centered
          ]}
          keyboardShouldPersistTaps="handled"
        >
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    );
  }
);

const styles = StyleSheet.create({
  screen: { ...StyleSheet.absoluteFill, backgroundColor: colors.background },
  header: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 4,
    borderBottomWidth: 1,
    borderBottomColor: colors.border
  },
  back: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center'
  },
  backIcon: { width: 20, height: 20 },
  title: {
    flex: 1,
    color: colors.foreground,
    fontSize: 18,
    fontWeight: '600'
  },
  content: { flexGrow: 1, gap: 16, padding: 16 },
  centered: { justifyContent: 'center' }
});
