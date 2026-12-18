import { Dialog } from '@/components/dialogs/dialogs';
import { ServerScreen } from '@/components/server-screens/screens';
import {
  openVoiceChatSidebar,
  setMessageJumpTarget,
  setSelectedThread
} from '@/features/app/actions';
import { openDialog } from '@/features/dialogs/actions';
import {
  closeServerScreens,
  openServerScreen
} from '@/features/server-screens/actions';
import { store } from '@/features/store';
import { ChannelType, type TPluginNavigationActions } from '@sharkord/shared';
import { jumpToMessage, setActivePluginPage } from '../actions';
import { openDirectMessage } from '../dms/actions';
import {
  sidebarPluginPagesSelector,
  visibleChannelByIdSelector
} from '../selectors';
import { setThreadsOpen } from '../threads/actions';
import { userByIdSelector } from '../users/selectors';

const showThread = (channelId: number, parentMessageId: number) => {
  closeServerScreens();
  setThreadsOpen(true);
  setSelectedThread({ channelId, parentMessageId });
};

export const navigationActions: TPluginNavigationActions = {
  jumpToMessage: ({ channelId, messageId, parentMessageId }) => {
    const state = store.getState();
    const channel = visibleChannelByIdSelector(state, channelId);

    if (!channel) return;

    const target = {
      channelId,
      messageId,
      parentMessageId,
      isDm: channel.isDm
    };

    if (parentMessageId !== undefined) {
      showThread(channelId, parentMessageId);
      setMessageJumpTarget(target);

      return;
    }

    closeServerScreens();

    if (!channel.isDm && channel.type === ChannelType.VOICE) {
      openVoiceChatSidebar(channelId);
      setMessageJumpTarget(target);

      return;
    }

    jumpToMessage(target);
  },
  openThread: ({ channelId, parentMessageId }) => {
    const state = store.getState();
    const channel = visibleChannelByIdSelector(state, channelId);

    if (channel) {
      showThread(channelId, parentMessageId);
    }
  },
  openUserProfile: (userId) => {
    const state = store.getState();

    if (userByIdSelector(state, userId)) {
      openDialog(Dialog.USER_PROFILE, { userId });
    }
  },
  openPluginPage: (pluginId, pageId, params) => {
    const state = store.getState();
    const pages = sidebarPluginPagesSelector(state);
    const page = pages.find(
      (item) => item.pluginId === pluginId && item.pageId === pageId
    );

    if (!page) return;

    closeServerScreens();
    setActivePluginPage({ pluginId, pageId, params });
  },
  openUserSettings: (tab) =>
    openServerScreen(ServerScreen.USER_SETTINGS, { initialTab: tab }),
  openDirectMessage: async (userId) => {
    const channelId = await openDirectMessage(userId);

    closeServerScreens();

    return channelId;
  }
};
