import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
  Slot
} from '@sharkord/ui';
import {
  memo,
  useCallback,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode
} from 'react';

type TMenuActionProps = {
  label: string;
  icon?: ReactNode;
  disabled?: boolean;
  select: () => void | Promise<void>;
};

export const MenuAction = memo(
  ({ label, icon, disabled, select }: TMenuActionProps) => {
    const handleSelect = useCallback(async () => {
      try {
        await select();
      } catch (error) {
        console.error('Plugin menu action failed', error);
      }
    }, [select]);

    return (
      <ContextMenuItem disabled={disabled} onSelect={handleSelect}>
        {icon}
        {label}
      </ContextMenuItem>
    );
  }
);

export type TPluginMenu = (() => ReactNode[] | null) | null;

export const PluginMenuItems = memo(({ menu }: { menu: TPluginMenu }) => {
  const items = menu?.();

  if (!items) return null;

  return (
    <>
      <ContextMenuSeparator />
      {items}
    </>
  );
});

const MenuTarget = memo(
  ({
    prepare,
    onContextMenu,
    ...props
  }: ComponentProps<typeof Slot> & { prepare: () => boolean }) => {
    const handleContextMenu = useCallback<React.MouseEventHandler<HTMLElement>>(
      (event) => {
        if (!event.defaultPrevented && prepare()) {
          onContextMenu?.(event);
        }
      },
      [prepare, onContextMenu]
    );

    return <Slot {...props} onContextMenu={handleContextMenu} />;
  }
);

export const PluginMenu = memo(
  ({ menu, children }: { menu?: TPluginMenu; children: ReactNode }) => {
    const [items, setItems] = useState<ReactNode[] | null>(null);
    const pending = useRef<ReactNode[] | null>(null);

    const prepare = useCallback(() => {
      pending.current = menu?.() ?? null;

      return !!pending.current;
    }, [menu]);

    const handleOpenChange = useCallback(
      (open: boolean) => {
        if (!open) {
          setItems(null);

          return;
        }

        const next = pending.current ?? menu?.();

        pending.current = null;
        setItems(next ?? null);
      },
      [menu]
    );

    if (!menu) return children;

    return (
      <ContextMenu open={!!items} onOpenChange={handleOpenChange}>
        <ContextMenuTrigger asChild>
          <MenuTarget prepare={prepare}>{children}</MenuTarget>
        </ContextMenuTrigger>
        <ContextMenuContent>{items}</ContextMenuContent>
      </ContextMenu>
    );
  }
);
