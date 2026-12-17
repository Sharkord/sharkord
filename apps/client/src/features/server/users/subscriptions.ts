import { store } from '@/features/store';
import { logDebug } from '@/helpers/browser-logger';
import { getTRPCClient } from '@/lib/trpc';
import { UserStatus, type TJoinedPublicUser } from '@sharkord/shared';
import { getIdChanges } from '../plugins/client-event-changes';
import { dispatchClientEvent } from '../plugins/client-events';
import { handleSubscriptionError } from '../subscription-error';
import {
  addUser,
  handleUserJoin,
  reassignUser,
  updateUser,
  wipeUser
} from './actions';
import { userByIdSelector } from './selectors';

const subscribeToUsers = () => {
  const trpc = getTRPCClient();

  const onUserJoinSub = trpc.users.onJoin.subscribe(undefined, {
    onData: (user: TJoinedPublicUser) => {
      logDebug('[EVENTS] users.onJoin', { user });
      handleUserJoin(user);
      dispatchClientEvent('user:joined', user);
    },
    onError: handleSubscriptionError('onUserJoin')
  });

  const onUserCreateSub = trpc.users.onCreate.subscribe(undefined, {
    onData: (user: TJoinedPublicUser) => {
      logDebug('[EVENTS] users.onCreate', { user });
      addUser(user);
      dispatchClientEvent('user:created', user);
    },
    onError: handleSubscriptionError('onUserCreate')
  });

  const onUserLeaveSub = trpc.users.onLeave.subscribe(undefined, {
    onData: (userId: number) => {
      logDebug('[EVENTS] users.onLeave', { userId });
      updateUser(userId, { status: UserStatus.OFFLINE });
      dispatchClientEvent('user:left', { userId });
    },
    onError: handleSubscriptionError('onUserLeave')
  });

  const onUserUpdateSub = trpc.users.onUpdate.subscribe(undefined, {
    onData: (user: TJoinedPublicUser) => {
      logDebug('[EVENTS] users.onUpdate', { user });

      const previous = userByIdSelector(store.getState(), user.id);

      updateUser(user.id, user);
      dispatchClientEvent('user:updated', user);

      if (!previous) return;

      const { added, removed } = getIdChanges(previous.roleIds, user.roleIds);

      added.forEach((roleId) => {
        dispatchClientEvent('role:assigned', { userId: user.id, roleId });
      });

      removed.forEach((roleId) => {
        dispatchClientEvent('role:removed', { userId: user.id, roleId });
      });
    },
    onError: handleSubscriptionError('onUserUpdate')
  });

  const onUserDeleteSub = trpc.users.onDelete.subscribe(undefined, {
    onData: ({ isWipe, userId, deletedUserId }) => {
      logDebug('[EVENTS] users.onDelete', { isWipe, userId, deletedUserId });

      if (isWipe) {
        wipeUser(userId);
      } else {
        reassignUser(userId, deletedUserId);
      }
      dispatchClientEvent('user:deleted', { userId, deletedUserId, isWipe });
    },
    onError: handleSubscriptionError('onUserDelete')
  });

  return () => {
    onUserJoinSub.unsubscribe();
    onUserLeaveSub.unsubscribe();
    onUserUpdateSub.unsubscribe();
    onUserCreateSub.unsubscribe();
    onUserDeleteSub.unsubscribe();
  };
};

export { subscribeToUsers };
