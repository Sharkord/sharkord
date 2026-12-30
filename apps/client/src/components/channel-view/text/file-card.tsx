import { PluginMenu } from '@/components/context-menus/plugin-menu';
import { usePluginMenu } from '@/components/context-menus/use-plugin-menu';
import { FileExpirationLabel } from '@/components/file-expiration-label';
import { cn } from '@/lib/utils';
import {
  FileCategory,
  getFileCategory,
  PluginSlot,
  TestId,
  type TPluginSlotProps
} from '@sharkord/shared';
import { Button } from '@sharkord/ui';
import { filesize } from 'filesize';
import {
  File,
  FileImage,
  FileMusic,
  FileText,
  FileVideo,
  Trash
} from 'lucide-react';
import { memo, useCallback, useMemo } from 'react';

type TFileIconProps = {
  extension: string;
};

const categoryMap: Record<FileCategory, React.ElementType> = {
  [FileCategory.AUDIO]: FileMusic,
  [FileCategory.IMAGE]: FileImage,
  [FileCategory.VIDEO]: FileVideo,
  [FileCategory.DOCUMENT]: FileText,
  [FileCategory.OTHER]: File
};

const FileIcon = memo(({ extension }: TFileIconProps) => {
  const category = useMemo(() => getFileCategory(extension), [extension]);
  const className = 'h-5 w-5 text-muted-foreground';

  const Icon = categoryMap[category] || File;

  return <Icon className={className} />;
});

type TFileCardProps = {
  attachment?: TPluginSlotProps[PluginSlot.ATTACHMENT_CONTEXT_MENU];
  name: string;
  size: number;
  extension: string;
  expiresAt?: number | null;
  href?: string;
  onRemove?: () => void;
};

const FileCard = ({
  attachment,
  name,
  size,
  extension,
  expiresAt,
  href,
  onRemove
}: TFileCardProps) => {
  const menu = usePluginMenu(PluginSlot.ATTACHMENT_CONTEXT_MENU, attachment);

  const onRemoveClick = useCallback(
    (e: React.MouseEvent) => {
      if (onRemove) {
        e.preventDefault();
        onRemove();
      }
    },
    [onRemove]
  );

  return (
    <PluginMenu menu={menu}>
      <a
        className="flex max-w-sm items-center gap-3 rounded-lg border border-border bg-background p-2 select-none transition-all duration-200 hover:border-primary/50 hover:bg-accent hover:shadow-md"
        href={href}
        target="_blank"
        data-testid={TestId.FILE_CARD}
      >
        <div className="flex shrink-0 items-center justify-center rounded-md bg-muted p-2 transition-colors duration-200">
          <FileIcon extension={extension} />
        </div>
        <div className="flex flex-1 flex-col overflow-hidden">
          <span
            className={cn(
              'truncate text-sm font-medium text-foreground transition-colors duration-200'
            )}
          >
            {name}
          </span>
          <span className="text-xs text-muted-foreground">
            {filesize(size)}
            {!!expiresAt && (
              <>
                {' · '}
                <FileExpirationLabel expiresAt={expiresAt} />
              </>
            )}
          </span>
        </div>
        {onRemove && (
          <Button
            size="icon"
            variant="ghost"
            className="h-8 w-8 shrink-0 transition-opacity duration-200"
            onClick={onRemoveClick}
          >
            <Trash className="h-4 w-4" />
          </Button>
        )}
      </a>
    </PluginMenu>
  );
};

export { FileCard };
