import { Permission } from '@sharkord/shared';
import { z } from 'zod';
import { loadMessageForWrite } from '../../helpers/load-message-for-write';
import { setMessagePinned } from '../../helpers/message-pin';
import { protectedProcedure } from '../../utils/trpc';

const toggleMessagePinRoute = protectedProcedure
  .input(z.object({ messageId: z.number(), pinned: z.boolean().optional() }))
  .mutation(async ({ ctx, input }) => {
    await ctx.needsPermission(Permission.PIN_MESSAGES);

    const message = await loadMessageForWrite(ctx, input.messageId);

    const pinned = input.pinned ?? !message.pinned;

    if (!message.parentMessageId && pinned === !!message.pinned) return;

    await setMessagePinned(message, pinned, ctx.user.id);
  });

export { toggleMessagePinRoute };
