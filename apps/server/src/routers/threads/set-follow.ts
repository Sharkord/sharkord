import { z } from 'zod';
import { loadThreadParent, setThreadFollow } from '../../helpers/threads';
import { protectedProcedure } from '../../utils/trpc';

const setThreadFollowRoute = protectedProcedure
  .input(
    z.object({
      parentMessageId: z.number(),
      follow: z.boolean()
    })
  )
  .mutation(async ({ ctx, input }) => {
    const { parentMessageId, follow } = input;

    const parentMessage = await loadThreadParent(ctx, parentMessageId);

    await setThreadFollow(ctx.userId, parentMessage, follow);
  });

export { setThreadFollowRoute };
