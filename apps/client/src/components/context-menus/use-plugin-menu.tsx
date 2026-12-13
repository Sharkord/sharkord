import { PluginComponentFrame } from '@/components/plugin-slot-renderer/plugin-component-frame';
import { useCan, usePluginMenuEntries } from '@/features/server/hooks';
import {
  Permission,
  type TPluginMenuItem,
  type TPluginMenuSlot,
  type TPluginSlotProps
} from '@sharkord/shared';
import { useCallback, type ReactNode } from 'react';
import { MenuAction } from './plugin-menu';

export const usePluginMenu = <S extends TPluginMenuSlot>(
  slot: S,
  target: TPluginSlotProps[S] | undefined
) => {
  const allowed = usePluginMenuEntries(slot);
  const can = useCan();

  const getItems = useCallback(() => {
    if (!target) return null;

    const items: ReactNode[] = [];

    for (const [pluginId, slots] of allowed) {
      const actions = slots[slot] as TPluginMenuItem<S>[];

      for (const action of actions) {
        try {
          if (action.visible && !action.visible(target)) continue;

          const label =
            typeof action.label === 'function'
              ? action.label(target)
              : action.label;

          if (typeof label !== 'string' || !label.trim()) continue;

          const Icon = action.icon;

          const disabled =
            typeof action.disabled === 'function'
              ? action.disabled(target)
              : action.disabled;

          const select = () => action.onSelect(target);

          items.push(
            <PluginComponentFrame
              pluginId={pluginId}
              slotId={slot}
              key={`${pluginId}:${action.id}`}
            >
              <MenuAction
                label={label}
                icon={Icon && <Icon {...target} />}
                disabled={disabled}
                select={select}
              />
            </PluginComponentFrame>
          );
        } catch (error) {
          console.error(
            'Plugin menu action could not be displayed',
            pluginId,
            action.id,
            error
          );
        }
      }
    }

    return items.length ? items : null;
  }, [allowed, slot, target]);

  if (!target || !allowed.length || !can(Permission.USE_PLUGINS)) return null;

  return getItems;
};
