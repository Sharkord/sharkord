import { hasUnsavedChanges } from '@/components/server-screens/settings-shell/helpers';
import { useSettingsForm } from '@/components/server-screens/settings-shell/use-settings-form';
import { usePluginSlotIds } from '@/features/server/plugins/hooks';
import { useRoles } from '@/features/server/roles/hooks';
import { getTRPCClient } from '@/lib/trpc';
import {
  getTrpcError,
  PluginCapabilityMode,
  PluginCapabilityType,
  type TPluginCapability
} from '@sharkord/shared';
import { LoadingCard } from '@sharkord/ui';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { CapabilitySections } from './capability-sections';
import { capabilityKey, toEntry, type TCapabilityAccessMap } from './types';

type TPluginPermissionsProps = {
  pluginId: string;
};

const PluginPermissions = memo(({ pluginId }: TPluginPermissionsProps) => {
  const { t } = useTranslation('settings');
  const declaredSlots = usePluginSlotIds(pluginId);
  const roles = useRoles();

  const [capabilities, setCapabilities] = useState<TPluginCapability[]>([]);
  const [loading, setLoading] = useState(true);

  const savedRef = useRef<TCapabilityAccessMap>({});

  const onSave = useCallback(
    async (values: TCapabilityAccessMap) => {
      const trpc = getTRPCClient();

      for (const capability of capabilities) {
        const key = capabilityKey(capability.type, capability.name);
        const entry = values[key];
        const saved = savedRef.current[key];

        if (!entry || !hasUnsavedChanges(entry, saved)) continue;

        if (entry.configured) {
          await trpc.plugins.setCapabilityAccess.mutate({
            pluginId,
            type: capability.type,
            name: capability.name,
            mode: entry.mode,
            roleIds: entry.roleIds
          });
        } else {
          await trpc.plugins.resetCapabilityAccess.mutate({
            pluginId,
            type: capability.type,
            name: capability.name
          });
        }
      }

      savedRef.current = values;
    },
    [capabilities, pluginId]
  );

  const { values, setValues, reset } = useSettingsForm<TCapabilityAccessMap>({
    initialValues: {},
    onSave,
    successMessage: t('pluginPermissionsSaved'),
    errorMessage: t('failedSavePluginCapability')
  });

  useEffect(() => {
    const fetchCapabilities = async () => {
      setLoading(true);

      try {
        const trpc = getTRPCClient();
        const result = await trpc.plugins.getCapabilities.query({ pluginId });

        const known = new Set(
          result.capabilities
            .filter(
              (capability) => capability.type === PluginCapabilityType.COMPONENT
            )
            .map((capability) => capability.name)
        );

        const defaultAccess = {
          mode: PluginCapabilityMode.PUBLIC,
          roleIds: []
        };

        const slots: TPluginCapability[] = declaredSlots
          .filter((slotId) => !known.has(slotId))
          .map((slotId) => ({
            type: PluginCapabilityType.COMPONENT,
            name: slotId,
            configured: false,
            defaultAccess,
            ...defaultAccess
          }));

        const all = [...result.capabilities, ...slots];
        const loaded = Object.fromEntries(
          all.map((capability) => [
            capabilityKey(capability.type, capability.name),
            toEntry(capability, capability.configured)
          ])
        );

        setCapabilities(all);
        savedRef.current = loaded;
        reset(loaded);
      } catch (error) {
        toast.error(getTrpcError(error, t('failedLoadPluginCapabilities')));
      } finally {
        setLoading(false);
      }
    };

    fetchCapabilities();
  }, [declaredSlots, pluginId, reset, t]);

  const handleModeChange = useCallback(
    (key: string, mode: PluginCapabilityMode) => {
      setValues((previous) => {
        const entry = previous[key];

        if (!entry) return previous;

        return { ...previous, [key]: { ...entry, configured: true, mode } };
      });
    },
    [setValues]
  );

  const handleRolesChange = useCallback(
    (key: string, roleIds: number[]) => {
      setValues((previous) => {
        const entry = previous[key];

        if (!entry) return previous;

        return { ...previous, [key]: { ...entry, configured: true, roleIds } };
      });
    },
    [setValues]
  );

  const handleReset = useCallback(
    (key: string) => {
      const capability = capabilities.find(
        (item) => capabilityKey(item.type, item.name) === key
      );

      if (!capability) return;

      setValues((previous) => ({
        ...previous,
        [key]: toEntry(capability.defaultAccess, false)
      }));
    },
    [capabilities, setValues]
  );

  if (loading) return <LoadingCard className="h-[600px]" />;

  if (capabilities.length === 0) {
    return (
      <div className="py-8 text-center text-sm text-muted-foreground">
        {t('pluginNoCapabilities')}
      </div>
    );
  }

  return (
    <CapabilitySections
      capabilities={capabilities}
      access={values}
      roles={roles}
      onModeChange={handleModeChange}
      onRolesChange={handleRolesChange}
      onReset={handleReset}
    />
  );
});

PluginPermissions.displayName = 'PluginPermissions';

export { PluginPermissions };
