import { usePluginMenu } from '@/components/context-menus/use-plugin-menu';
import { PluginSlotRenderer } from '@/components/plugin-slot-renderer';
import { ResizableSidebar } from '@/components/resizable-sidebar';
import { UserAvatar } from '@/components/user-avatar';
import { useUsers } from '@/features/server/users/hooks';
import { useSpeakingState } from '@/features/server/voice/hooks';
import { LocalStorageKey } from '@/helpers/storage';
import { cn } from '@/lib/utils';
import {
  DELETED_USER_IDENTITY_AND_NAME,
  PluginSlot,
  TestId
} from '@sharkord/shared';
import { memo, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { UserPopover } from '../user-popover';

const MAX_USERS_TO_SHOW = 100;
const MIN_WIDTH = 180;
const MAX_WIDTH = 360;
const DEFAULT_WIDTH = 240; // w-60 = 240px

type TUserProps = {
  userId: number;
  name: string;
  banned: boolean;
};

// avatar in its own memo component: speaking state comes from voice
// context, and only this part should re-render when it changes
const MemberAvatar = memo(({ userId }: { userId: number }) => {
  const { isActivelySpeaking, speakingEffectClass } = useSpeakingState(userId);

  return (
    <span
      className={cn(
        'relative flex rounded-full shrink-0',
        isActivelySpeaking && speakingEffectClass
      )}
    >
      <UserAvatar userId={userId} className="h-8 w-8" />
    </span>
  );
});

const User = memo(({ userId, name, banned }: TUserProps) => {
  const pluginProps = useMemo(() => ({ userId }), [userId]);
  const menu = usePluginMenu(PluginSlot.USER_CONTEXT_MENU, pluginProps);

  return (
    <UserPopover menu={menu} userId={userId}>
      <div
        data-testid={TestId.MEMBER_ITEM}
        className="flex items-center gap-3 rounded px-2 py-1.5 hover:bg-accent select-none min-w-0"
      >
        <MemberAvatar userId={userId} />
        <span
          className={cn(
            'text-sm text-foreground truncate',
            banned && 'line-through text-muted-foreground'
          )}
        >
          {name}
        </span>

        <PluginSlotRenderer
          slotId={PluginSlot.MEMBER_LIST_ITEM}
          props={pluginProps}
        />
      </div>
    </UserPopover>
  );
});

type TRightSidebarProps = {
  className?: string;
  isOpen?: boolean;
};

const RightSidebar = memo(
  ({ className, isOpen = true }: TRightSidebarProps) => {
    const { t } = useTranslation('sidebar');
    const users = useUsers();

    const { usersToShow, usersCount } = useMemo(() => {
      const filtered = users.filter(
        (user) => user.name !== DELETED_USER_IDENTITY_AND_NAME
      );

      return {
        usersToShow: filtered.slice(0, MAX_USERS_TO_SHOW),
        usersCount: filtered.length
      };
    }, [users]);

    const hasHiddenUsers = users.length > MAX_USERS_TO_SHOW;

    return (
      <ResizableSidebar
        storageKey={LocalStorageKey.RIGHT_SIDEBAR_WIDTH}
        minWidth={MIN_WIDTH}
        maxWidth={MAX_WIDTH}
        defaultWidth={DEFAULT_WIDTH}
        edge="left"
        isOpen={isOpen}
        className={cn('h-full', className)}
      >
        <div className="flex h-12 items-center gap-2 border-b border-border px-4">
          <h3 className="text-sm font-semibold text-foreground">
            {t('membersHeader', { count: usersCount })}
          </h3>
          <PluginSlotRenderer slotId={PluginSlot.MEMBER_LIST_HEADER} />
        </div>
        <div className="flex-1 overflow-y-auto p-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))]">
          <div className="space-y-1">
            {usersToShow.map((user) => (
              <User
                key={user.id}
                userId={user.id}
                name={user.name}
                banned={user.banned}
              />
            ))}
            {hasHiddenUsers && (
              <div className="text-sm text-muted-foreground px-2 py-1.5">
                +{users.length - MAX_USERS_TO_SHOW} more...
              </div>
            )}
          </div>
        </div>
      </ResizableSidebar>
    );
  }
);

export { RightSidebar };
