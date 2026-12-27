import type { ComponentType, ReactNode } from 'react';
import type {
  TPluginNotification,
  TPluginNotificationTarget
} from '../notifications';
import type { ChannelPermission, Permission } from '../statics/permissions';
import type {
  TCategory,
  TChannel,
  TJoinedEmoji,
  TJoinedMessage,
  TJoinedPublicUser,
  TJoinedRole,
  TSearchResults
} from '../tables';
import type {
  TChannelPermissionsMap,
  TMessagesCursor,
  TPublicServerSettings
} from '../types';
import type { TVoiceMap, TVoiceUserState } from '../voice';
import type { PluginCapabilityType } from './capabilities';
import type { TPluginPageParams } from './components';
import type { TPluginMetadata } from './manifest';

/**
 * The slice of the client's state a plugin component can read, through
 * `store.getState()`. A snapshot, not live: subscribe to be told it changed.
 */
export type TPluginStoreState = {
  /** public profiles known to the client. */
  users: TJoinedPublicUser[];
  /** channel metadata known to the client. */
  channels: TChannel[];
  /** categories in the channel list. */
  categories: TCategory[];
  /** server roles and their global permissions. */
  roles: TJoinedRole[];
  /** custom server emojis. */
  emojis: TJoinedEmoji[];
  /** metadata for loaded plugins. */
  plugins: TPluginMetadata[];
  /** signed-in user ID, absent before sign-in. */
  ownUserId: number | undefined;
  /** channel selected in the server view. */
  selectedChannelId: number | undefined;
  /** direct message currently open in the main view. */
  selectedDmChannelId: number | undefined;
  /** open sidebar thread or the thread selected in the threads view. */
  activeThread: { channelId: number; parentMessageId: number } | undefined;
  /** plugin page open in the main view. */
  activePluginPage:
    | { pluginId: string; pageId: string; params?: TPluginPageParams }
    | undefined;
  /** voice channel joined on this device. */
  currentVoiceChannelId: number | undefined;
  /** local voice controls while connected. silence plugin audio when soundMuted is true. */
  ownVoiceState: TVoiceUserState;
  /** participants and their voice states by visible channel ID, then user ID under users. */
  voiceMap: TVoiceMap;
  /** participants detected speaking locally in the current call. */
  speakingUserIds: number[];
  /** unread messages per visible channel, including DMs. */
  unreadCounts: Record<number, number>;
  /** total unread messages across visible, unmuted channels and DMs. */
  totalUnreadCount: number;
  /** visible, unmuted channels with unread mentions in loaded messages, including unread DMs. */
  unreadMentionChannelIds: number[];
  /** other users typing in the selected channel or DM. */
  typingUserIds: number[];
  /** other users typing in the active thread. */
  threadTypingUserIds: number[];
  /** pinned messages in the loaded history of the selected channel or DM. */
  loadedPinnedMessages: TJoinedMessage[];
  /** global permissions granted to the signed-in user. */
  permissions: Permission[];
  /** channel permissions by visible channel ID. global requirements still apply. */
  channelPermissions: Record<number, ChannelPermission[]>;
  /** active color scheme. */
  theme: 'light' | 'dark';
  /** current interface language code. */
  language: string;
  /** whether the channel list uses the mobile layout. */
  isMobile: boolean;
  /** whether the channel list is visible. */
  leftSidebarOpen: boolean;
  /** whether the member list is visible. */
  rightSidebarOpen: boolean;
  /** whether a thread is open in the sidebar. */
  threadSidebarOpen: boolean;
  /** whether the voice chat sidebar is open. */
  voiceChatSidebarOpen: boolean;
  /** whether the user enabled keyboard shortcuts. */
  hotkeysEnabled: boolean;
  /** public settings advertised by the server. */
  publicSettings: TPublicServerSettings | undefined;
};

/** identifies a message and the conversation containing it. */
export type TPluginMessageTarget = {
  channelId: number;
  messageId: number;
  parentMessageId?: number;
};

/** page through older messages or request context around a specific message. */
export type TPluginMessagePageOptions = {
  /** number of messages per page, from 1 to 100. */
  limit?: number;
  /** pass the previous page's nextCursor to continue backwards. */
  cursor?: TMessagesCursor | null;
  /** loads a window around this message instead of using the cursor. */
  targetMessageId?: number;
};

/** conversation history in newest-first order. */
export type TPluginMessagePage = {
  messages: TJoinedMessage[];
  /** null when there are no older messages. */
  nextCursor: TMessagesCursor | null;
  /** true when a targeted window ends before the latest message. */
  hasNewer: boolean;
};

/** message operations performed as the signed-in user. */
export type TPluginSendOptions = {
  parentMessageId?: number;
  /** a generated Blob needs a name: `new File([blob], 'chart.png', { type: 'image/png' })` */
  files?: File[];
};

export type TPluginMessageActions = {
  /** fetches one accessible message by ID, including files and reactions. */
  getMessage: (messageId: number) => Promise<TJoinedMessage>;
  /** loads top-level messages in a channel or DM without opening it. */
  getMessages: (
    channelId: number,
    options?: TPluginMessagePageOptions
  ) => Promise<TPluginMessagePage>;
  /** loads replies to a thread root without opening the thread. */
  getThreadMessages: (
    parentMessageId: number,
    options?: TPluginMessagePageOptions
  ) => Promise<TPluginMessagePage>;
  /** fetches all pinned messages in an accessible channel or DM. */
  getPinnedMessages: (channelId: number) => Promise<TJoinedMessage[]>;
  /** searches message text and filenames in visible non-DM channels using 2 to 24 characters. */
  searchMessages: (query: string) => Promise<TSearchResults>;
  /**
   * Sends as the signed-in user. `parentMessageId` posts into that thread.
   * `files` are uploaded first under the same rules as the composer, and when
   * one fails nothing is sent and the promise rejects.
   */
  sendMessage: (
    channelId: number,
    content: string,
    options?: TPluginSendOptions
  ) => Promise<void>;
  /** quotes a message in its channel or thread. pass the MESSAGE_ACTIONS props as the target. */
  replyToMessage: (
    target: TPluginMessageTarget,
    content: string,
    options?: Pick<TPluginSendOptions, 'files'>
  ) => Promise<void>;
  /** replaces the message body using the same formatting as sendMessage. */
  editMessage: (messageId: number, content: string) => Promise<void>;
  /** permanently deletes a message without prompting for confirmation. */
  deleteMessage: (messageId: number) => Promise<void>;
  /** adds or removes the signed-in user's reaction by emoji shortcode. */
  toggleReaction: (messageId: number, emoji: string) => Promise<void>;
  /** pins or unpins a top-level message. repeated requests for the same state have no effect. */
  setMessagePinned: (messageId: number, pinned: boolean) => Promise<void>;
};

/** navigation available to plugins in the signed-in client. */
/** a tab of the user settings: one of Sharkord's own, or a plugin's. */
export type TUserSettingsTab =
  | 'profile'
  | 'devices'
  | 'screen-sharing'
  | 'hotkeys'
  | 'password'
  | 'sessions'
  | 'notifications'
  | 'others'
  | 'delete-account'
  | { pluginId: string };

export type TPluginNavigationActions = {
  /** opens and highlights a message. Include `parentMessageId` for a thread reply. */
  jumpToMessage: (target: TPluginMessageTarget) => void;
  /** opens the thread for the given parent message. */
  openThread: (target: { channelId: number; parentMessageId: number }) => void;
  /** opens the user's profile in a dialog. Unknown user IDs are ignored. */
  openUserProfile: (userId: number) => void;
  /**
   * opens a plugin page visible in the sidebar. The page component receives
   * `params` as a prop, an open page re-renders with the new ones.
   */
  openPluginPage: (
    pluginId: string,
    pageId: string,
    params?: TPluginPageParams
  ) => void;
  /**
   * opens the signed-in user's settings, on the first tab or the one given.
   * `{ pluginId }` is the tab of that plugin's USER_SETTINGS slot. A tab the
   * user cannot see falls back to the first one.
   */
  openUserSettings: (tab?: TUserSettingsTab) => void;
  /** opens a direct conversation and returns its channel ID. */
  openDirectMessage: (userId: number) => Promise<number>;
};

/**
 * What a plugin's client code can ask the app to do, through
 * `window.__SHARKORD_STORE__.actions`.
 *
 * Some host actions require a plugin ID. Inside a rendered component, prefer
 * the SDK hooks when available. They know which plugin they belong to.
 */
export type TPluginActions = TPluginNavigationActions &
  TPluginMessageActions & {
    /** selects a channel in the main view. Selecting a voice channel does not join the call. */
    selectChannel: (channelId: number) => void;
    /** calls one of the plugin's own `ctx.actions.register` functions */
    executePluginAction: <TResponse = unknown, TPayload = unknown>(
      pluginId: string,
      actionName: string,
      payload?: TPayload
    ) => Promise<TResponse>;
    /**
     * Calls one of the plugin's own `ctx.http` routes as the signed-in user: the
     * token is added for you, so a route registered with `auth: true` gets the
     * caller's `userId`. `init` is a normal `fetch` init, which makes this the
     * way to upload a file too: `{ method: 'POST', body: file }`.
     */
    fetchPluginRoute: (
      pluginId: string,
      path: string,
      init?: RequestInit
    ) => Promise<Response>;
    getUserData: (pluginId: string) => Promise<Record<string, unknown>>;
    setUserData: (
      pluginId: string,
      data: Record<string, unknown>
    ) => Promise<void>;
    onPush: (pluginId: string, handler: (data: unknown) => void) => () => void;
    /**
     * Shows a system notification from the plugin. Nothing shows when the user
     * turned plugin notifications off, when one of their roles may not receive
     * this plugin's notifications, or when the plugin sends too many at once.
     */
    notify: (pluginId: string, notification: TPluginNotification) => void;
    /** the `data` of a clicked notification this plugin sent */
    onNotificationClick: (
      pluginId: string,
      handler: (data: TPluginNotificationTarget['data']) => void
    ) => () => void;
  };

export type TPluginUserData<
  T extends Record<string, unknown> = Record<string, unknown>
> = {
  data: T;
  loading: boolean;
  save: (data: T) => Promise<void>;
};

/**
 * `down` when the key goes down and `up` when it is released. A `press` action
 * only ever receives `down`.
 */
export type TPluginHotkeyPhase = 'down' | 'up';

export type TPluginHotkeyMode = 'press' | 'hold';

/**
 * The text a key picker shows, already translated.
 */
export type THotkeyInputLabels = {
  unbound: string;
  recording: string;
  clear: string;
  hint: string;
};

/**
 * An action the user can bind a key to. `id` is unique inside your plugin and
 * the host namespaces it for you. `label` is what the user reads in the Hotkeys
 * settings. `mode` is `press` (default) to fire once per key press, or `hold` to
 * also report the release.
 */
export type TPluginHotkeyAction = {
  id: string;
  label: string;
  mode?: TPluginHotkeyMode;
};

/**
 * Everything one bindable key needs. Spread it into the `HotkeyInput` from
 * `@sharkord/ui` to get a control that records the key. `value` is the stored
 * combo, `display` is the same key as the user should read it, both
 * `undefined` while unbound. `labels` are already translated, `onChange` returns
 * a message when the key is refused and nothing when it is taken, `onClear`
 * removes the bind, and `error` is a problem Sharkord found with the bind.
 */
export type TPluginHotkeyBinding = {
  value: string | undefined;
  display: string | undefined;
  labels: THotkeyInputLabels;
  error: string | undefined;
  onChange: (combo: string) => string | undefined;
  onClear: () => void;
};

/** content displayed in Sharkord's responsive dialog. */
export type TPluginDialogOptions = {
  /** accessible name shown above the content. */
  title: string;
  /** optional explanation below the title. */
  description?: string;
  /** React content rendered in this plugin's context. */
  content: ReactNode;
};

export type TPluginConfirmOptions = {
  title: string;
  message?: string;
  /** defaults to Confirm, in the user's language. */
  confirmLabel?: string;
  /** defaults to Cancel, in the user's language. */
  cancelLabel?: string;
  /** `danger` styles the confirm button for something that cannot be undone. */
  variant?: 'danger' | 'info';
};

/** controls shared by components of the same plugin. */
export type TPluginDialog = {
  /** whether this plugin currently owns the open dialog. */
  isOpen: boolean;
  /** opens a dialog unless another plugin or Sharkord already has one open. */
  openDialog: (options: TPluginDialogOptions) => void;
  /** changes only the supplied fields of this plugin's open dialog. */
  updateDialog: (changes: Partial<TPluginDialogOptions>) => void;
  /** dismisses this plugin's open dialog. */
  closeDialog: () => void;
  /**
   * Asks the user to confirm in Sharkord's own dialog. Resolves `true` on
   * confirm and `false` on cancel, or straight away when another plugin or
   * Sharkord already has a dialog open.
   */
  confirm: (options: TPluginConfirmOptions) => Promise<boolean>;
};

/** metadata for an attachment in the current draft. */
export type TPluginAttachment = {
  /** local ID while uploading, replaced by the file ID on completion. */
  id: string;
  /** original file name. */
  name: string;
  /** file size in bytes. */
  size: number;
  /** upload percentage from 0 to 100, absent once ready to send. */
  progress?: number;
};

/** live draft controls for the composer hosting a plugin component. */
export type TPluginComposer = {
  /** whether the matching composer is mounted and editable. */
  isAvailable: boolean;
  /** plain text of the current draft, without formatting. */
  text: string;
  /** whether the editor contains no content. */
  isEmpty: boolean;
  /** inserts plain text at the cursor or replaces the selection. */
  insertText: (text: string) => void;
  /** replaces the entire draft with plain text. */
  setText: (text: string) => void;
  /** clears the draft without removing attachments. */
  clear: () => void;
  /** pending and completed files in preview order. */
  attachments: readonly TPluginAttachment[];
  /** whether any files are still uploading. */
  isUploading: boolean;
  /** uploads a file and resolves to true if it was attached. */
  addAttachment: (file: File) => Promise<boolean>;
  /** removes a pending or completed attachment by its current ID. */
  removeAttachment: (id: string) => void;
  /** removes all attachments while keeping the draft text. */
  clearAttachments: () => void;
  /** focuses the editor at its current selection. */
  focus: () => void;
};

/** options for a new toast or an update to an existing one. */
export type TPluginToastOptions = {
  /** reuse a toast ID from this plugin to replace its message and options. */
  id?: string;
  /** supporting text displayed below the message. */
  description?: string;
  /** milliseconds before dismissal. loading toasts stay until updated or dismissed. */
  duration?: number;
  /** an optional button that runs a callback and closes the toast. */
  action?: {
    label: string;
    onClick: () => void;
  };
};

type TShowPluginToast = (
  message: string,
  options?: TPluginToastOptions
) => string | undefined;

/** in-app feedback scoped to this plugin. show methods return the ID or undefined when blocked. */
export type TPluginToast = {
  /** reports a successful operation. */
  success: TShowPluginToast;
  /** reports an error. */
  error: TShowPluginToast;
  /** draws attention to a potential problem. */
  warning: TShowPluginToast;
  /** shows an informational message. */
  info: TShowPluginToast;
  /** shows a persistent progress indicator. */
  loading: TShowPluginToast;
  /** closes one of this plugin's toasts. */
  dismiss: (id: string) => void;
};

/** a reaction seen on a message the client has loaded. one of userId and pluginId is set. */
export type TPluginClientReactionEvent = {
  messageId: number;
  channelId: number;
  emoji: string;
  userId: number | null;
  pluginId: string | null;
};

/** payloads delivered to a mounted component by useClientEvent. */
export type TPluginClientEvents = {
  'message:created': TJoinedMessage;
  'message:updated': TJoinedMessage;
  'message:deleted': {
    messageId: number;
    channelId: number;
    parentMessageId: number | null;
  };
  'message:typing': {
    channelId: number;
    userId: number;
    parentMessageId?: number;
  };
  'message:pinned': { messageId: number; channelId: number };
  'message:unpinned': { messageId: number; channelId: number };
  'reaction:added': TPluginClientReactionEvent;
  'reaction:removed': TPluginClientReactionEvent;
  'thread:updated': {
    parentMessageId: number;
    channelId: number;
    replyCount: number;
    replyUserIds: number[];
  };
  /** the current user started following the thread. */
  'thread:followed': { parentMessageId: number; channelId: number };
  /** the current user stopped following the thread. */
  'thread:unfollowed': { parentMessageId: number; channelId: number };
  'channel:created': TChannel;
  'channel:updated': TChannel;
  'channel:deleted': { channelId: number };
  /** what the current user may do in the channel changed. */
  'channel:permissions_updated': {
    channelId: number;
    permissions: TChannelPermissionsMap;
  };
  'category:created': TCategory;
  'category:updated': TCategory;
  'category:deleted': { categoryId: number };
  'role:created': TJoinedRole;
  'role:updated': TJoinedRole;
  'role:deleted': { roleId: number };
  'role:assigned': { userId: number; roleId: number };
  'role:removed': { userId: number; roleId: number };
  'emoji:created': TJoinedEmoji;
  'emoji:updated': TJoinedEmoji;
  'emoji:deleted': { emojiId: number };
  'user:created': TJoinedPublicUser;
  'user:updated': TJoinedPublicUser;
  'user:deleted': { userId: number; deletedUserId: number; isWipe: boolean };
  'user:joined': TJoinedPublicUser;
  'user:left': { userId: number };
  'user:joined_voice': {
    channelId: number;
    userId: number;
    state: TVoiceUserState;
  };
  'user:left_voice': { channelId: number; userId: number };
  'voice:state_updated': {
    channelId: number;
    userId: number;
    state: TVoiceUserState;
  };
  'voice:reaction': { channelId: number; userId: number; emoji: string };
  /** the connection dropped and Sharkord is retrying. once per outage */
  'connection:lost': Record<string, never>;
  /** back after a drop: pushes sent meanwhile were lost, so fetch again */
  'connection:restored': Record<string, never>;
  /** current navigation after a local selection or sidebar change. */
  'navigation:changed': Pick<
    TPluginStoreState,
    | 'selectedChannelId'
    | 'selectedDmChannelId'
    | 'activeThread'
    | 'activePluginPage'
    | 'threadSidebarOpen'
    | 'voiceChatSidebarOpen'
  >;
};

/** a selectable audio device exposed by the browser. labels can be empty before permission is granted. */
export type TPluginVoiceDevice = {
  readonly deviceId: string;
  readonly label: string;
};

/** local audio device preferences shared with Sharkord's device settings. */
export type TPluginVoiceDevices = {
  /** true until the initial device list and preferences are loaded. */
  loading: boolean;
  /** available microphone choices. */
  microphones: readonly TPluginVoiceDevice[];
  /** available audio output choices. */
  playbackDevices: readonly TPluginVoiceDevice[];
  /** saved input for the next microphone capture. */
  microphoneId: string | undefined;
  /** saved output for voice playback. */
  playbackId: string | undefined;
  /** saves an available microphone from a user gesture without restarting capture. */
  setMicrophone: (deviceId: string) => boolean;
  /** saves an available output from a user gesture. routing depends on browser support. */
  setPlayback: (deviceId: string) => boolean;
  /** refreshes Sharkord's device list without requesting media permissions. */
  refresh: () => Promise<void>;
};

/** local voice controls for the signed-in user. */
export type TPluginVoiceControls = {
  /** joins a visible voice channel from a user gesture without navigating. false if unavailable, refused or cancelled. */
  join: (channelId: number) => Promise<boolean>;
  /** disconnects this device from voice. */
  leave: () => Promise<void>;
  /** sets microphone mute. unmuting requires a user gesture and respects push to talk. */
  setMicMuted: (muted: boolean) => Promise<boolean>;
  /** deafens or restores audio and the previous microphone state. restoring requires a user gesture. */
  setSoundMuted: (muted: boolean) => Promise<boolean>;
  /** reads the local playback volume for a user's microphone or screen share. */
  getUserVolume: (userId: number, source?: 'mic' | 'screen') => number;
  /** saves local playback volume from 0 to 100. defaults to the user's microphone. */
  setUserVolume: (
    userId: number,
    volume: number,
    source?: 'mic' | 'screen'
  ) => void;
};

/** local playback for one sound at a time. */
export type TPluginAudio = {
  /** whether Sharkord allows playback with the current sound settings. */
  enabled: boolean;
  /** true while the sound is playing. */
  playing: boolean;
  /** replaces the current sound and resolves to false if playback cannot start. */
  play: (
    source: string | Blob,
    options?: { loop?: boolean }
  ) => Promise<boolean>;
  /** stops playback and releases the current sound. */
  stop: () => void;
};

export type TPluginHooks = {
  /** plays local sounds at a reactive volume from 0 to 100. */
  useAudio: (volume?: number) => TPluginAudio;
  /** controls the local voice session and user playback volumes. */
  useVoiceControls: () => TPluginVoiceControls;
  /** lists and selects local microphone and playback devices. */
  useVoiceDevices: () => TPluginVoiceDevices;
  /** listens for a live event until the component unmounts or the event name changes. */
  useClientEvent: <K extends keyof TPluginClientEvents>(
    event: K,
    handler: (data: TPluginClientEvents[K]) => void
  ) => void;
  /** shows and manages this plugin's in-app toasts. */
  useToast: () => TPluginToast;
  /** accesses only the draft belonging to this composer slot. */
  useComposer: (channelId: number, parentMessageId?: number) => TPluginComposer;
  /** controls this plugin's dialog. */
  useDialog: () => TPluginDialog;
  usePush: (handler: (data: unknown) => void) => void;
  useUserData: () => TPluginUserData;
  useSettings: () => Record<string, unknown>;
  useCanUse: (type: PluginCapabilityType, name: string) => boolean;
  useHotkey: (
    action: TPluginHotkeyAction,
    handler: (phase: TPluginHotkeyPhase) => void
  ) => void;
  useHotkeyBinding: (id: string) => TPluginHotkeyBinding;
  useNotify: () => (notification: TPluginNotification) => void;
  useNotificationClick: (handler: (data: unknown) => void) => void;
};

type TPluginPickerBaseProps<T> = {
  /**
   * Narrows the list. Gets the whole user, channel or role, so any field can
   * decide. A picked id the filter hides keeps showing until it is unpicked.
   */
  filter?: (item: T) => boolean;
  /** drops the None entry, so a single picker cannot be cleared. */
  required?: boolean;
  disabled?: boolean;
  /** shown when nothing is picked. Defaults to None, in the user's language. */
  placeholder?: string;
  /** set on the button, so a `<label htmlFor>` points at it. */
  id?: string;
  'aria-label'?: string;
  className?: string;
};

/** picks one id, or `null` for none. */
export type TPluginSinglePickerProps<T> = TPluginPickerBaseProps<T> & {
  multiple?: false;
  value: number | null;
  onChange: (id: number | null) => void;
};

/** picks any number of ids. */
export type TPluginMultiPickerProps<T> = TPluginPickerBaseProps<T> & {
  multiple: true;
  value: number[];
  onChange: (ids: number[]) => void;
};

export type TPluginPickerProps<T> =
  TPluginSinglePickerProps<T> | TPluginMultiPickerProps<T>;

export type TPluginUserPickerProps = TPluginPickerProps<TJoinedPublicUser>;

export type TPluginChannelPickerProps = TPluginPickerProps<TChannel>;

export type TPluginRolePickerProps = TPluginPickerProps<TJoinedRole>;

/**
 * Sharkord's own searchable pickers, rendered with the host's React. Only
 * valid inside a component the host renders.
 */
export type TPluginComponents = {
  /** every user except deleted accounts, banned users and yourself included. */
  UserPicker: ComponentType<TPluginUserPickerProps>;
  /** text and voice channels the signed-in user can see, without DMs. */
  ChannelPicker: ComponentType<TPluginChannelPickerProps>;
  /** every role on the server. */
  RolePicker: ComponentType<TPluginRolePickerProps>;
};

/**
 * The bridge between a plugin's client code and the app, on
 * `window.__SHARKORD_STORE__`.
 */
export type TPluginStore = {
  getState: () => TPluginStoreState;
  /**
   * Fires on **every** state change in the app, not only the parts you read, so
   * compare what you care about before doing work. Returns an unsubscribe.
   */
  subscribe: (listener: () => void) => () => void;
  actions: TPluginActions;
  /**
   * React hooks created by the host, so they share its React and know which
   * plugin is rendering. Only valid inside a component the host renders.
   */
  hooks: TPluginHooks;
  components: TPluginComponents;
};

export const getPluginIdFromBundleUrl = (url: string): string | undefined => {
  const match = url.match(/\/plugin-bundle\/([^/?#]+)\//);

  if (!match?.[1]) return undefined;

  try {
    return decodeURIComponent(match[1]);
  } catch {
    return undefined;
  }
};
