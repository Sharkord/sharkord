import {
  Permission,
  ServerAlertSection,
  type TServerAlerts
} from '@sharkord/shared';
import { pluginManager } from '../plugins';
import type { Context } from '../utils/trpc';

type TServerAlertSource = {
  section: ServerAlertSection;
  permission: Permission;
  count: () => number;
};

const SOURCES: TServerAlertSource[] = [
  {
    section: ServerAlertSection.PLUGINS,
    permission: Permission.MANAGE_PLUGINS,
    count: () => pluginManager.getLoadErrorCount()
  }
];

const getServerAlerts = async (ctx: Context): Promise<TServerAlerts> => {
  const allowed = await Promise.all(
    SOURCES.map(({ permission }) => ctx.hasPermission(permission))
  );

  const alerts: TServerAlerts = {};

  SOURCES.forEach(({ section, count }, index) => {
    if (!allowed[index]) return;

    const total = count();

    if (total > 0) {
      alerts[section] = total;
    }
  });

  return alerts;
};

export { getServerAlerts };
