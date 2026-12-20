import { Dialog } from '@/components/dialogs/dialogs';
import {
  closeDialogs,
  openDialog,
  requestConfirmation
} from '@/features/dialogs/actions';
import {
  dialogInfoSelector,
  isPluginDialogOpenSelector
} from '@/features/dialogs/selectors';
import { store, type IRootState } from '@/features/store';
import type {
  TPluginConfirmOptions,
  TPluginDialog,
  TPluginDialogOptions
} from '@sharkord/shared';
import { useCallback, useMemo } from 'react';
import { useSelector } from 'react-redux';
import { canUsePluginUiSelector } from '../selectors';
import { usePluginId } from './plugin-id-context';

const usePluginDialog = (): TPluginDialog => {
  const pluginId = usePluginId();
  const isOpen = useSelector((state: IRootState) =>
    isPluginDialogOpenSelector(state, pluginId)
  );

  const canOpen = useCallback(() => {
    if (!pluginId) return false;

    const state = store.getState();
    const dialog = dialogInfoSelector(state);

    if (!canUsePluginUiSelector(state, pluginId)) return false;

    return (
      !dialog.isOpen ||
      dialog.closing ||
      isPluginDialogOpenSelector(state, pluginId)
    );
  }, [pluginId]);

  const open = useCallback(
    (options: TPluginDialogOptions) => {
      if (!canOpen()) return;

      openDialog(Dialog.PLUGIN, { pluginId, getOptions: () => options });
    },
    [canOpen, pluginId]
  );

  const confirm = useCallback(
    async (options: TPluginConfirmOptions) => {
      if (!canOpen()) return false;

      return requestConfirmation(options);
    },
    [canOpen]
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
      closeDialog,
      confirm
    }),
    [isOpen, open, updateDialog, closeDialog, confirm]
  );
};

export { usePluginDialog };
