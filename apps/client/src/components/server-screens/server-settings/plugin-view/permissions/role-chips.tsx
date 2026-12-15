import { RoleBadge } from '@/components/role-badge';
import {
  OWNER_ROLE_ID,
  Permission,
  type PluginCapabilityType,
  type TJoinedRole
} from '@sharkord/shared';
import { Tooltip } from '@sharkord/ui';
import { TriangleAlert } from 'lucide-react';
import { memo, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { AddRoleMenu } from './add-role-menu';
import { ownerAlwaysHasAccess } from './types';

type TRoleChipsProps = {
  type: PluginCapabilityType;
  roles: TJoinedRole[];
  roleIds: number[];
  onChange: (roleIds: number[]) => void;
};

const RoleChips = memo(
  ({ type, roles, roleIds, onChange }: TRoleChipsProps) => {
    const { t } = useTranslation('settings');
    const ownerLocked = ownerAlwaysHasAccess(type);

    const { ownerRole, granted, available, withoutPlugins } = useMemo(() => {
      const editable = roles.filter(
        (role) => !ownerLocked || role.id !== OWNER_ROLE_ID
      );

      const grantedRoles = editable.filter((role) => roleIds.includes(role.id));

      return {
        ownerRole: roles.find((role) => role.id === OWNER_ROLE_ID),
        granted: grantedRoles,
        available: editable.filter((role) => !roleIds.includes(role.id)),
        withoutPlugins: grantedRoles.filter(
          (role) =>
            role.id !== OWNER_ROLE_ID &&
            !role.permissions.includes(Permission.USE_PLUGINS)
        )
      };
    }, [ownerLocked, roleIds, roles]);

    const handleAdd = useCallback(
      (roleId: number) => {
        onChange([...roleIds, roleId].sort((a, b) => a - b));
      },
      [onChange, roleIds]
    );

    const handleRemove = useCallback(
      (roleId: number) => {
        onChange(roleIds.filter((id) => id !== roleId));
      },
      [onChange, roleIds]
    );

    return (
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {ownerLocked && ownerRole && (
            <Tooltip content={t('pluginAccessOwnerLocked')}>
              <span className="inline-flex">
                <RoleBadge role={ownerRole} locked />
              </span>
            </Tooltip>
          )}
          {granted.map((role) => (
            <RoleBadge key={role.id} role={role} onRemoveRole={handleRemove} />
          ))}
          {available.length > 0 && (
            <AddRoleMenu roles={available} onAdd={handleAdd} />
          )}
        </div>
        {withoutPlugins.length > 0 && (
          <p className="flex items-center gap-1.5 text-xs text-yellow-500">
            <TriangleAlert className="h-3.5 w-3.5 shrink-0" />
            {t('pluginAccessMissingUsePlugins', {
              roles: withoutPlugins.map((role) => role.name).join(', ')
            })}
          </p>
        )}
      </div>
    );
  }
);

RoleChips.displayName = 'RoleChips';

export { RoleChips };
