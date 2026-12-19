import {
  PluginMenu,
  PluginMenuItems
} from '@/components/context-menus/plugin-menu';
import { usePluginMenu } from '@/components/context-menus/use-plugin-menu';
import { ServerScreen } from '@/components/server-screens/screens';
import { requestConfirmation } from '@/features/dialogs/actions';
import { openServerScreen } from '@/features/server-screens/actions';
import { useCategoryById } from '@/features/server/categories/hooks';
import { useCan } from '@/features/server/hooks';
import { getTRPCClient } from '@/lib/trpc';
import { Permission, PluginSlot, TestId } from '@sharkord/shared';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuSeparator,
  ContextMenuTrigger
} from '@sharkord/ui';
import { memo, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

type TCategoryContextMenuProps = {
  children: React.ReactNode;
  categoryId: number;
};

const CategoryContextMenu = memo(
  ({ children, categoryId }: TCategoryContextMenuProps) => {
    const { t } = useTranslation('sidebar');
    const can = useCan();

    const category = useCategoryById(categoryId);

    const target = useMemo(() => ({ categoryId }), [categoryId]);
    const menu = usePluginMenu(PluginSlot.CATEGORY_CONTEXT_MENU, target);

    const onDeleteClick = useCallback(async () => {
      const choice = await requestConfirmation({
        title: t('deleteCategoryTitle'),
        message: t('deleteCategoryMsg'),
        confirmLabel: t('deleteLabel'),
        cancelLabel: t('cancel', { ns: 'common' }),
        variant: 'danger'
      });

      if (!choice) return;

      const trpc = getTRPCClient();

      try {
        await trpc.categories.delete.mutate({ categoryId });
        toast.success(t('categoryDeleted'));
      } catch {
        toast.error(t('failedDeleteCategory'));
      }
    }, [categoryId, t]);

    const onEditClick = useCallback(() => {
      openServerScreen(ServerScreen.CATEGORY_SETTINGS, { categoryId });
    }, [categoryId]);

    if (!can(Permission.MANAGE_CATEGORIES)) {
      return <PluginMenu menu={menu}>{children}</PluginMenu>;
    }

    return (
      <ContextMenu>
        <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
        <ContextMenuContent>
          <ContextMenuLabel>{category?.name}</ContextMenuLabel>
          <ContextMenuSeparator />
          <ContextMenuItem onClick={onEditClick}>
            {t('editLabel')}
          </ContextMenuItem>
          <ContextMenuItem
            data-testid={TestId.CATEGORY_MENU_DELETE}
            variant="destructive"
            onClick={onDeleteClick}
          >
            {t('deleteLabel')}
          </ContextMenuItem>
          <PluginMenuItems menu={menu} />
        </ContextMenuContent>
      </ContextMenu>
    );
  }
);

export { CategoryContextMenu };
