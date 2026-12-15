import type { TPluginToast, TPluginToastOptions } from '@sharkord/shared';
import { toast } from 'sonner';
import {
  PLUGIN_NOTIFICATION_LIMIT,
  takePluginNotificationSlot
} from './plugin-notification-rate-limit';

const PREFIX = 'plugin-toast:';

let nextId = 0;

const pluginPrefix = (pluginId: string) =>
  `${PREFIX}${encodeURIComponent(pluginId)}:`;

const dismissUnloadedPluginToasts = (pluginIds: string[]) => {
  const prefixes = pluginIds.map(pluginPrefix);

  for (const { id } of toast.getToasts()) {
    if (typeof id !== 'string' || !id.startsWith(PREFIX)) continue;

    if (prefixes.some((prefix) => id.startsWith(prefix))) continue;

    toast.dismiss(id);
  }
};

const createPluginToast = (
  pluginId: string | null,
  canUse: () => boolean
): TPluginToast => {
  const prefix = pluginPrefix(pluginId ?? '');

  const show =
    (type: Exclude<keyof TPluginToast, 'dismiss'>) =>
    (message: string, options: TPluginToastOptions = {}) => {
      if (!pluginId || !canUse()) return;

      const toasts = toast.getToasts();
      const active = new Set<string>();

      for (const { id } of toasts) {
        if (typeof id === 'string' && id.startsWith(prefix)) {
          active.add(id);
        }
      }

      let id = options.id;

      if (id === undefined) {
        do {
          id = String(++nextId);
        } while (active.has(prefix + id));
      }

      const scopedId = prefix + id;

      if (!active.has(scopedId)) {
        if (active.size >= PLUGIN_NOTIFICATION_LIMIT) return;

        if (!takePluginNotificationSlot(pluginId, Date.now())) return;
      }

      const { action, description, duration } = options;

      const onClick = async () => {
        if (!canUse()) return;

        try {
          await action?.onClick();
        } catch (error) {
          console.error(`Toast action failed for plugin ${pluginId}`, error);
        }
      };

      toast[type](message, {
        id: scopedId,
        description,
        duration,
        action: action ? { label: action.label, onClick } : undefined
      });

      return id;
    };

  return {
    success: show('success'),
    error: show('error'),
    warning: show('warning'),
    info: show('info'),
    loading: show('loading'),
    dismiss: (id) => {
      if (!pluginId) return;

      const scopedId = prefix + id;
      const toasts = toast.getToasts();

      if (toasts.some((item) => item.id === scopedId)) {
        toast.dismiss(scopedId);
      }
    }
  };
};

export { createPluginToast, dismissUnloadedPluginToasts };
