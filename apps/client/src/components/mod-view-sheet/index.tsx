import { setModViewOpen } from '@/features/app/actions';
import { useModViewOpen } from '@/features/app/hooks';
import { useAdminUserInfo } from '@/features/server/admin/hooks';
import { visibleChannelsSelector } from '@/features/server/selectors';
import { Sheet, SheetContent, SheetTitle } from '@sharkord/ui';
import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSelector } from 'react-redux';
import { ModViewContext, ModViewScreen, type TModViewContext } from './context';
import { ModViewContent } from './mod-view-content';
import { getActivitySources } from './server-activity/helpers';

type TContentWrapperProps = {
  userId: number;
};

const ContentWrapper = memo(({ userId }: TContentWrapperProps) => {
  const { t } = useTranslation('settings');
  const [currentView, setCurrentView] = useState<ModViewScreen | undefined>(
    undefined
  );
  const { user, loading, refetch, logins, files, messages, storage, sharedIp } =
    useAdminUserInfo(userId);

  const channels = useSelector(visibleChannelsSelector);
  const sources = useMemo(
    () => getActivitySources(messages, channels),
    [messages, channels]
  );

  const contextValue = useMemo<TModViewContext>(() => {
    return {
      userId,
      user: user!,
      logins,
      files,
      storage,
      messages,
      sharedIp,
      ...sources,
      refetch,
      view: currentView,
      setView: setCurrentView
    };
  }, [
    userId,
    refetch,
    files,
    storage,
    user,
    logins,
    messages,
    sharedIp,
    sources,
    currentView
  ]);

  if (loading || !user) {
    return (
      <div className="flex h-full items-center justify-center">
        <p className="text-muted-foreground">{t('modViewLoading')}</p>
      </div>
    );
  }

  return (
    <ModViewContext.Provider value={contextValue}>
      <ModViewContent key={userId} />
    </ModViewContext.Provider>
  );
});

const ModViewSheet = memo(() => {
  const { t } = useTranslation('settings');
  const { isOpen, userId } = useModViewOpen();

  const handleClose = useCallback(() => {
    setModViewOpen(false);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        e.preventDefault();
        handleClose();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, handleClose]);

  return (
    <Sheet defaultOpen={false} open={isOpen}>
      <SheetContent close={handleClose}>
        <SheetTitle className="sr-only">{t('modViewTitle')}</SheetTitle>
        {userId && <ContentWrapper userId={userId} />}
      </SheetContent>
    </Sheet>
  );
});

export { ModViewSheet };
