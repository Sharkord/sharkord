import { Dialog } from '@/components/dialogs/dialogs';
import { closeDialogs, openDialog } from '@/features/dialogs/actions';
import {
  dialogInfoSelector,
  isPluginDialogOpenSelector
} from '@/features/dialogs/selectors';
import { store, type IRootState } from '@/features/store';
import type { TPluginDialog, TPluginDialogOptions } from '@sharkord/shared';
import { useCallback, useMemo } from 'react';
import { useSelector } from 'react-redux';
import { canOpenPluginDialogSelector } from '../selectors';
import { usePluginId } from './plugin-id-context';

const usePluginDialog = (): TPluginDialog => {
  const pluginId = usePluginId();
  const isOpen = useSelector((state: IRootState) =>
    isPluginDialogOpenSelector(state, pluginId)
  );

  const open = useCallback(
    (options: TPluginDialogOptions) => {
      if (!pluginId) return;

      const state = store.getState();
      const dialog = dialogInfoSelector(state);

      if (!canOpenPluginDialogSelector(state, pluginId)) return;

      if (
        dialog.isOpen &&
        !dialog.closing &&
        !isPluginDialogOpenSelector(state, pluginId)
      ) {
        return;
      }

      openDialog(Dialog.PLUGIN, { pluginId, getOptions: () => options });
    },
    [pluginId]
  );

  const updateDialog = useCallback(
    (changes: Partial<TPluginDialogOptions>) => {
      const state = store.getState();

      if (!isPluginDialogOpenSelector(state, pluginId)) return;

      const { props } = dialogInfoSelector(state);
      const options: TPluginDialogOptions = props.getOptions();

      open({ ...options, ...changes });
    },
    [open, pluginId]
  );

  const closeDialog = useCallback(() => {
    const state = store.getState();

    if (isPluginDialogOpenSelector(state, pluginId)) {
      closeDialogs();
    }
  }, [pluginId]);

  return useMemo(
    () => ({
      isOpen,
      openDialog: open,
      updateDialog,
      closeDialog
    }),
    [isOpen, open, updateDialog, closeDialog]
  );
};

export { usePluginDialog };
