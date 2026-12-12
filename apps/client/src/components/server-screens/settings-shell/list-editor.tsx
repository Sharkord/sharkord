import { cn } from '@/lib/utils';
import { Card, MEDIA_QUERY, useMediaQuery } from '@sharkord/ui';
import type { LucideIcon } from 'lucide-react';
import {
  isValidElement,
  memo,
  useEffect,
  useRef,
  type Key,
  type ReactNode
} from 'react';
import { StatePanel } from './state-panel';

type TSettingsListEditorProps = {
  list: ReactNode;
  editor: ReactNode;
  emptyIcon: LucideIcon;
  emptyTitle: string;
  emptyDescription?: string;
  emptyAction?: ReactNode;
};

const SettingsListEditor = memo(
  ({
    list,
    editor,
    emptyIcon,
    emptyTitle,
    emptyDescription,
    emptyAction
  }: TSettingsListEditorProps) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const isWide = useMediaQuery(MEDIA_QUERY.md);
    let editorKey: Key | null = null;

    if (isValidElement(editor)) {
      editorKey = editor.key;
    }

    useEffect(() => {
      if (isWide || editorKey === null) return;

      const editorElement = containerRef.current?.lastElementChild;

      editorElement?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, [editorKey, isWide]);

    return (
      <div ref={containerRef} className="flex flex-col gap-6 md:flex-row">
        <div className="w-full shrink-0 md:w-72">{list}</div>

        {editor || (
          <Card
            className={cn(
              'flex flex-1 items-center justify-center',
              !emptyAction && 'max-md:hidden'
            )}
          >
            <StatePanel
              icon={emptyIcon}
              title={emptyTitle}
              description={emptyDescription}
              action={emptyAction}
            />
          </Card>
        )}
      </div>
    );
  }
);

export { SettingsListEditor };
