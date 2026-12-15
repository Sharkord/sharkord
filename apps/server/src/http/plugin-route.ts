import type http from 'http';
import { getUserByToken } from '../db/queries/users';
import { getWsInfo } from '../helpers/get-ws-info';
import { canInvoke } from '../helpers/plugin-capability-access';
import { getRateLimit } from '../helpers/rate-limits';
import type { TPluginHttpRoute } from '../plugins/http-route-registry';
import { createRateLimiter } from '../utils/rate-limiters/rate-limiter';
import {
  enforceHttpRateLimit,
  getRequestToken,
  sendJsonError
} from './helpers';

const pluginRouteRateLimiter = createRateLimiter({
  getLimit: () => getRateLimit(),
  maxEntries: 100_000
});

const runPluginRoute = async (
  req: http.IncomingMessage,
  res: http.ServerResponse,
  route: TPluginHttpRoute
) => {
  const allowed = enforceHttpRateLimit(
    res,
    pluginRouteRateLimiter,
    getWsInfo(undefined, req)?.ip,
    {
      route: `${route.method} /plugins/${route.pluginId}${route.path}`,
      message: 'Too many requests. Please try again shortly.'
    }
  );

  if (!allowed) {
    req.resume();

    return;
  }

  const { options } = route;
  const needsCaller =
    options.auth ||
    !!options.requiresPermission ||
    options.requiresNativePermission;

  if (!needsCaller) {
    return route.handler(req, res, {});
  }

  const user = await getUserByToken(getRequestToken(req));

  if (!user) {
    sendJsonError(res, 401, 'Authentication required.');
    req.resume();

    return;
  }

  const canUseRoute = await canInvoke(user.id, route.pluginId, options);

  if (!canUseRoute) {
    sendJsonError(res, 403, 'Insufficient permissions.');
    req.resume();

    return;
  }

  return route.handler(req, res, { userId: user.id });
};

export { runPluginRoute };
