/**
 * What every hook may answer.
 *
 * - return nothing to allow it unchanged
 * - return `{ update }` to change what gets written
 * - return `{ reject: 'reason' }` to refuse, with a reason the user sees
 *
 * Throwing is not a refusal. It means the plugin is broken: the error is
 * logged, the user gets a generic message, and the operation fails closed.
 * Mutating the payload does nothing, since each handler gets its own copy.
 *
 * Every hook also gets a `signal`, aborted when it runs past its timeout or the
 * plugin unloads. Pass it to `fetch` so a slow check stops with the request.
 */
export type TPluginHookResult<TUpdate> =
  void | { update: TUpdate } | { reject: string };

/** a hook that can allow or refuse but has nothing to change */
export type TPluginGateResult = TPluginHookResult<never>;

/** What a file being saved is for, so a hook can treat them differently. */
export enum FileSaveType {
  MESSAGE = 'message',
  AVATAR = 'avatar',
  BANNER = 'banner',
  EMOJI = 'emoji',
  SERVER_LOGO = 'server_logo'
}

export type TBeforeFileSavePayload = {
  /**
   * Loads the whole file into memory, so only call it when the bytes are what
   * you need: a hook that decides on the name, the extension or the size never
   * pays for it. Reading twice costs nothing, and once an earlier hook has
   * replaced the file this returns the replacement.
   *
   * Only callable while your hook runs. The file it reads is the temporary one,
   * which is gone by the time the save has finished.
   */
  readBytes: () => Promise<Uint8Array>;
  /** what the uploader called it, before the host makes it unique on disk */
  originalName: string;
  /** lowercased, with the dot */
  extension: string;
  size: number;
  userId?: number;
  type: FileSaveType;
};

export type TBeforeFileSaveUpdate = {
  bytes?: Uint8Array;
  originalName?: string;
};

/**
 * Runs before any file is stored: message attachments, avatars, banners,
 * emojis and the server logo, told apart by `type`.
 *
 * Can read the bytes through `readBytes()` and replace them through the update,
 * so it is where scanning, stripping metadata and re-encoding belong. Runs
 * before the size and quota checks, so a replacement is measured, not the
 * original. Attachments in direct messages never reach it.
 */
export type TBeforeFileSaveHook = (
  payload: TBeforeFileSavePayload,
  signal: AbortSignal
) => Promise<TPluginHookResult<TBeforeFileSaveUpdate>>;

/** Whether a message is being sent for the first time or edited. */
export enum MessageSaveType {
  CREATE = 'create',
  EDIT = 'edit'
}

export type TBeforeMessageSavePayload = {
  /** sanitized HTML, which is also what an update must return */
  content: string;
  /** the plain text of that HTML, for matching against */
  textContent: string;
  channelId: number;
  userId: number;
  type: MessageSaveType;
  /** present on an edit, absent on a send */
  messageId?: number;
  /** the thread this message is posted in, or null outside a thread */
  parentMessageId: number | null;
  /** the message this one replies to, or null when it is not a reply */
  replyToMessageId: number | null;
};

export type TBeforeMessageSaveUpdate = {
  content?: string;
};

/**
 * Runs before a message is stored, on both sends and edits. Where moderation,
 * filtering, translation and link scrubbing belong.
 *
 * `content` is sanitized HTML and `textContent` the plain text of it, so match
 * on the text and return HTML. A replacement is sanitized again, and one that
 * leaves nothing behind is refused.
 *
 * Never runs in direct messages, a plugin's own conversations included.
 */
export type TBeforeMessageSaveHook = (
  payload: TBeforeMessageSavePayload,
  signal: AbortSignal
) => Promise<TPluginHookResult<TBeforeMessageSaveUpdate>>;

/** `userId` is absent when a plugin is creating the channel. */
export type TBeforeChannelCreatePayload = {
  name: string;
  type: string;
  categoryId: number;
  userId?: number; // not present when it's a plugin creating the channel
};

export type TBeforeChannelCreateUpdate = {
  name?: string;
};

/**
 * Runs before a channel is created, whether a person or a plugin is creating
 * it. Can rename it, which is where naming conventions belong. A replacement
 * that is blank is refused.
 */
export type TBeforeChannelCreateHook = (
  payload: TBeforeChannelCreatePayload,
  signal: AbortSignal
) => Promise<TPluginHookResult<TBeforeChannelCreateUpdate>>;

export type TBeforeVoiceJoinPayload = {
  channelId: number;
  userId: number;
  /** true when a moderator moved them rather than the user choosing to join */
  movedByModerator: boolean;
};

/**
 * Runs before someone joins a voice channel. A gate only: allow or refuse, with
 * nothing to change. Check `movedByModerator` before refusing, or a moderator
 * moving someone will be blocked by rules meant for the user. Calls in direct
 * messages never reach it.
 */
export type TBeforeVoiceJoinHook = (
  payload: TBeforeVoiceJoinPayload,
  signal: AbortSignal
) => Promise<TPluginGateResult>;

export type TBeforeLoginPayload = {
  identity: string;
  /** absent when it cannot be determined, so treat it as unknown, not trusted */
  ip: string | undefined;
  /** false when this login would create the account */
  isExistingUser: boolean;
};

/**
 * Runs before a login is accepted, after the password is checked. A gate only.
 * Where allowlists, IP blocks and registration rules belong.
 *
 * It runs on an unauthenticated request, so a slow handler slows down everyone
 * signing in.
 */
export type TBeforeLoginHook = (
  payload: TBeforeLoginPayload,
  signal: AbortSignal
) => Promise<TPluginGateResult>;

export type TBeforeReactionPayload = {
  messageId: number;
  channelId: number;
  userId: number;
  emoji: string;
};

/**
 * Runs before a user adds a reaction. A gate only. `emoji` is a unicode emoji
 * or a custom emoji name, as the user sent it. Removing a reaction is never
 * gated, and neither are the plugin's own reactions.
 *
 * Never runs in direct messages, a plugin's own conversations included.
 */
export type TBeforeReactionHook = (
  payload: TBeforeReactionPayload,
  signal: AbortSignal
) => Promise<TPluginGateResult>;

export type TBeforeProfileUpdatePayload = {
  userId: number;
  name: string;
  bio: string | undefined;
};

export type TBeforeProfileUpdateUpdate = {
  name?: string;
  bio?: string;
};

/**
 * Runs before a user saves their name or bio. Where nickname rules belong. A
 * replacement is validated like the user's own input, so a name that is blank
 * or too long is refused. Avatars and banners go through `onBeforeFileSave`.
 */
export type TBeforeProfileUpdateHook = (
  payload: TBeforeProfileUpdatePayload,
  signal: AbortSignal
) => Promise<TPluginHookResult<TBeforeProfileUpdateUpdate>>;

/** `userId` is absent when a plugin is deleting the channel. */
export type TBeforeChannelDeletePayload = {
  channelId: number;
  name: string;
  type: string;
  userId?: number;
};

/**
 * Runs before a channel is deleted, whether a person or a plugin is deleting
 * it. A gate only, for protecting channels that must not go away. Direct
 * message channels never reach it.
 */
export type TBeforeChannelDeleteHook = (
  payload: TBeforeChannelDeletePayload,
  signal: AbortSignal
) => Promise<TPluginGateResult>;

export type TBeforeMessageDeletePayload = {
  messageId: number;
  channelId: number;
  /** the thread the message is in, or null outside a thread */
  parentMessageId: number | null;
  /** who wrote the message, null for a plugin's own message */
  authorId: number | null;
  /** who is deleting it */
  userId: number;
  /** sanitized HTML */
  content: string;
  /** the plain text of that HTML, for matching against */
  textContent: string;
};

/**
 * Runs before a user deletes a message, their own or, as a moderator, someone
 * else's. A gate only, for protecting messages and for copying them before
 * they are gone. Deletions by plugins are not gated.
 *
 * Never runs in direct messages, a plugin's own conversations included.
 */
export type TBeforeMessageDeleteHook = (
  payload: TBeforeMessageDeletePayload,
  signal: AbortSignal
) => Promise<TPluginGateResult>;
