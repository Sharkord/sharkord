import { PluginPageIcon } from '@/components/plugin-page-icon';
import { setActivePluginPage } from '@/features/server/actions';
import {
  useActivePluginPage,
  useSidebarPluginPages
} from '@/features/server/hooks';
import type { TSidebarPluginPage } from '@/features/server/selectors';
import { cn, Tooltip } from '@sharkord/ui';
import { X } from 'lucide-react';
import { memo, useCallback } from 'react';

const PluginButton = memo(
  ({ pluginId, pageId, label, icon }: TSidebarPluginPage) => {
    const activePluginPage = useActivePluginPage();

    const isActive =
      activePluginPage?.pluginId === pluginId &&
      activePluginPage.pageId === pageId;

    const handleClick = useCallback(() => {
      if (isActive) {
        setActivePluginPage(undefined);

        return;
      }

      setActivePluginPage({ pluginId, pageId });
    }, [isActive, pluginId, pageId]);

    return (
      <Tooltip content={`${isActive ? 'Close' : 'Open'} ${label}`}>
        <button
          type="button"
          onClick={handleClick}
          className={cn(
            'flex w-full items-center gap-2 rounded px-2 py-1.5 text-sm text-muted-foreground hover:bg-accent hover:text-accent-foreground',
            isActive &&
              'bg-accent text-accent-foreground ring-1 ring-inset ring-primary/30'
          )}
        >
          <PluginPageIcon pluginId={pluginId} icon={icon} />
          <span className="flex-1 text-left truncate">{label}</span>
          {isActive && <X className="h-4 w-4" />}
        </button>
      </Tooltip>
    );
  }
);

const PluginButtons = memo(() => {
  const sidebarPages = useSidebarPluginPages();

  if (sidebarPages.length === 0) return null;

  return (
    <div className="space-y-1 border-b border-border px-2 py-2">
      {sidebarPages.map((page) => (
        <PluginButton key={`${page.pluginId}:${page.pageId ?? ''}`} {...page} />
      ))}
    </div>
  );
});

export { PluginButtons };
