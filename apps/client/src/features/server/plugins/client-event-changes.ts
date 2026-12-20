import type {
  TChannelPermissionsMap,
  TChannelUserPermissionsMap,
  TJoinedMessageReaction,
  TPluginClientReactionEvent
} from '@sharkord/shared';

type TReactionAuthor = Pick<
  TJoinedMessageReaction,
  'emoji' | 'userId' | 'pluginId'
>;

const reactionKey = ({ emoji, userId, pluginId }: TReactionAuthor) =>
  `${emoji}:${userId ?? ''}:${pluginId ?? ''}`;

const toReactionEvent = (
  messageId: number,
  channelId: number,
  { emoji, userId, pluginId }: TReactionAuthor
): TPluginClientReactionEvent => ({
  messageId,
  channelId,
  emoji,
  userId,
  pluginId
});

export const getReactionChanges = (
  message: { id: number; channelId: number },
  before: TReactionAuthor[],
  after: TReactionAuthor[]
) => {
  const beforeKeys = new Set(before.map(reactionKey));
  const afterKeys = new Set(after.map(reactionKey));

  const added = after
    .filter((reaction) => !beforeKeys.has(reactionKey(reaction)))
    .map((reaction) =>
      toReactionEvent(message.id, message.channelId, reaction)
    );

  const removed = before
    .filter((reaction) => !afterKeys.has(reactionKey(reaction)))
    .map((reaction) =>
      toReactionEvent(message.id, message.channelId, reaction)
    );

  return { added, removed };
};

export const getIdChanges = (before: number[], after: number[]) => {
  const beforeIds = new Set(before);
  const afterIds = new Set(after);

  return {
    added: after.filter((id) => !beforeIds.has(id)),
    removed: before.filter((id) => !afterIds.has(id))
  };
};

const samePermissions = (
  a: TChannelPermissionsMap,
  b: TChannelPermissionsMap
) => {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);

  return [...keys].every(
    (key) =>
      a[key as keyof TChannelPermissionsMap] ===
      b[key as keyof TChannelPermissionsMap]
  );
};

export const getChangedChannelPermissions = (
  before: TChannelUserPermissionsMap,
  after: TChannelUserPermissionsMap
) =>
  Object.values(after).filter(({ channelId, permissions }) => {
    const previous = before[channelId];

    return !previous || !samePermissions(previous.permissions, permissions);
  });
