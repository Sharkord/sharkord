import { PluginComponentFrame } from '@/components/plugin-slot-renderer/plugin-component-frame';
import { useCanOpenPluginDialog } from '@/features/server/hooks';
import type { TPluginDialogOptions } from '@sharkord/shared';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@sharkord/ui';
import { memo, useEffect } from 'react';
import type { TDialogBaseProps } from '../types';

type TPluginDialogProps = TDialogBaseProps & {
  pluginId: string;
  getOptions: () => TPluginDialogOptions;
};

const PluginDialog = memo(
  ({ pluginId, getOptions, isOpen, close }: TPluginDialogProps) => {
    const available = useCanOpenPluginDialog(pluginId);

    useEffect(() => {
      if (isOpen && !available) {
        close();
      }
    }, [isOpen, available, close]);

    if (!available) return null;

    const { title, description, content } = getOptions();

    return (
      <Dialog open={isOpen} onOpenChange={close}>
        <DialogContent close={close}>
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            {description && (
              <DialogDescription>{description}</DialogDescription>
            )}
          </DialogHeader>

          <PluginComponentFrame
            key={pluginId}
            pluginId={pluginId}
            slotId="dialog"
          >
            {content}
          </PluginComponentFrame>
        </DialogContent>
      </Dialog>
    );
  }
);

export { PluginDialog };
