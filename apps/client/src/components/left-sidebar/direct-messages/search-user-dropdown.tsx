import { PluginAvatar } from '@/components/plugin-avatar';
import { UserAvatar } from '@/components/user-avatar';
import type { TPluginMetadata } from '@sharkord/shared';
import {
  AutoFocus,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  IconButton,
  Input,
  MEDIA_QUERY,
  useMediaQuery
} from '@sharkord/ui';
import { Plus } from 'lucide-react';
import { memo, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';

const MAX_USERS = 100;

type TSearchUserDropdownProps = {
  query: string;
  setQuery: (query: string) => void;
  usersToStartDm: { id: number; name: string }[];
  onStartDm: (userId: number) => void;
  pluginsToStartDm: TPluginMetadata[];
  onStartPluginDm: (pluginId: string) => void;
};

type TPluginItemProps = {
  plugin: TPluginMetadata;
  onStartPluginDm: (pluginId: string) => void;
};

const PluginItem = memo(({ plugin, onStartPluginDm }: TPluginItemProps) => {
  const onSelect = useCallback(() => {
    onStartPluginDm(plugin.pluginId);
  }, [onStartPluginDm, plugin.pluginId]);

  return (
    <DropdownMenuItem onClick={onSelect}>
      <div className="flex items-center gap-2">
        <PluginAvatar
          name={plugin.name}
          avatarUrl={plugin.avatarUrl}
          className="size-6"
        />
        <span>{plugin.name}</span>
      </div>
    </DropdownMenuItem>
  );
});

const GroupLabel = memo(({ children }: { children: string }) => (
  <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
    {children}
  </DropdownMenuLabel>
));

const SearchUserDropdown = memo(
  ({
    query,
    setQuery,
    usersToStartDm,
    onStartDm,
    pluginsToStartDm,
    onStartPluginDm
  }: TSearchUserDropdownProps) => {
    const { t } = useTranslation('sidebar');
    const hasFinePointer = useMediaQuery(MEDIA_QUERY.finePointer);
    const { allUsers, extraUsers, plugins } = useMemo(() => {
      const search = query.toLowerCase();
      const filtered = usersToStartDm.filter((user) =>
        user.name.toLowerCase().includes(search)
      );

      return {
        allUsers: filtered.slice(0, MAX_USERS),
        extraUsers: filtered.length - MAX_USERS,
        plugins: pluginsToStartDm.filter((plugin) =>
          plugin.name.toLowerCase().includes(search)
        )
      };
    }, [usersToStartDm, pluginsToStartDm, query]);

    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <IconButton
            variant="ghost"
            size="sm"
            icon={Plus}
            title={t('startNewConversation')}
          />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="w-64 max-h-80 overflow-auto"
        >
          <div className="p-2">
            <AutoFocus skip={!hasFinePointer}>
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('dmSearch')}
              />
            </AutoFocus>
          </div>
          {plugins.length > 0 && <GroupLabel>{t('dmPlugins')}</GroupLabel>}
          {plugins.map((plugin) => (
            <PluginItem
              key={plugin.pluginId}
              plugin={plugin}
              onStartPluginDm={onStartPluginDm}
            />
          ))}
          {plugins.length > 0 && allUsers.length > 0 && (
            <DropdownMenuSeparator />
          )}
          {allUsers.length > 0 && <GroupLabel>{t('dmUsers')}</GroupLabel>}
          {allUsers.length === 0 && plugins.length === 0 && (
            <div className="px-2 pb-2 text-xs text-muted-foreground">
              {t('dmNothingFound')}
            </div>
          )}
          {allUsers.map((user) => (
            <DropdownMenuItem key={user.id} onClick={() => onStartDm(user.id)}>
              <div className="flex items-center gap-2">
                <UserAvatar userId={user.id} className="size-6" />
                <span>{user.name}</span>
              </div>
            </DropdownMenuItem>
          ))}
          {extraUsers > 0 && (
            <div className="px-2 pb-2 text-xs text-muted-foreground">
              {t('andMore', { count: extraUsers })}
            </div>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }
);

export { SearchUserDropdown };
