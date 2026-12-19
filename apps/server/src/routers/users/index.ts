import { t } from '../../utils/trpc';
import { addRoleRoute } from './add-role';
import { banRoute } from './ban';
import { changeAvatarRoute } from './change-avatar';
import { changeBannerRoute } from './change-banner';
import { deleteOwnAccountRoute } from './delete-own-account';
import { deleteUserRoute } from './delete-user';
import { disconnectOwnSessionRoute } from './disconnect-own-session';
import { disconnectSessionRoute } from './disconnect-session';
import {
  onUserCreateRoute,
  onUserDeleteRoute,
  onUserJoinRoute,
  onUserLeaveRoute,
  onUserUpdateRoute
} from './events';
import { generateRecoveryCodeRoute } from './generate-recovery-code';
import { generateResetCodeRoute } from './generate-reset-code';
import { getOwnSessionsRoute } from './get-own-sessions';
import { getUserInfoRoute } from './get-user-info';
import { getUserSessionsRoute } from './get-user-sessions';
import { getUsersRoute } from './get-users';
import { kickRoute } from './kick';
import { removeRoleRoute } from './remove-role';
import { unbanRoute } from './unban';
import { updatePasswordRoute } from './update-password';
import { updateUserRoute } from './update-user';

export const usersRouter = t.router({
  changeAvatar: changeAvatarRoute,
  changeBanner: changeBannerRoute,
  addRole: addRoleRoute,
  removeRole: removeRoleRoute,
  update: updateUserRoute,
  updatePassword: updatePasswordRoute,
  generateRecoveryCode: generateRecoveryCodeRoute,
  generateResetCode: generateResetCodeRoute,
  getInfo: getUserInfoRoute,
  getSessions: getUserSessionsRoute,
  getOwnSessions: getOwnSessionsRoute,
  getAll: getUsersRoute,
  kick: kickRoute,
  disconnectSession: disconnectSessionRoute,
  disconnectOwnSession: disconnectOwnSessionRoute,
  ban: banRoute,
  unban: unbanRoute,
  delete: deleteUserRoute,
  deleteOwn: deleteOwnAccountRoute,
  onJoin: onUserJoinRoute,
  onLeave: onUserLeaveRoute,
  onUpdate: onUserUpdateRoute,
  onCreate: onUserCreateRoute,
  onDelete: onUserDeleteRoute
});
