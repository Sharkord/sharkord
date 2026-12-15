import {
  OWNER_ROLE_ID,
  PluginCapabilityMode,
  TestId,
  type TJoinedRole,
  type TPluginCapability
} from '@sharkord/shared';
import {
  Badge,
  Button,
  Label,
  Tabs,
  TabsList,
  TabsTrigger
} from '@sharkord/ui';
import { memo, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { RoleChips } from './role-chips';
import {
  capabilityKey,
  ownerAlwaysHasAccess,
  type TCapabilityAccessEntry
} from './types';

type TCapabilityRowProps = {
  capability: TPluginCapability;
  entry: TCapabilityAccessEntry;
  roles: TJoinedRole[];
  onModeChange: (key: string, mode: PluginCapabilityMode) => void;
  onRolesChange: (key: string, roleIds: number[]) => void;
  onReset: (key: string) => void;
};

const CapabilityRow = memo(
  ({
    capability,
    entry,
    roles,
    onModeChange,
    onRolesChange,
    onReset
  }: TCapabilityRowProps) => {
    const { t } = useTranslation(['settings', 'permissions']);
    const key = capabilityKey(capability.type, capability.name);

    const handleModeChange = useCallback(
      (mode: string) => onModeChange(key, mode as PluginCapabilityMode),
      [key, onModeChange]
    );

    const handleRolesChange = useCallback(
      (roleIds: number[]) => onRolesChange(key, roleIds),
      [key, onRolesChange]
    );

    const handleReset = useCallback(() => onReset(key), [key, onReset]);

    const defaultLabel = useMemo(() => {
      const { requiresNativePermission, defaultAccess } = capability;

      if (requiresNativePermission) {
        return t('settings:pluginAccessDefaultNative', {
          permission: t(`permissions:server.${requiresNativePermission}`)
        });
      }

      if (defaultAccess.mode === PluginCapabilityMode.PUBLIC) {
        return t('settings:pluginAccessDefault', {
          access: t('settings:pluginAccessEveryone')
        });
      }

      const names = roles
        .filter(
          (role) =>
            defaultAccess.roleIds.includes(role.id) ||
            (role.id === OWNER_ROLE_ID && ownerAlwaysHasAccess(capability.type))
        )
        .map((role) => role.name);

      return t('settings:pluginAccessDefault', {
        access:
          names.length > 0 ? names.join(', ') : t('settings:pluginAccessNobody')
      });
    }, [capability, roles, t]);

    const showDefault =
      entry.configured || !!capability.requiresNativePermission;

    return (
      <div
        className="space-y-3 py-4 first:pt-0 last:pb-0"
        data-testid={TestId.PLUGIN_CAPABILITY_ROW}
      >
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <div className="min-w-0 flex-1 basis-48 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Label>{capability.label ?? capability.name}</Label>
              {entry.configured ? (
                <Badge>{t('settings:pluginAccessModified')}</Badge>
              ) : (
                <Badge variant="outline" className="text-muted-foreground">
                  {t('settings:pluginAccessDefaultBadge')}
                </Badge>
              )}
            </div>
            {capability.description && (
              <p className="text-sm text-muted-foreground">
                {capability.description}
              </p>
            )}
          </div>
          <Tabs value={entry.mode} onValueChange={handleModeChange}>
            <TabsList>
              <TabsTrigger value={PluginCapabilityMode.PUBLIC}>
                {t('settings:pluginAccessEveryone')}
              </TabsTrigger>
              <TabsTrigger value={PluginCapabilityMode.RESTRICTED}>
                {t('settings:pluginAccessSpecificRoles')}
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
        {entry.mode === PluginCapabilityMode.RESTRICTED && (
          <RoleChips
            type={capability.type}
            roles={roles}
            roleIds={entry.roleIds}
            onChange={handleRolesChange}
          />
        )}
        {showDefault && (
          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            <span>{defaultLabel}</span>
            {entry.configured && (
              <Button
                variant="link"
                className="h-auto p-0 text-xs"
                onClick={handleReset}
              >
                {t('settings:pluginAccessReset')}
              </Button>
            )}
          </div>
        )}
      </div>
    );
  }
);

CapabilityRow.displayName = 'CapabilityRow';

export { CapabilityRow };
