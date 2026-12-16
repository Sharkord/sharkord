const onLoad = (ctx) => {
  ctx.permissions.register([
    { key: 'ping', name: 'Ping', defaultAccess: 'everyone' }
  ]);

  // chat_actions is left undeclared so it is public, which is what the
  // permissions test then restricts through the admin UI
  ctx.ui.enable();

  ctx.settings.register([
    {
      key: 'greeting',
      name: 'Greeting',
      type: 'string',
      defaultValue: 'hello',
      public: true
    }
  ]);

  // declares a permission the moderator role does not hold, so the client can be
  // checked against a capability it may not use
  ctx.actions.register({
    requiresPermission: null,
    name: 'e2e-restricted',
    requiresNativePermission: 'MANAGE_MESSAGES',
    async executes() {
      return { ok: true };
    }
  });

  ctx.actions.register({
    requiresPermission: 'ping',
    name: 'e2e-open',
    async executes({ userId }) {
      ctx.push.toUser(userId, { value: 'received' });

      return { ok: true };
    }
  });

  // users can message the plugin, which answers a ping with a pong. the answer
  // must not contain the question, or the test would find both
  ctx.dms.onMessage(async ({ channelId, textContent }) => {
    await ctx.messages.send(
      channelId,
      `<p>${textContent.replace('ping', 'pong')}</p>`
    );
  });

  ctx.commands.register({
    requiresPermission: 'ping',
    name: 'e2e-ping',
    description: 'Answers so a command can be asserted end to end',
    async executes() {
      return { message: 'pong' };
    }
  });
};

export { onLoad };
