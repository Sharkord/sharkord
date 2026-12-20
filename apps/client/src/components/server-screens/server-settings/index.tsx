import { useAdminPlugins } from '@/features/server/admin/hooks';
import { useServerAlerts } from '@/features/server/alerts/hooks';
import { useCan, usePluginsEnabled } from '@/features/server/hooks';
import { Permission } from '@sharkord/shared';
import { type TSettingsEntry } from '@sharkord/ui';
import {
  Activity,
  Blocks,
  Gauge,
  Mail,
  Package,
  RefreshCw,
  Settings,
  Shield,
  Smile,
  Users
} from 'lucide-react';
import { memo, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { TServerScreenBaseProps } from '../screens';
import { SettingsShell } from '../settings-shell';
import { Emojis } from './emojis';
import { General } from './general';
import { Invites } from './invites';
import { Metrics } from './metrics';
import { PluginView } from './plugin-view';
import { Plugins } from './plugins';
import { RateLimits } from './rate-limits';
import { Roles } from './roles';
import { Storage } from './storage';
import { Updates } from './updates';
import { Users as UsersSection } from './users';

type TServerSettingsProps = TServerScreenBaseProps;

const ServerSettings = memo(({ close }: TServerSettingsProps) => {
  const { t } = useTranslation('settings');
  const can = useCan();
  const alerts = useServerAlerts();
  const pluginsEnabled = usePluginsEnabled();
  const canManagePlugins = can(Permission.MANAGE_PLUGINS);
  const {
    plugins,
    loading: pluginsLoading,
    refetch: refetchPlugins
  } = useAdminPlugins(canManagePlugins);

  const entries = useMemo<TSettingsEntry[]>(() => {
    const all = [
      {
        id: 'general',
        label: t('generalTab'),
        icon: Settings,
        content: <General />,
        permission: Permission.MANAGE_SETTINGS
      },
      {
        id: 'roles',
        label: t('rolesTab'),
        icon: Shield,
        content: <Roles />,
        permission: Permission.MANAGE_ROLES
      },
      {
        id: 'emojis',
        label: t('emojisTab'),
        icon: Smile,
        content: <Emojis />,
        permission: Permission.MANAGE_EMOJIS
      },
      {
        id: 'storage',
        label: t('storageTab'),
        icon: Package,
        content: <Storage />,
        permission: Permission.MANAGE_STORAGE
      },
      {
        id: 'rate-limits',
        label: t('rateLimitsTab'),
        icon: Gauge,
        content: <RateLimits />,
        permission: Permission.MANAGE_RATE_LIMITS
      },
      {
        id: 'users',
        label: t('usersTab'),
        icon: Users,
        content: <UsersSection />,
        permission: Permission.MANAGE_USERS
      },
      {
        id: 'invites',
        label: t('invitesTab'),
        icon: Mail,
        content: <Invites />,
        permission: Permission.MANAGE_INVITES
      },
      {
        id: 'updates',
        label: t('updatesTab'),
        icon: RefreshCw,
        content: <Updates />,
        permission: Permission.MANAGE_UPDATES
      },
      {
        id: 'metrics',
        label: t('metricsTab'),
        icon: Activity,
        content: <Metrics />,
        permission: Permission.VIEW_METRICS
      },
      {
        id: 'plugins',
        label: t('pluginsTab'),
        icon: Blocks,
        content: (
          <Plugins
            plugins={plugins}
            loading={pluginsLoading}
            refetch={refetchPlugins}
          />
        ),
        permission: Permission.MANAGE_PLUGINS
      }
    ];

    return all
      .filter((entry) => can(entry.permission))
      .map(({ id, label, icon, content }) => ({
        id,
        label,
        icon,
        content,
        alert: id in alerts ? t('common:needsAttention') : undefined
      }));
  }, [t, can, alerts, plugins, pluginsLoading, refetchPlugins]);

  // an enabled plugin that failed to load still gets an entry, its view is where the reason lives
  const pluginEntries = useMemo<TSettingsEntry[]>(() => {
    if (!canManagePlugins || !pluginsEnabled) return [];

    return plugins
      .filter((plugin) => plugin.enabled)
      .map((plugin) => ({
        id: `plugin-${plugin.id}`,
        label: plugin.name,
        icon: Package,
        logo: plugin.logo,
        error: plugin.loadError,
        content: <PluginView plugin={plugin} />
      }));
  }, [plugins, canManagePlugins, pluginsEnabled]);

  return (
    <SettingsShell
      title={t('serverSettingsTitle')}
      close={close}
      entries={entries}
      pluginEntries={pluginEntries}
    />
  );
});

export { ServerSettings };
