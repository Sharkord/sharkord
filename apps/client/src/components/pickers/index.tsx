import { useReferenceableChannels } from '@/features/server/hooks';
import { useRoles } from '@/features/server/roles/hooks';
import { useUsers } from '@/features/server/users/hooks';
import {
  ChannelType,
  DELETED_USER_IDENTITY_AND_NAME,
  type TPluginChannelPickerProps,
  type TPluginRolePickerProps,
  type TPluginUserPickerProps
} from '@sharkord/shared';
import { Hash, Volume2 } from 'lucide-react';
import { memo, useMemo } from 'react';
import { UserAvatar } from '../user-avatar';
import { IdPicker } from './id-picker';

const UserPicker = memo((props: TPluginUserPickerProps) => {
  const users = useUsers();

  const entries = useMemo(
    () =>
      users
        .filter((user) => user.name !== DELETED_USER_IDENTITY_AND_NAME)
        .map((user) => ({
          item: user,
          option: {
            value: String(user.id),
            label: user.name,
            icon: (
              <UserAvatar
                userId={user.id}
                className="size-5"
                showStatusBadge={false}
              />
            )
          }
        })),
    [users]
  );

  return <IdPicker {...props} entries={entries} />;
});

const ChannelPicker = memo((props: TPluginChannelPickerProps) => {
  const channels = useReferenceableChannels();

  const entries = useMemo(
    () =>
      channels.map((channel) => ({
        item: channel,
        option: {
          value: String(channel.id),
          label: channel.name,
          icon:
            channel.type === ChannelType.VOICE ? (
              <Volume2 className="text-muted-foreground size-4" />
            ) : (
              <Hash className="text-muted-foreground size-4" />
            )
        }
      })),
    [channels]
  );

  return <IdPicker {...props} entries={entries} />;
});

const RolePicker = memo((props: TPluginRolePickerProps) => {
  const roles = useRoles();

  const entries = useMemo(
    () =>
      roles.map((role) => ({
        item: role,
        option: {
          value: String(role.id),
          label: role.name,
          icon: <RoleDot color={role.color} />
        }
      })),
    [roles]
  );

  return <IdPicker {...props} entries={entries} />;
});

const RoleDot = memo(({ color }: { color: string }) => (
  <span
    className="size-3 shrink-0 rounded-full"
    style={{ backgroundColor: color }}
  />
));

export { ChannelPicker, RoleDot, RolePicker, UserPicker };
