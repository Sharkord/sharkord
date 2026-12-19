import {
  getPlainTextFromHtml,
  type TBeforeMessageDeletePayload
} from '@sharkord/shared';
import { z } from 'zod';
import { deleteMessage } from '../../db/mutations/messages';
import {
  assertCanModifyMessage,
  loadMessageForWrite
} from '../../helpers/load-message-for-write';
import { pluginManager } from '../../plugins';
import { runHook } from '../../plugins/run-hook';
import { protectedProcedure } from '../../utils/trpc';

const deleteMessageRoute = protectedProcedure
  .input(z.object({ messageId: z.number() }))
  .mutation(async ({ input, ctx }) => {
    const targetMessage = await loadMessageForWrite(ctx, input.messageId);

    await assertCanModifyMessage(ctx, targetMessage, 'delete this message');

    const content = targetMessage.content ?? '';

    await runHook<TBeforeMessageDeletePayload, never>({
      entries: pluginManager.getHooks('beforeMessageDelete'),
      payload: {
        messageId: targetMessage.id,
        channelId: targetMessage.channelId,
        parentMessageId: targetMessage.parentMessageId,
        authorId: targetMessage.userId,
        userId: ctx.user.id,
        content,
        textContent: getPlainTextFromHtml(content)
      }
    });

    await deleteMessage({
      id: input.messageId,
      channelId: targetMessage.channelId,
      parentMessageId: targetMessage.parentMessageId
    });
  });

export { deleteMessageRoute };
