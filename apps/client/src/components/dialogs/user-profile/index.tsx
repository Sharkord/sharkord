import { UserPopoverContent } from '@/components/user-popover/user-popover-content';
import { useUserById } from '@/features/server/users/hooks';
import { getRenderedUsername } from '@/helpers/get-rendered-username';
import { Dialog, DialogClose, DialogContent, DialogTitle } from '@sharkord/ui';
import { memo } from 'react';
import type { TDialogBaseProps } from '../types';

type TUserProfileDialogProps = TDialogBaseProps & { userId: number };

const UserProfileDialog = memo(
  ({ userId, isOpen, close }: TUserProfileDialogProps) => {
    const user = useUserById(userId);

    if (!user) return null;

    return (
      <Dialog open={isOpen} onOpenChange={close}>
        <DialogContent
          className="w-80 gap-0 p-0"
          close={close}
          aria-describedby={undefined}
        >
          <DialogTitle className="sr-only">
            {getRenderedUsername(user)}
          </DialogTitle>
          <UserPopoverContent userId={userId} Close={DialogClose} />
        </DialogContent>
      </Dialog>
    );
  }
);

export { UserProfileDialog };
