import { PluginSlotRenderer } from '@/components/plugin-slot-renderer';
import { PluginSlot } from '@sharkord/shared';
import { memo, useMemo, useState, type ReactNode } from 'react';
import { ChannelListButton } from './channel-list-button';
import { ContentHeaderTargetsContext, useMainContent } from './context';
import { HeaderBar } from './header-bar';
import { MainActions } from './main-actions';

type TMainContentLayoutProps = {
  children: ReactNode;
};

const MainContentLayout = memo(({ children }: TMainContentLayoutProps) => {
  const mainContent = useMainContent();
  const [title, setTitle] = useState<HTMLDivElement | null>(null);
  const [actions, setActions] = useState<HTMLDivElement | null>(null);

  const targets = useMemo(() => ({ title, actions }), [title, actions]);

  const leading = useMemo(
    () =>
      mainContent && (
        <ChannelListButton onClick={mainContent.onOpenChannelList} />
      ),
    [mainContent]
  );

  const beforeActions = useMemo(
    () =>
      mainContent && <PluginSlotRenderer slotId={PluginSlot.TOPBAR_RIGHT} />,
    [mainContent]
  );

  const trailing = useMemo(
    () =>
      mainContent && (
        <MainActions
          onToggleMembers={mainContent.onToggleMembers}
          isMembersOpen={mainContent.isMembersOpen}
        />
      ),
    [mainContent]
  );

  return (
    <main className="flex flex-1 flex-col bg-background relative min-w-0 min-h-0">
      <HeaderBar
        leading={leading}
        beforeActions={beforeActions}
        trailing={trailing}
        titleRef={setTitle}
        actionsRef={setActions}
      />
      <ContentHeaderTargetsContext.Provider value={targets}>
        {children}
      </ContentHeaderTargetsContext.Provider>
    </main>
  );
});

export { MainContentLayout };
