import { PluginSlotRenderer } from '@/components/plugin-slot-renderer';
import { useCan, useUserSettingsPlugins } from '@/features/server/hooks';
import {
  Permission,
  PluginSlot,
  type TUserSettingsTab
} from '@sharkord/shared';
import { MEDIA_QUERY, useMediaQuery, type TSettingsEntry } from '@sharkord/ui';
import {
  Bell,
  Headphones,
  Keyboard,
  KeyRound,
  MonitorSmartphone,
  Package,
  ScreenShare,
  SlidersHorizontal,
  Trash2,
  User
} from 'lucide-react';
import { memo, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { TServerScreenBaseProps } from '../screens';
import { SettingsShell } from '../settings-shell';
import { DeleteAccount } from './delete-account';
import { Devices } from './devices';
import { Hotkeys } from './hotkeys';
import { Notifications } from './notifications';
import { Others } from './others';
import { Password } from './password';
import { Profile } from './profile';
import { ScreenSharing } from './screen-sharing';
import { Sessions } from './sessions';

type TUserSettingsProps = TServerScreenBaseProps & {
  initialTab?: TUserSettingsTab;
};

type TNativeEntry = TSettingsEntry & {
  id: Exclude<TUserSettingsTab, { pluginId: string }>;
};

const toPluginEntryId = (pluginId: string) => `plugin-${pluginId}`;

const toEntryId = (tab: TUserSettingsTab | undefined) => {
  if (typeof tab === 'object') {
    return toPluginEntryId(tab.pluginId);
  }

  return tab;
};

const UserSettings = memo(({ close, initialTab }: TUserSettingsProps) => {
  const { t } = useTranslation('settings');
  const can = useCan();
  const userSettingsPlugins = useUserSettingsPlugins();
  const hasFinePointer = useMediaQuery(MEDIA_QUERY.finePointer);

  const entries = useMemo(() => {
    const all: TNativeEntry[] = [
      {
        id: 'profile',
        label: t('profileTab'),
        icon: User,
        content: <Profile />
      },
      {
        id: 'devices',
        label: t('devicesTab'),
        icon: Headphones,
        content: <Devices />
      },
      {
        id: 'screen-sharing',
        label: t('screenSharingTab'),
        icon: ScreenShare,
        content: <ScreenSharing />
      },
      {
        id: 'hotkeys',
        label: t('hotkeysTab'),
        icon: Keyboard,
        content: <Hotkeys />
      },
      {
        id: 'password',
        label: t('passwordTab'),
        icon: KeyRound,
        content: <Password />
      },
      {
        id: 'sessions',
        label: t('userSessionsTab'),
        icon: MonitorSmartphone,
        content: <Sessions />
      },
      {
        id: 'notifications',
        label: t('notificationsTab'),
        icon: Bell,
        content: <Notifications />
      },
      {
        id: 'others',
        label: t('othersTab'),
        icon: SlidersHorizontal,
        content: <Others />
      },
      {
        id: 'delete-account',
        label: t('deleteAccountTab'),
        icon: Trash2,
        content: <DeleteAccount />
      }
    ];

    return all.filter(({ id }) => hasFinePointer || id !== 'hotkeys');
  }, [t, hasFinePointer]);

  // the plugin owns everything inside its entry, so this renders its slot and
  // nothing else
  const pluginEntries = useMemo<TSettingsEntry[]>(() => {
    if (!can(Permission.USE_PLUGINS)) return [];

    return userSettingsPlugins.map((plugin) => ({
      id: toPluginEntryId(plugin.pluginId),
      label: plugin.name,
      icon: Package,
      logo: plugin.logo,
      content: (
        <PluginSlotRenderer
          slotId={PluginSlot.USER_SETTINGS}
          onlyPluginId={plugin.pluginId}
        />
      )
    }));
  }, [can, userSettingsPlugins]);

  return (
    <SettingsShell
      title={t('userSettingsTitle')}
      close={close}
      entries={entries}
      pluginEntries={pluginEntries}
      initialEntryId={toEntryId(initialTab)}
    />
  );
});

export { UserSettings };
