import { PluginAvatar } from '@/components/plugin-avatar';
import { UserAvatar } from '@/components/user-avatar';
import { setSelectedDmChannelId } from '@/features/app/actions';
import { useSelectedDmChannelId } from '@/features/app/hooks';
import {
  openDirectMessage,
  openPluginDirectMessage
} from '@/features/server/dms/actions';
import { useVisibleDirectMessages } from '@/features/server/dms/hooks';
import {
  useDirectMessagePlugins,
  useUnreadMessagesCount
} from '@/features/server/hooks';
import { usePluginMetadata } from '@/features/server/plugins/hooks';
import {
  useOwnUserId,
  useUserById,
  useUsers
} from '@/features/server/users/hooks';
import { getTRPCClient } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import {
  DELETED_USER_IDENTITY_AND_NAME,
  getTrpcError,
  TestId,
  type TDirectMessageConversation
} from '@sharkord/shared';
import {
  IconButton,
  MEDIA_QUERY,
  UnreadCount,
  useMediaQuery
} from '@sharkord/ui';
import { X } from 'lucide-react';
import { memo, useCallback, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { SectionHeader } from '../section-header';
import { SearchUserDropdown } from './search-user-dropdown';

type TDirectMessageItemProps = {
  dm: TDirectMessageConversation;
  selected: boolean;
};

type TDirectMessageRowProps = TDirectMessageItemProps & {
  avatar: ReactNode;
  name: string;
};

const DirectMessageRow = memo(
  ({ dm, selected, avatar, name }: TDirectMessageRowProps) => {
    const { t } = useTranslation('sidebar');
    const unreadCount = useUnreadMessagesCount(dm.channelId);

    const onSelect = useCallback(() => {
      setSelectedDmChannelId(dm.channelId);
    }, [dm.channelId]);

    const onClose = useCallback(async () => {
      try {
        const trpc = getTRPCClient();

        await trpc.dms.close.mutate({ channelId: dm.channelId });

        if (selected) {
          setSelectedDmChannelId(undefined);
        }
      } catch (error) {
        toast.error(getTrpcError(error, t('couldNotCloseDM')));
      }
    }, [dm.channelId, selected, t]);

    return (
      <div
        data-testid={TestId.DM_ITEM}
        className={cn(
          'group flex w-full items-center rounded text-sm text-muted-foreground hover:bg-accent hover:text-accent-foreground',
          selected && 'bg-accent text-accent-foreground'
        )}
      >
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5"
          onClick={onSelect}
        >
          {avatar}
          <span className="truncate flex-1 text-left">{name}</span>
          <UnreadCount count={unreadCount} />
        </button>
        <IconButton
          icon={X}
          variant="ghost"
          size="sm"
          title={t('closeConversation')}
          onClick={onClose}
          data-testid={TestId.DM_CLOSE}
          className="mr-2 opacity-0 reveal:opacity-100 focus-visible:opacity-100"
        />
      </div>
    );
  }
);

const UserDirectMessageItem = memo(
  ({ dm, selected }: TDirectMessageItemProps) => {
    const user = useUserById(dm.userId);
    const isWideScreen = useMediaQuery(MEDIA_QUERY.md);

    const avatar = useMemo(
      () => (
        <UserAvatar
          userId={dm.userId}
          className="h-6 w-6"
          showUserPopover={isWideScreen}
        />
      ),
      [dm.userId, isWideScreen]
    );

    if (!user) {
      return null;
    }

    return (
      <DirectMessageRow
        dm={dm}
        selected={selected}
        avatar={avatar}
        name={user.name}
      />
    );
  }
);

const PluginDirectMessageItem = memo(
  ({ dm, selected }: TDirectMessageItemProps) => {
    const metadata = usePluginMetadata(dm.pluginId);

    const avatar = useMemo(
      () => (
        <PluginAvatar
          name={metadata?.name}
          avatarUrl={metadata?.avatarUrl}
          className="h-6 w-6"
        />
      ),
      [metadata?.name, metadata?.avatarUrl]
    );

    return (
      <DirectMessageRow
        dm={dm}
        selected={selected}
        avatar={avatar}
        name={metadata?.name ?? dm.pluginId ?? ''}
      />
    );
  }
);

const DirectMessages = memo(() => {
  const { t } = useTranslation('sidebar');
  const conversations = useVisibleDirectMessages();
  const [query, setQuery] = useState('');
  const users = useUsers();
  const ownUserId = useOwnUserId();
  const selectedDmChannelId = useSelectedDmChannelId();
  const directMessagePlugins = useDirectMessagePlugins();

  const pluginsToStartDm = useMemo(() => {
    const directMessagePluginIds = new Set(
      conversations.map((dm) => dm.pluginId)
    );

    return directMessagePlugins.filter(
      (plugin) =>
        !directMessagePluginIds.has(plugin.pluginId) &&
        plugin.name.toLowerCase().includes(query.trim().toLowerCase())
    );
  }, [conversations, directMessagePlugins, query]);

  const usersToStartDm = useMemo(() => {
    const directMessageUserIds = new Set(conversations.map((dm) => dm.userId));

    return users.filter(
      (user) =>
        user.id !== ownUserId &&
        !user.banned &&
        user.name !== DELETED_USER_IDENTITY_AND_NAME &&
        !directMessageUserIds.has(user.id) &&
        user.name.toLowerCase().includes(query.trim().toLowerCase())
    );
  }, [conversations, ownUserId, query, users]);

  const onStartDm = useCallback(
    async (userId: number) => {
      try {
        await openDirectMessage(userId);
      } catch {
        toast.error(t('couldNotOpenDM'));
      }
    },
    [t]
  );

  const onStartPluginDm = useCallback(
    async (pluginId: string) => {
      try {
        await openPluginDirectMessage(pluginId);
      } catch (error) {
        toast.error(getTrpcError(error, t('couldNotOpenDM')));
      }
    },
    [t]
  );

  return (
    <div className="flex-1 overflow-y-auto p-2">
      <SectionHeader title={t('directMessages')}>
        <SearchUserDropdown
          query={query}
          setQuery={setQuery}
          usersToStartDm={usersToStartDm}
          onStartDm={onStartDm}
          pluginsToStartDm={pluginsToStartDm}
          onStartPluginDm={onStartPluginDm}
        />
      </SectionHeader>

      <div className="space-y-0.5">
        {conversations.map((dm) =>
          dm.pluginId ? (
            <PluginDirectMessageItem
              key={dm.channelId}
              dm={dm}
              selected={selectedDmChannelId === dm.channelId}
            />
          ) : (
            <UserDirectMessageItem
              key={dm.channelId}
              dm={dm}
              selected={selectedDmChannelId === dm.channelId}
            />
          )
        )}
        {conversations.length === 0 && (
          <div className="px-2 py-4 text-xs text-muted-foreground">
            {t('noDMsYet')}
          </div>
        )}
      </div>
    </div>
  );
});

export { DirectMessages };
