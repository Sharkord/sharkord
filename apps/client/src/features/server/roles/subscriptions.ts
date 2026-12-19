import { logDebug } from '@/helpers/browser-logger';
import { getTRPCClient } from '@/lib/trpc';
import type { TJoinedRole } from '@sharkord/shared';
import { dispatchClientEvent } from '../plugins/client-events';
import { handleSubscriptionError } from '../subscription-error';
import { addRole, removeRole, updateRole } from './actions';

const subscribeToRoles = () => {
  const trpc = getTRPCClient();

  const onRoleCreateSub = trpc.roles.onCreate.subscribe(undefined, {
    onData: (role: TJoinedRole) => {
      logDebug('[EVENTS] roles.onCreate', { role });
      addRole(role);
      dispatchClientEvent('role:created', role);
    },
    onError: handleSubscriptionError('onRoleCreate')
  });

  const onRoleDeleteSub = trpc.roles.onDelete.subscribe(undefined, {
    onData: (roleId: number) => {
      logDebug('[EVENTS] roles.onDelete', { roleId });
      removeRole(roleId);
      dispatchClientEvent('role:deleted', { roleId });
    },
    onError: handleSubscriptionError('onRoleDelete')
  });

  const onRoleUpdateSub = trpc.roles.onUpdate.subscribe(undefined, {
    onData: (role: TJoinedRole) => {
      logDebug('[EVENTS] roles.onUpdate', { role });
      updateRole(role.id, role);
      dispatchClientEvent('role:updated', role);
    },
    onError: handleSubscriptionError('onRoleUpdate')
  });

  return () => {
    onRoleCreateSub.unsubscribe();
    onRoleDeleteSub.unsubscribe();
    onRoleUpdateSub.unsubscribe();
  };
};

export { subscribeToRoles };
