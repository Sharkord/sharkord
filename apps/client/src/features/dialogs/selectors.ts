import { Dialog } from '@/components/dialogs/dialogs';
import type { IRootState } from '../store';

export const dialogInfoSelector = (state: IRootState) => state.dialog;

export const isPluginDialogOpenSelector = (
  state: IRootState,
  pluginId: string | null
) => {
  const { openDialog, props, closing } = dialogInfoSelector(state);

  return (
    openDialog === Dialog.PLUGIN && props.pluginId === pluginId && !closing
  );
};
