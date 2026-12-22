import { PluginComponentFrame } from '@/components/plugin-slot-renderer/plugin-component-frame';
import type {
  TPluginReactComponent,
  TPluginStreamComponent,
  TPluginStreamComponentProps
} from '@sharkord/shared';
import { memo } from 'react';

const DEFAULT_PROPS: Record<string, unknown> = {};

type TPluginStreamContentProps = {
  Component: TPluginReactComponent<TPluginStreamComponentProps>;
  pluginId: string;
  channelId: number;
  streamId: number;
  component: TPluginStreamComponent;
};

const PluginStreamContent = memo(
  ({
    Component,
    pluginId,
    channelId,
    streamId,
    component
  }: TPluginStreamContentProps) => (
    <div className="absolute inset-0">
      <PluginComponentFrame
        pluginId={pluginId}
        slotId={`stream:${component.name}`}
      >
        <Component
          channelId={channelId}
          streamId={streamId}
          props={component.props ?? DEFAULT_PROPS}
        />
      </PluginComponentFrame>
    </div>
  )
);

export { PluginStreamContent };
