import { StatePanel } from '@/components/server-screens/settings-shell/state-panel';
import {
  PluginCapabilityType,
  type PluginCapabilityMode,
  type TJoinedRole,
  type TPluginCapability
} from '@sharkord/shared';
import { Input, SettingsSection } from '@sharkord/ui';
import { Search } from 'lucide-react';
import { memo, useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CapabilityRow } from './capability-row';
import { capabilityKey, type TCapabilityAccessMap } from './types';

const SECTIONS = [
  {
    type: PluginCapabilityType.PERMISSION,
    title: 'pluginPermissionsTab',
    description: 'pluginAccessPermissionsDesc'
  },
  {
    type: PluginCapabilityType.COMPONENT,
    title: 'pluginCapabilityComponents',
    description: 'pluginAccessComponentsDesc'
  },
  {
    type: PluginCapabilityType.NOTIFICATION,
    title: 'pluginCapabilityNotifications',
    description: 'pluginAccessNotificationsDesc'
  }
];

type TCapabilitySectionsProps = {
  capabilities: TPluginCapability[];
  access: TCapabilityAccessMap;
  roles: TJoinedRole[];
  onModeChange: (key: string, mode: PluginCapabilityMode) => void;
  onRolesChange: (key: string, roleIds: number[]) => void;
  onReset: (key: string) => void;
};

const CapabilitySections = memo(
  ({
    capabilities,
    access,
    roles,
    onModeChange,
    onRolesChange,
    onReset
  }: TCapabilitySectionsProps) => {
    const { t } = useTranslation('settings');
    const [search, setSearch] = useState('');

    const handleSearchChange = useCallback(
      (e: React.ChangeEvent<HTMLInputElement>) => setSearch(e.target.value),
      []
    );

    const matching = useMemo(() => {
      const query = search.trim().toLowerCase();

      if (!query) return capabilities;

      return capabilities.filter((capability) =>
        [capability.label, capability.name, capability.description].some(
          (text) => text?.toLowerCase().includes(query)
        )
      );
    }, [capabilities, search]);

    return (
      <div className="space-y-6">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={handleSearchChange}
            placeholder={t('pluginAccessSearchPlaceholder')}
            className="pl-9"
          />
        </div>

        {matching.length === 0 && (
          <StatePanel icon={Search} title={t('pluginAccessNoResults')} />
        )}

        {SECTIONS.map(({ type, title, description }) => {
          const forType = matching.filter(
            (capability) => capability.type === type
          );

          if (forType.length === 0) return null;

          return (
            <SettingsSection
              key={type}
              title={t(title)}
              description={t(description)}
            >
              <div className="max-h-[60vh] divide-y divide-border overflow-y-auto">
                {forType.map((capability) => {
                  const entry = access[capabilityKey(type, capability.name)];

                  if (!entry) return null;

                  return (
                    <CapabilityRow
                      key={capability.name}
                      capability={capability}
                      entry={entry}
                      roles={roles}
                      onModeChange={onModeChange}
                      onRolesChange={onRolesChange}
                      onReset={onReset}
                    />
                  );
                })}
              </div>
            </SettingsSection>
          );
        })}
      </div>
    );
  }
);

CapabilitySections.displayName = 'CapabilitySections';

export { CapabilitySections };
