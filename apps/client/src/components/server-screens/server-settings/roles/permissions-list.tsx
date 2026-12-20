import { StatePanel } from '@/components/server-screens/settings-shell/state-panel';
import { Permission as EPermission } from '@sharkord/shared';
import { Input, Label, Switch } from '@sharkord/ui';
import { Search } from 'lucide-react';
import { memo, useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

type TPermissionGroup =
  'messages' | 'voice' | 'members' | 'plugins' | 'administration';

const GROUP_ORDER: TPermissionGroup[] = [
  'messages',
  'voice',
  'members',
  'plugins',
  'administration'
];

const PERMISSION_GROUPS: Record<EPermission, TPermissionGroup> = {
  [EPermission.SEND_MESSAGES]: 'messages',
  [EPermission.REACT_TO_MESSAGES]: 'messages',
  [EPermission.PIN_MESSAGES]: 'messages',
  [EPermission.UPLOAD_FILES]: 'messages',
  [EPermission.MANAGE_MESSAGES]: 'messages',
  [EPermission.JOIN_VOICE_CHANNELS]: 'voice',
  [EPermission.SHARE_SCREEN]: 'voice',
  [EPermission.ENABLE_WEBCAM]: 'voice',
  [EPermission.SEND_VOICE_REACTION]: 'voice',
  [EPermission.MOVE_MEMBERS]: 'voice',
  [EPermission.SET_PROFILE_IMAGE]: 'members',
  [EPermission.MANAGE_USERS]: 'members',
  [EPermission.RESET_USER_PASSWORDS]: 'members',
  [EPermission.MANAGE_INVITES]: 'members',
  [EPermission.VIEW_USER_SENSITIVE_DATA]: 'members',
  [EPermission.USE_PLUGINS]: 'plugins',
  [EPermission.MANAGE_PLUGINS]: 'plugins',
  [EPermission.MANAGE_PLUGIN_PERMISSIONS]: 'plugins',
  [EPermission.MANAGE_CHANNELS]: 'administration',
  [EPermission.MANAGE_CHANNEL_PERMISSIONS]: 'administration',
  [EPermission.MANAGE_CATEGORIES]: 'administration',
  [EPermission.MANAGE_ROLES]: 'administration',
  [EPermission.MANAGE_EMOJIS]: 'administration',
  [EPermission.MANAGE_SETTINGS]: 'administration',
  [EPermission.MANAGE_RATE_LIMITS]: 'administration',
  [EPermission.MANAGE_STORAGE]: 'administration',
  [EPermission.MANAGE_UPDATES]: 'administration',
  [EPermission.VIEW_METRICS]: 'administration'
};

const availablePermissions = Object.values(EPermission);

type TPermissionProps = {
  permission: EPermission;
  enabled: boolean;
  onToggle: (permission: EPermission) => void;
};

const Permission = memo(
  ({ permission, enabled, onToggle }: TPermissionProps) => {
    const { t } = useTranslation('permissions');

    const handleChange = useCallback(
      () => onToggle(permission),
      [onToggle, permission]
    );

    return (
      <div className="flex items-center justify-between gap-4">
        <div className="flex min-w-0 flex-col">
          <Label>{t(`server.${permission}`)}</Label>
          <span className="text-sm text-muted-foreground">
            {t(`serverDescriptions.${permission}`)}
          </span>
        </div>
        <Switch checked={enabled} onCheckedChange={handleChange} />
      </div>
    );
  }
);

type TPermissionListProps = {
  permissions: EPermission[];
  setPermissions: (permissions: EPermission[]) => void;
};

const PermissionList = memo(
  ({ permissions, setPermissions }: TPermissionListProps) => {
    const { t } = useTranslation('permissions');
    const [search, setSearch] = useState('');

    const handleSearchChange = useCallback(
      (e: React.ChangeEvent<HTMLInputElement>) => setSearch(e.target.value),
      []
    );

    const onTogglePermission = useCallback(
      (permission: EPermission) => {
        if (permissions.includes(permission)) {
          setPermissions(permissions.filter((p) => p !== permission));
        } else {
          setPermissions([...permissions, permission]);
        }
      },
      [permissions, setPermissions]
    );

    const groups = useMemo(() => {
      const query = search.trim().toLowerCase();

      const matching = availablePermissions.filter((permission) => {
        if (!query) return true;

        return [
          t(`server.${permission}`),
          t(`serverDescriptions.${permission}`)
        ].some((text) => text.toLowerCase().includes(query));
      });

      return GROUP_ORDER.map((group) => ({
        group,
        groupPermissions: matching.filter(
          (permission) => PERMISSION_GROUPS[permission] === group
        )
      })).filter(({ groupPermissions }) => groupPermissions.length > 0);
    }, [search, t]);

    return (
      <div className="space-y-6">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={handleSearchChange}
            placeholder={t('searchPlaceholder')}
            className="pl-9"
          />
        </div>

        {groups.length === 0 && (
          <StatePanel icon={Search} title={t('noSearchResults')} />
        )}

        {groups.map(({ group, groupPermissions }) => (
          <div key={group} className="space-y-3">
            <h3 className="text-xs font-semibold uppercase text-muted-foreground">
              {t(`groups.${group}`)}
            </h3>

            {groupPermissions.map((permission) => (
              <Permission
                key={permission}
                permission={permission}
                enabled={permissions.includes(permission)}
                onToggle={onTogglePermission}
              />
            ))}
          </div>
        ))}
      </div>
    );
  }
);

export { PermissionList };
