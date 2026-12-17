const onLoad = (ctx) => {
  ctx.logger.log('Plugin message actions loaded');

  // users can message the plugin, and it answers in the same conversation
  const stopDms = ctx.dms.onMessage(async (message) => {
    await ctx.messages.send(
      message.channelId,
      `<p>echo: ${message.textContent}</p>`
    );
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'send-dm',
    description: 'Send a direct message to a user',
    args: [
      {
        name: 'userId',
        type: 'number',
        required: true
      },
      {
        name: 'content',
        type: 'string',
        required: true
      }
    ],
    async executes(invokerCtx, args) {
      return ctx.dms.send(args.userId, args.content);
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'list-dms',
    description: 'List conversations from JSON options',
    args: [{ name: 'options', type: 'string', required: false }],
    async executes(invokerCtx, args) {
      return {
        conversations: await ctx.dms.list(
          args.options ? JSON.parse(args.options) : undefined
        )
      };
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'get-dm',
    description: 'Find the conversation with a user',
    args: [{ name: 'userId', type: 'number', required: true }],
    async executes(invokerCtx, args) {
      return { conversation: (await ctx.dms.get(args.userId)) ?? null };
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'stop-dms',
    description: 'Stop taking direct messages',
    async executes() {
      stopDms();
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'send-message',
    description: 'Send a message',
    args: [
      {
        name: 'channelId',
        type: 'number',
        required: true
      },
      {
        name: 'content',
        type: 'string',
        required: true
      },
      {
        name: 'parentMessageId',
        type: 'number',
        required: false
      },
      {
        name: 'replyToMessageId',
        type: 'number',
        required: false
      }
    ],
    async executes(invokerCtx, args) {
      return ctx.messages.send(args.channelId, args.content, {
        parentMessageId: args.parentMessageId,
        replyToMessageId: args.replyToMessageId
      });
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'edit-message',
    description: 'Edit a message',
    args: [
      {
        name: 'messageId',
        type: 'number',
        required: true
      },
      {
        name: 'content',
        type: 'string',
        required: true
      }
    ],
    async executes(invokerCtx, args) {
      await ctx.messages.edit(args.messageId, args.content);
      return { success: true };
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'delete-message',
    description: 'Delete a message',
    args: [
      {
        name: 'messageId',
        type: 'number',
        required: true
      }
    ],
    async executes(invokerCtx, args) {
      await ctx.messages.delete(args.messageId);
      return { success: true };
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'delete-messages',
    description: 'Delete messages from a JSON list of ids',
    args: [{ name: 'messageIds', type: 'string', required: true }],
    async executes(invokerCtx, args) {
      await ctx.messages.deleteMany(JSON.parse(args.messageIds));

      return { ok: true };
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'list-messages',
    description: 'List messages in a channel',
    args: [
      { name: 'channelId', type: 'number', required: true },
      { name: 'limit', type: 'number', required: false },
      { name: 'before', type: 'number', required: false },
      { name: 'userId', type: 'number', required: false },
      { name: 'after', type: 'number', required: false },
      { name: 'authorId', type: 'number', required: false },
      { name: 'pluginAuthorId', type: 'string', required: false },
      { name: 'pinned', type: 'boolean', required: false },
      { name: 'hasFiles', type: 'boolean', required: false }
    ],
    async executes(invokerCtx, args) {
      const messages = await ctx.messages.list({
        channelId: args.channelId,
        limit: args.limit,
        before: args.before,
        userId: args.userId,
        after: args.after,
        authorId: args.authorId,
        pluginAuthorId: args.pluginAuthorId,
        pinned: args.pinned,
        hasFiles: args.hasFiles
      });

      return {
        count: messages.length,
        ids: messages.map((message) => message.id),
        contents: messages.map((message) => message.content),
        createdAt: messages.map((message) => message.createdAt)
      };
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'search-page',
    args: [
      { name: 'query', type: 'string', required: true },
      { name: 'before', type: 'number' }
    ],
    async executes(invokerCtx, args) {
      return ctx.messages.searchPage(args.query, { limit: 1, before: args.before });
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'search-messages',
    description: 'Search messages',
    args: [
      { name: 'query', type: 'string', required: true },
      { name: 'channelId', type: 'number', required: false },
      { name: 'userId', type: 'number', required: false },
      { name: 'limit', type: 'number', required: false },
      { name: 'before', type: 'number', required: false }
    ],
    async executes(invokerCtx, args) {
      const messages = await ctx.messages.search(args.query, {
        channelId: args.channelId,
        userId: args.userId,
        limit: args.limit,
        before: args.before
      });

      return {
        ids: messages.map((message) => message.id),
        createdAt: messages.map((message) => message.createdAt)
      };
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'get-message',
    description: 'Read one message',
    args: [
      { name: 'messageId', type: 'number', required: true },
      { name: 'userId', type: 'number', required: false }
    ],
    async executes(invokerCtx, args) {
      const message = await ctx.messages.get(args.messageId, {
        userId: args.userId
      });

      return { found: !!message, content: message?.content ?? null };
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'push-channel',
    description: 'Push to everyone who can see a channel',
    args: [{ name: 'channelId', type: 'number', required: true }],
    async executes(invokerCtx, args) {
      await ctx.push.toChannel(args.channelId, { note: 'hi' });

      return { ok: true };
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'list-channels',
    description: 'List channels, optionally as a user',
    args: [{ name: 'userId', type: 'number', required: false }],
    async executes(invokerCtx, args) {
      const channels = await ctx.channels.list({ userId: args.userId });

      return { ids: channels.map((channel) => channel.id) };
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'get-channel',
    description: 'Read one channel, optionally as a user',
    args: [
      { name: 'channelId', type: 'number', required: true },
      { name: 'userId', type: 'number', required: false }
    ],
    async executes(invokerCtx, args) {
      const channel = await ctx.channels.get(args.channelId, {
        userId: args.userId
      });

      return { found: !!channel };
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'list-threads',
    description: 'List the threads of a channel, optionally as a user',
    args: [
      { name: 'channelId', type: 'number', required: true },
      { name: 'userId', type: 'number', required: false },
      { name: 'limit', type: 'number', required: false },
      { name: 'before', type: 'string', required: false }
    ],
    async executes(invokerCtx, args) {
      const threads = await ctx.threads.list({
        channelId: args.channelId,
        userId: args.userId,
        limit: args.limit,
        before: args.before ? JSON.parse(args.before) : undefined
      });

      return {
        ids: threads.map((thread) => thread.message.id),
        replyCounts: threads.map((thread) => thread.message.replyCount),
        threads
      };
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'get-thread',
    description: 'Read one thread, optionally as a user',
    args: [
      { name: 'parentMessageId', type: 'number', required: true },
      { name: 'userId', type: 'number', required: false }
    ],
    async executes(invokerCtx, args) {
      const thread = await ctx.threads.get(args.parentMessageId, {
        userId: args.userId
      });

      return { thread: thread ?? null };
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'follow-thread',
    description: 'Follow or unfollow a thread for a user',
    args: [
      { name: 'parentMessageId', type: 'number', required: true },
      { name: 'userId', type: 'number', required: true },
      { name: 'follow', type: 'boolean', required: true }
    ],
    async executes(invokerCtx, args) {
      if (args.follow) {
        await ctx.threads.follow(args.parentMessageId, args.userId);
      } else {
        await ctx.threads.unfollow(args.parentMessageId, args.userId);
      }

      return { ok: true };
    }
  });

  // both answer once their signal aborts, so a test can see unloading reach work
  // that is still running
  ctx.commands.register({
    requiresPermission: null,
    name: 'wait-for-unload',
    description: 'Answers when the plugin unloads',
    async executes() {
      return new Promise((resolve) => {
        ctx.signal.addEventListener('abort', () => {
          resolve(ctx.signal.reason.message);
        });
      });
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'wait-for-abort',
    description: 'Answers when its own run is aborted',
    async executes(invokerCtx) {
      return new Promise((resolve) => {
        invokerCtx.signal.addEventListener('abort', () => {
          resolve(invokerCtx.signal.aborted);
        });
      });
    }
  });
};

const onUnload = (ctx) => {
  ctx.logger.log('Plugin message actions unloaded');
};

export { onLoad, onUnload };
