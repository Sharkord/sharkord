import { usePluginMenu } from '@/components/context-menus/use-plugin-menu';
import { UserAvatar } from '@/components/user-avatar';
import { useStreamVolumeControl } from '@/components/voice-provider/hooks/use-stream-volume-control';
import { useCan } from '@/features/server/hooks';
import type { TVoiceUser } from '@/features/server/types';
import { useIsOwnUser } from '@/features/server/users/hooks';
import { useSpeakingState } from '@/features/server/voice/hooks';
import { Permission, PluginSlot } from '@sharkord/shared';
import { cn } from '@sharkord/ui';
import {
  HeadphoneOff,
  Headphones,
  Mic,
  MicOff,
  Monitor,
  Video,
  VolumeX
} from 'lucide-react';
import { memo, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { PluginSlotRenderer } from '../plugin-slot-renderer';
import { UserPopover } from '../user-popover';
import { VOICE_USER_DND_MIME } from './helpers';
import { StreamContextMenu } from './stream-context-menu';

type TVoiceUserProps = {
  userId: number;
  channelId: number;
  user: TVoiceUser;
  isOwnChannel?: boolean;
};

const VoiceUser = memo(
  ({ user, channelId, isOwnChannel = false }: TVoiceUserProps) => {
    const { t } = useTranslation('common');
    const isOwnUser = useIsOwnUser(user.id);
    const { isMuted } = useStreamVolumeControl({
      type: 'user',
      userId: user.id
    });
    const { isActivelySpeaking, speakingEffectClass } = useSpeakingState(
      user.id
    );
    const can = useCan();
    const shouldShowMuteIndicator = isOwnChannel && !isOwnUser && isMuted;
    const canMove = !isOwnUser && can(Permission.MOVE_MEMBERS);
    const micTitle = user.state.serverMuted ? t('mutedByModerator') : undefined;

    const pluginSlotProps = useMemo(
      () => ({ channelId, userId: user.id }),
      [channelId, user.id]
    );

    const menu = usePluginMenu(
      PluginSlot.VOICE_PARTICIPANT_CONTEXT_MENU,
      pluginSlotProps
    );

    const handleDragStart = useCallback(
      (e: React.DragEvent<HTMLDivElement>) => {
        e.dataTransfer.setData(VOICE_USER_DND_MIME, String(user.id));
        e.dataTransfer.effectAllowed = 'move';
      },
      [user.id]
    );

    const userRow = (
      <div
        draggable={canMove}
        onDragStart={canMove ? handleDragStart : undefined}
        className={cn(
          'flex items-center gap-2 px-2 py-1 rounded hover:bg-accent/30 text-sm',
          canMove && 'cursor-grab active:cursor-grabbing'
        )}
      >
        <span
          className={cn(
            'relative flex rounded-full',
            isActivelySpeaking && speakingEffectClass
          )}
        >
          <UserAvatar
            userId={user.id}
            className="h-5 w-5"
            showUserPopover={true}
            showStatusBadge={false}
          />
        </span>

        <span className="flex-1 text-muted-foreground truncate text-xs">
          {user.name}
        </span>

        <PluginSlotRenderer
          slotId={PluginSlot.VOICE_USER_ROW}
          props={pluginSlotProps}
        />

        <div className="flex items-center gap-1 opacity-60">
          {shouldShowMuteIndicator && (
            <VolumeX className="h-3 w-3 text-red-500" />
          )}

          <div title={micTitle}>
            {user.state.micMuted ? (
              <MicOff
                className={cn(
                  'h-3 w-3',
                  user.state.serverMuted ? 'text-orange-500' : 'text-red-500'
                )}
              />
            ) : (
              <Mic className="h-3 w-3 text-green-500" />
            )}
          </div>

          <div>
            {user.state.soundMuted ? (
              <HeadphoneOff className="h-3 w-3 text-red-500" />
            ) : (
              <Headphones className="h-3 w-3 text-green-500" />
            )}
          </div>

          {user.state.webcamEnabled && (
            <Video className="h-3 w-3 text-blue-500" />
          )}

          {user.state.sharingScreen && (
            <Monitor className="h-3 w-3 text-purple-500" />
          )}
        </div>
      </div>
    );

    if (isOwnUser || !isOwnChannel) {
      return (
        <UserPopover menu={menu} userId={user.id}>
          {userRow}
        </UserPopover>
      );
    }

    return (
      <StreamContextMenu
        menu={menu}
        type="user"
        userId={user.id}
        name={user.name}
      >
        <UserPopover userId={user.id}>{userRow}</UserPopover>
      </StreamContextMenu>
    );
  }
);

export { VoiceUser };
