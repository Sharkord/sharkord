import { expect, spyOn, test } from 'bun:test';
import { toast } from 'sonner';
import {
  PLUGIN_NOTIFICATION_LIMIT,
  takePluginNotificationSlot
} from '../plugin-notification-rate-limit';
import {
  createPluginToast,
  dismissUnloadedPluginToasts
} from '../plugin-toast';

test('identical local IDs stay separate across plugins, dismissal and unload', () => {
  const active = new Set<string | number>(['import']);
  const list = spyOn(toast, 'getToasts');
  const loading = spyOn(toast, 'loading');
  const dismiss = spyOn(toast, 'dismiss');

  list.mockImplementation(() => Array.from(active, (id) => ({ id })));
  loading.mockImplementation((_message, options) => {
    const id = options!.id!;

    active.add(id);

    return id;
  });
  dismiss.mockImplementation((id) => {
    active.delete(id!);

    return id!;
  });

  try {
    const first = createPluginToast('library', () => true);
    const second = createPluginToast('library:copy', () => true);

    first.loading('Import', { id: 'import' });
    second.loading('Import', { id: 'import' });
    expect(active.size).toBe(3);

    first.dismiss('import');
    expect(active.size).toBe(2);

    dismissUnloadedPluginToasts(['library:copy']);
    expect(active.size).toBe(2);

    dismissUnloadedPluginToasts([]);
    expect([...active]).toEqual(['import']);
  } finally {
    list.mockRestore();
    loading.mockRestore();
    dismiss.mockRestore();
  }
});

test('system notifications and new toasts share the same per-plugin limit', () => {
  const pluginId = 'mixed-feedback';
  const plugin = createPluginToast(pluginId, () => true);
  const info = spyOn(toast, 'info');

  info.mockReturnValue('feedback');

  try {
    for (let i = 1; i < PLUGIN_NOTIFICATION_LIMIT; i++) {
      takePluginNotificationSlot(pluginId, Date.now());
    }

    expect(plugin.info('Last slot')).toBeDefined();
    expect(takePluginNotificationSlot(pluginId, Date.now())).toBe(false);
    expect(plugin.info('Over limit')).toBeUndefined();
    expect(info).toHaveBeenCalledTimes(1);
  } finally {
    info.mockRestore();
  }
});
