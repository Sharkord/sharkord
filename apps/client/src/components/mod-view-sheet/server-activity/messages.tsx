import { MessageRenderer } from '@/components/channel-view/text/renderer';
import { useDateLocale } from '@/hooks/use-date-locale';
import type { TMessage } from '@sharkord/shared';
import { PaginatedList } from '@sharkord/ui';
import { format } from 'date-fns';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { useModViewContext } from '../context';
import { ActivityMenu } from './activity-menu';

const searchFilter = (message: TMessage, term: string) =>
  message.content?.toLowerCase().includes(term.toLowerCase()) ?? false;

const Messages = memo(() => {
  const { t } = useTranslation('settings');
  const dateLocale = useDateLocale();
  const { messages, channelIds } = useModViewContext();

  return (
    <PaginatedList
      items={messages}
      itemsPerPage={8}
      searchFilter={searchFilter}
    >
      <PaginatedList.Search
        placeholder={t('searchMessagesPlaceholder')}
        className="mb-2"
      />
      <PaginatedList.Empty className="text-xs">
        {t('noMessagesFound')}
      </PaginatedList.Empty>
      <PaginatedList.List<TMessage>
        className="flex flex-col gap-2"
        getItemKey={(message) => message.id}
      >
        {(message) => (
          <ActivityMenu
            message={channelIds.has(message.channelId) ? message : undefined}
          >
            <div className="py-2 px-1 border-b border-border last:border-0 bg-secondary/50 rounded-md">
              <span className="text-xs text-muted-foreground">
                {format(new Date(message.createdAt), 'PPpp', {
                  locale: dateLocale
                })}
              </span>
              <MessageRenderer
                message={{
                  ...message,
                  files: [],
                  reactions: []
                }}
              />
            </div>
          </ActivityMenu>
        )}
      </PaginatedList.List>
      <PaginatedList.Pagination className="mt-2" />
    </PaginatedList>
  );
});

export { Messages };
