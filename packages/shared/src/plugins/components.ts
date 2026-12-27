import type { ComponentType } from 'react';
import type { Permission } from '../statics/permissions';
import type { TPluginMessageTarget } from './client-sdk';

export const PLUGIN_PAGES_CAPABILITY = 'pages';

/**
 * Where in the client a plugin component can render. Each is a fixed place in
 * the host's own layout, and a slot can hold components from several plugins.
 */
export enum PluginSlot {
  /** actions for a chat message. */
  MESSAGE_CONTEXT_MENU = 'message_context_menu',
  /** actions for a member in the right sidebar. */
  USER_CONTEXT_MENU = 'user_context_menu',
  /** actions for a channel in the left sidebar. */
  CHANNEL_CONTEXT_MENU = 'channel_context_menu',
  /** actions for a category heading. */
  CATEGORY_CONTEXT_MENU = 'category_context_menu',
  /** actions for a participant under a voice channel. */
  VOICE_PARTICIPANT_CONTEXT_MENU = 'voice_participant_context_menu',
  /** actions for a message attachment. */
  ATTACHMENT_CONTEXT_MENU = 'attachment_context_menu',
  /** controls access to the named Background export while connected or reconnecting. */
  BACKGROUND = 'background',
  /** beside the author of the first message in a group. */
  MESSAGE_AUTHOR = 'message_author',
  /** controls access to the messageRenderers export for inline text and links. */
  MESSAGE_RENDERER = 'message_renderer',
  /** controls access to the linkPreviews export below chat messages. */
  LINK_PREVIEW = 'link_preview',
  /** above each message body. */
  MESSAGE_BEFORE_CONTENT = 'message_before_content',
  /** beside the category name in the channel list. */
  CATEGORY_HEADER = 'category_header',
  /** below the chat header, outside the scrolling message list. */
  CHANNEL_BANNER = 'channel_banner',
  /** inside a chat with no messages. */
  CHANNEL_EMPTY_STATE = 'channel_empty_state',
  /** below the bio in the profile dialog and user popover. */
  USER_PROFILE = 'user_profile',
  /** beside the signed-in user's microphone and sound controls. */
  USER_CONTROLS = 'user_controls',
  /** beside the voice channel title. */
  VOICE_CHANNEL_HEADER = 'voice_channel_header',
  /** over the voice stage, including when the channel is empty. */
  VOICE_OVERLAY = 'voice_overlay',
  /** above the composer, including in threads. */
  COMPOSER_ABOVE = 'composer_above',
  /** beside the member count in the right sidebar. */
  MEMBER_LIST_HEADER = 'member_list_header',
  /** in the server menu above the server list entry. */
  SERVER_DROPDOWN = 'server_dropdown',
  /** below the server name on the connect screen, before sign-in. */
  CONNECT_SCREEN = 'connect_screen',
  /** on the home screen when no channel is selected. */
  HOME_SCREEN = 'home_screen',
  /** beside the composer controls in channels, DMs and threads. */
  CHAT_ACTIONS = 'chat_actions',
  /** in the toolbar shown when hovering over a message. */
  MESSAGE_ACTIONS = 'message_actions',
  /** below the message body and above attachments and reactions. */
  MESSAGE_FOOTER = 'message_footer',
  /** beside each member in the right sidebar. */
  MEMBER_LIST_ITEM = 'member_list_item',
  /** in the action row of the user popover and profile dialog. */
  USER_POPOVER = 'user_popover',
  /** beside each text or voice channel name in the left sidebar. */
  CHANNEL_LIST_ITEM = 'channel_list_item',
  /** in the chat header before the pinned messages button. */
  CHANNEL_HEADER = 'channel_header',
  /** before the built-in actions on the right side of the main toolbar. */
  TOPBAR_RIGHT = 'topbar_right',
  /** in the plugin's own section of user settings. */
  USER_SETTINGS = 'user_settings',
  /** beside the camera and screen sharing controls while connected to voice. */
  VOICE_CONTROLS = 'voice_controls',
  /** in the top left corner of each participant card on the voice stage. */
  VOICE_USER_CARD = 'voice_user_card',
  /** after each participant's name under a voice channel in the sidebar. */
  VOICE_USER_ROW = 'voice_user_row'
}

/**
 * What the host passes each slot's components. A slot that renders inside
 * something says what that something is, which is the only way a component can
 * know: the store's selected channel is a guess that is wrong in a thread, and
 * nothing in the store says which message a row belongs to.
 *
 * Ids only. Anything else about them is a lookup the plugin can do itself, on
 * the server where it has the whole row.
 */
export type TPluginSlotProps = {
  [PluginSlot.MESSAGE_CONTEXT_MENU]: { messageId: number; channelId: number };
  [PluginSlot.USER_CONTEXT_MENU]: { userId: number };
  [PluginSlot.CHANNEL_CONTEXT_MENU]: { channelId: number };
  [PluginSlot.CATEGORY_CONTEXT_MENU]: { categoryId: number };
  [PluginSlot.VOICE_PARTICIPANT_CONTEXT_MENU]: {
    channelId: number;
    userId: number;
  };
  [PluginSlot.ATTACHMENT_CONTEXT_MENU]: {
    fileId: number;
    messageId: number;
    channelId: number;
  };
  [PluginSlot.BACKGROUND]: EmptyProps;
  [PluginSlot.MESSAGE_RENDERER]: EmptyProps;
  [PluginSlot.LINK_PREVIEW]: EmptyProps;
  [PluginSlot.MESSAGE_AUTHOR]: {
    messageId: number;
    channelId: number;
    userId: number | null;
    pluginId: string | null;
  };
  [PluginSlot.MESSAGE_BEFORE_CONTENT]: { messageId: number; channelId: number };
  [PluginSlot.CATEGORY_HEADER]: { categoryId: number };
  [PluginSlot.CHANNEL_BANNER]: { channelId: number };
  [PluginSlot.CHANNEL_EMPTY_STATE]: { channelId: number };
  [PluginSlot.USER_PROFILE]: { userId: number };
  [PluginSlot.USER_CONTROLS]: { userId: number };
  [PluginSlot.VOICE_CHANNEL_HEADER]: { channelId: number };
  [PluginSlot.VOICE_OVERLAY]: { channelId: number };
  [PluginSlot.COMPOSER_ABOVE]: { channelId: number; parentMessageId?: number };
  [PluginSlot.MEMBER_LIST_HEADER]: EmptyProps;
  [PluginSlot.SERVER_DROPDOWN]: EmptyProps;
  [PluginSlot.CONNECT_SCREEN]: EmptyProps;
  [PluginSlot.HOME_SCREEN]: EmptyProps;
  /** pass the thread root ID to sendMessage to reply in this composer. */
  [PluginSlot.CHAT_ACTIONS]: TPluginSlotProps[PluginSlot.COMPOSER_ABOVE];
  /** message target for replyToMessage, including the thread root and current pin state. */
  [PluginSlot.MESSAGE_ACTIONS]: TPluginMessageTarget & { pinned?: boolean };
  /** the message rendered above it */
  [PluginSlot.MESSAGE_FOOTER]: { messageId: number; channelId: number };
  /** the member of the row. renders once per member, so keep it cheap */
  [PluginSlot.MEMBER_LIST_ITEM]: { userId: number };
  /** the user whose card is open */
  [PluginSlot.USER_POPOVER]: { userId: number };
  /** beside each text or voice channel name in the left sidebar */
  [PluginSlot.CHANNEL_LIST_ITEM]: { channelId: number };
  /** the channel being read */
  [PluginSlot.CHANNEL_HEADER]: { channelId: number };
  [PluginSlot.TOPBAR_RIGHT]: EmptyProps;
  [PluginSlot.USER_SETTINGS]: EmptyProps;
  /**
   * the voice channel the user is connected to. beside the camera and screen
   * buttons, and only rendered while connected
   */
  [PluginSlot.VOICE_CONTROLS]: { channelId: number };
  /**
   * the user whose card it is, in the voice channel being viewed. renders in
   * the top left corner of every card, so keep it small
   */
  [PluginSlot.VOICE_USER_CARD]: { channelId: number; userId: number };
  /**
   * the user of the row under a voice channel in the sidebar. renders once per
   * user in every voice channel, so keep it cheap
   */
  [PluginSlot.VOICE_USER_ROW]: { channelId: number; userId: number };
};

type EmptyProps = Record<string, never>;

/** A component the host renders, with whatever its slot passes. */
export type TPluginReactComponent<TProps = EmptyProps> = ComponentType<TProps>;

const menuSlots = [
  PluginSlot.MESSAGE_CONTEXT_MENU,
  PluginSlot.USER_CONTEXT_MENU,
  PluginSlot.CHANNEL_CONTEXT_MENU,
  PluginSlot.CATEGORY_CONTEXT_MENU,
  PluginSlot.VOICE_PARTICIPANT_CONTEXT_MENU,
  PluginSlot.ATTACHMENT_CONTEXT_MENU
] as const;

/** slots available to the contextMenus export. */
export type TPluginMenuSlot = (typeof menuSlots)[number];

/** one native menu action, scoped to the target that was clicked. */
export type TPluginMenuItem<S extends TPluginMenuSlot> = {
  /** unique within this plugin and menu. */
  id: string;
  /** text or a function that computes it for the target when the menu opens. */
  label: string | ((target: TPluginSlotProps[S]) => string);
  /** optional component that receives the clicked target as props. */
  icon?: TPluginReactComponent<TPluginSlotProps[S]>;
  /** omit the action when this returns false. */
  visible?: (target: TPluginSlotProps[S]) => boolean;
  /** keep the action visible but unavailable. */
  disabled?: boolean | ((target: TPluginSlotProps[S]) => boolean);
  /** called when the user activates the action. */
  onSelect: (target: TPluginSlotProps[S]) => void | Promise<void>;
};

/** export as contextMenus from the client entry point. */
export type TPluginContextMenus = {
  [S in TPluginMenuSlot]?: TPluginMenuItem<S>[];
};

export const isPluginMenuSlot = (slot: PluginSlot): slot is TPluginMenuSlot =>
  menuSlots.some((menu) => menu === slot);

/** the original matched text and the message containing it. */
export type TPluginTextRendererProps = {
  text: string;
  messageId: number;
  channelId: number;
  userId: number | null;
};

/** the original link label, destination and message context. */
export type TPluginLinkRendererProps = TPluginTextRendererProps & {
  url: URL;
};

/** replaces matching plain text or HTTP links with inline React content. */
export type TPluginMessageRenderer =
  | {
      id: string;
      type: 'text';
      /** global expression applied separately to each plain text node. */
      pattern: RegExp;
      component: TPluginReactComponent<TPluginTextRendererProps>;
    }
  | {
      id: string;
      type: 'link';
      /** synchronous check for a supported destination. */
      matches: (url: URL) => boolean;
      component: TPluginReactComponent<TPluginLinkRendererProps>;
    };

/** export as messageRenderers with unique IDs in priority order. */
export type TPluginMessageRenderers = TPluginMessageRenderer[];

/** the destination, message context and available Open Graph details for a preview card. */
export type TPluginLinkPreviewProps = Omit<TPluginLinkRendererProps, 'text'> & {
  preview?: {
    title?: string;
    siteName?: string;
    description?: string;
    imageUrl?: string;
    faviconUrl?: string;
  };
};

/** a provider for links matched synchronously before mounting the card. */
export type TPluginLinkPreview = {
  id: string;
  matches: (url: URL) => boolean;
  component: TPluginReactComponent<TPluginLinkPreviewProps>;
};

/** export as linkPreviews with unique IDs in priority order. */
export type TPluginLinkPreviews = TPluginLinkPreview[];

export type TPluginSlots = TPluginContextMenus & {
  [PluginSlot.LINK_PREVIEW]?: TPluginLinkPreviews;
  [PluginSlot.MESSAGE_RENDERER]?: TPluginMessageRenderers;
} & {
  [
    S in Exclude<
      PluginSlot,
      TPluginMenuSlot | PluginSlot.MESSAGE_RENDERER | PluginSlot.LINK_PREVIEW
    >
  ]?: TPluginReactComponent<TPluginSlotProps[S]>[];
};

/** runs hooks while connected or reconnecting. Export it as Background and return null. */
export type TPluginBackground = () => null;

export type TPluginSlotRequirements = Partial<
  Record<PluginSlot | typeof PLUGIN_PAGES_CAPABILITY, Permission>
>;

/**
 * What a plugin's `client/index.js` exports as `components`.
 *
 * ```tsx
 * export const components: TPluginComponentsMapBySlotId = {
 *   [PluginSlot.CHAT_ACTIONS]: [({ channelId }) => <MyButton channelId={channelId} />],
 *   [PluginSlot.USER_SETTINGS]: [MyPreferences]
 * };
 * ```
 *
 * Each slot types its components from `TPluginSlotProps`, so a component that
 * takes no props still fits anywhere. Import React from the host through
 * `window.__SHARKORD_REACT__` rather than bundling your own, or hooks will
 * throw against a second copy.
 *
 * Whatever else the component imports is downloaded by everyone who opens the
 * server. `@sharkord/ui` is a normal dependency and copies what you use into
 * your bundle; the sdk's own enums and types cost only what you use.
 */
export type TPluginComponentsMapBySlotId = Omit<
  TPluginSlots,
  | PluginSlot.BACKGROUND
  | PluginSlot.MESSAGE_RENDERER
  | PluginSlot.LINK_PREVIEW
  | TPluginMenuSlot
>;

export type TPluginComponentsMap = {
  [pluginId: string]: TPluginSlots;
};

/**
 * One component a plugin attaches to its own message with `messages.send`.
 * `name` is a key of the plugin's `messageComponents` export.
 */
export type TPluginMessageComponent = {
  name: string;
  props?: Record<string, unknown>;
};

/** What a message component receives: its message, and the props it was sent with. */
export type TPluginMessageComponentProps = {
  messageId: number;
  channelId: number;
  props: Record<string, unknown>;
};

/**
 * What a plugin's `client/index.js` exports as `messageComponents`, keyed by
 * the `name` its messages use. Only messages the plugin sent itself render
 * them, so no other plugin's message ever reaches these.
 *
 * ```tsx
 * export const messageComponents: TPluginMessageComponentsMap = {
 *   poll: ({ messageId, props }) => <Poll messageId={messageId} {...props} />
 * };
 * ```
 */
export type TPluginMessageComponentsMap = {
  [name: string]: TPluginReactComponent<TPluginMessageComponentProps>;
};

export type TPluginMessageComponentsByPlugin = {
  [pluginId: string]: TPluginMessageComponentsMap;
};

/**
 * What a plugin stream renders in its card, set with `voice.createStream`.
 * `name` is a key of the plugin's `streamComponents` export.
 */
export type TPluginStreamComponent = {
  name: string;
  props?: Record<string, unknown>;
};

/** What a stream component receives: its stream, and the latest props the server set. */
export type TPluginStreamComponentProps = {
  channelId: number;
  streamId: number;
  props: Record<string, unknown>;
};

/**
 * What a plugin's `client/index.js` exports as `streamComponents`, keyed by
 * the `name` its streams use. The component fills the stream's card on the
 * voice stage, so it is pinned, resized and made fullscreen like any other.
 *
 * ```tsx
 * export const streamComponents: TPluginStreamComponentsMap = {
 *   whiteboard: ({ channelId, props }) => <Whiteboard channelId={channelId} {...props} />
 * };
 * ```
 */
export type TPluginStreamComponentsMap = {
  [name: string]: TPluginReactComponent<TPluginStreamComponentProps>;
};

export type TPluginStreamComponentsByPlugin = {
  [pluginId: string]: TPluginStreamComponentsMap;
};

/** One tab in the plugin's own view, beside Settings, Commands and Logs. */
export type TPluginTab = {
  /** unique within the plugin, and not one of the reserved built-in ids */
  id: string;
  /** shown on the tab itself, so write it in the language you ship */
  label: string;
  component: TPluginReactComponent;
};

/**
 * What a plugin annotates its `tabs` export with. Admin facing: these render in
 * server settings, where only someone who can manage plugins will see them.
 *
 * ```tsx
 * export const tabs: TPluginTabs = [
 *   { id: 'stats', label: 'Stats', component: Stats }
 * ];
 * ```
 */
export type TPluginTabs = TPluginTab[];

export type TPluginTabsMap = {
  [pluginId: string]: TPluginTab[];
};

/**
 * Values a page was opened with through `openPluginPage`. Strings only, so
 * parse numbers yourself. Empty when the page was opened from the sidebar.
 */
export type TPluginPageParams = Record<string, string>;

export type TPluginPageProps = {
  params: TPluginPageParams;
};

/**
 * One full screen page, opened from its own button in the left sidebar. A
 * plugin can have several, each with its own label.
 */
export type TPluginPage = {
  /** unique within the plugin */
  id: string;
  /** shown on the sidebar button, so write it in the language you ship */
  label: string;
  component: TPluginReactComponent<TPluginPageProps>;
  /**
   * The sidebar button's icon, the plugin logo without one. An http(s) or
   * `data:image/...` url, or a component drawing an svg, which can follow the
   * theme with `currentColor`. It renders at 16 by 16.
   */
  icon?: string | TPluginReactComponent;
};

/**
 * What a plugin annotates its `pages` export with. Pages render for users
 * holding `USE_PLUGINS`, and all of a plugin's pages share the requirement of
 * the `pages` key from `ctx.ui.enable()`.
 *
 * ```tsx
 * export const pages: TPluginPages = [
 *   { id: 'supporters', label: 'Supporters', component: Supporters }
 * ];
 * ```
 */
export type TPluginPages = TPluginPage[];

export type TPluginPagesMap = {
  [pluginId: string]: TPluginPage[];
};

/** built-in tab ids: a custom tab claiming one of these is dropped */
export const RESERVED_PLUGIN_TAB_IDS = ['settings', 'commands', 'logs'];

const isRenderableComponent = (value: unknown) =>
  typeof value === 'function' ||
  (typeof value === 'object' && value !== null && '$$typeof' in value);

const parseRenderers = <T extends TPluginMessageRenderer | TPluginLinkPreview>(
  value: unknown,
  valid: (entry: Record<string, unknown>) => boolean
): T[] => {
  if (!Array.isArray(value)) return [];

  const seen = new Set<string>();

  return value.filter((entry): entry is T => {
    if (!entry || typeof entry !== 'object') return false;

    const { id, component } = entry;

    if (
      typeof id !== 'string' ||
      !id.trim() ||
      seen.has(id) ||
      !isRenderableComponent(component)
    ) {
      return false;
    }

    if (!valid(entry)) return false;

    seen.add(id);

    return true;
  });
};

export const parsePluginMessageRenderers = (
  value: unknown
): TPluginMessageRenderers =>
  parseRenderers(value, ({ type, pattern, matches }) => {
    if (type === 'text') {
      return pattern instanceof RegExp && pattern.global;
    }

    return type === 'link' && typeof matches === 'function';
  });

export const parsePluginLinkPreviews = (value: unknown): TPluginLinkPreviews =>
  parseRenderers(value, ({ matches }) => typeof matches === 'function');

export const parsePluginMenuItems = <S extends TPluginMenuSlot>(
  value: unknown
): TPluginMenuItem<S>[] => {
  if (!Array.isArray(value)) return [];

  const seen = new Set<string>();

  return value.filter((entry): entry is TPluginMenuItem<S> => {
    if (!entry || typeof entry !== 'object') return false;

    const { id, label, icon, visible, disabled, onSelect } = entry;

    if (
      typeof id !== 'string' ||
      !id.trim() ||
      seen.has(id) ||
      (typeof label !== 'function' &&
        (typeof label !== 'string' || !label.trim())) ||
      typeof onSelect !== 'function' ||
      (icon !== undefined && !isRenderableComponent(icon)) ||
      (visible !== undefined && typeof visible !== 'function') ||
      (disabled !== undefined &&
        typeof disabled !== 'boolean' &&
        typeof disabled !== 'function')
    ) {
      return false;
    }

    seen.add(id);

    return true;
  });
};

export const parsePluginBackground = (value: unknown) =>
  isRenderableComponent(value) ? (value as TPluginReactComponent) : undefined;

export const parsePluginSlots = (
  mod: Record<string, unknown>
): TPluginSlots => {
  const components = (mod.components ?? {}) as Record<string, unknown[]>;
  const contextMenus = (mod.contextMenus ?? {}) as Record<string, unknown>;

  const background = parsePluginBackground(mod.Background);

  const fromExports: Partial<Record<PluginSlot, unknown[]>> = {
    [PluginSlot.LINK_PREVIEW]: parsePluginLinkPreviews(mod.linkPreviews),
    [PluginSlot.MESSAGE_RENDERER]: parsePluginMessageRenderers(
      mod.messageRenderers
    ),
    [PluginSlot.BACKGROUND]: background ? [background] : []
  };

  const slots: Partial<Record<PluginSlot, unknown[]>> = {};

  for (const slot of Object.values(PluginSlot)) {
    let entries = fromExports[slot];

    if (!entries) {
      entries = isPluginMenuSlot(slot)
        ? parsePluginMenuItems(contextMenus[slot])
        : components[slot];
    }

    if (Array.isArray(entries) && entries.length) {
      slots[slot] = entries;
    }
  }

  return slots as TPluginSlots;
};

const isValidLabeledComponent = (entry: unknown): entry is TPluginTab => {
  if (!entry || typeof entry !== 'object') return false;

  const { id, label, component } = entry as Partial<TPluginTab>;

  return (
    typeof id === 'string' &&
    id.length > 0 &&
    typeof label === 'string' &&
    label.length > 0 &&
    isRenderableComponent(component)
  );
};

const parseLabeledComponents = <T extends TPluginTab | TPluginPage>(
  value: unknown,
  reservedIds: string[]
): T[] => {
  if (!Array.isArray(value)) return [];

  const seen = new Set<string>(reservedIds);

  return value.filter((entry): entry is T => {
    if (!isValidLabeledComponent(entry) || seen.has(entry.id)) return false;

    seen.add(entry.id);

    return true;
  });
};

export const parsePluginTabs = (value: unknown): TPluginTab[] =>
  parseLabeledComponents<TPluginTab>(value, RESERVED_PLUGIN_TAB_IDS);

const parsePageIcon = (icon: unknown): TPluginPage['icon'] => {
  if (typeof icon === 'string' && icon.length > 0) return icon;
  if (isRenderableComponent(icon)) return icon as TPluginReactComponent;

  return undefined;
};

export const parsePluginPages = (value: unknown): TPluginPage[] =>
  parseLabeledComponents<TPluginPage>(value, []).map((page) => ({
    ...page,
    icon: parsePageIcon(page.icon)
  }));

export const parseNamedComponentsExport = <
  T extends TPluginMessageComponentsMap | TPluginStreamComponentsMap
>(
  value: unknown
): T => {
  if (!value || typeof value !== 'object') return {} as T;

  return Object.fromEntries(
    Object.entries(value).filter(([, component]) =>
      isRenderableComponent(component)
    )
  ) as T;
};
