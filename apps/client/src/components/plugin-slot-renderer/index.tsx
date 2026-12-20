import { useVisiblePluginSlotEntries } from '@/features/server/hooks';
import {
  PluginSlot,
  type TPluginReactComponent,
  type TPluginSlotProps
} from '@sharkord/shared';
import { memo, type ReactNode } from 'react';
import { PluginComponentFrame } from './plugin-component-frame';

type TPluginSlotRendererProps<S extends PluginSlot> = {
  slotId: S;
  onlyPluginId?: string;
  props?: TPluginSlotProps[S];
  fallback?: ReactNode;
};

const PluginSlotRenderer = memo(
  <S extends PluginSlot>({
    slotId,
    onlyPluginId,
    props,
    fallback = null
  }: TPluginSlotRendererProps<S>) => {
    const visibleEntries = useVisiblePluginSlotEntries(slotId);

    const entries = onlyPluginId
      ? visibleEntries.filter(([pluginId]) => pluginId === onlyPluginId)
      : visibleEntries;

    if (entries.length === 0) {
      return fallback;
    }

    const content = entries.map(([pluginId, components]) =>
      components.map((RawComponent, index) => {
        const Component = RawComponent as TPluginReactComponent<
          TPluginSlotProps[S]
        >;

        return (
          <PluginComponentFrame
            pluginId={pluginId}
            slotId={slotId}
            key={`${pluginId}-${index}`}
          >
            <Component {...props!} />
          </PluginComponentFrame>
        );
      })
    );

    return <>{content}</>;
  }
);

export { PluginSlotRenderer };
