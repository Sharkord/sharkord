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

  // what message events reported for the last sign in, so a test can prove the
  // token never reached a plugin
  let signInText = '';

  ctx.events.on('message:created', ({ textContent }) => {
    if (textContent.startsWith('/e2e-login')) {
      signInText = textContent;
    }
  });

  ctx.commands.register({
    requiresPermission: 'ping',
    name: 'e2e-login',
    description: 'Takes a token that must stay hidden',
    args: [
      { name: 'account', type: 'string', required: true },
      { name: 'token', type: 'string', required: true, sensitive: true }
    ],
    async executes() {
      return { message: 'signed in' };
    }
  });

  ctx.actions.register({
    requiresPermission: 'ping',
    name: 'e2e-sign-in-text',
    async executes() {
      return signInText;
    }
  });

  // never finishes on its own: only the plugin stopping can end it
  ctx.commands.register({
    requiresPermission: 'ping',
    name: 'e2e-wait',
    description: 'Runs until the plugin stops',
    async executes({ signal }) {
      await new Promise((_, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), {
          once: true
        });
      });
    }
  });

  ctx.actions.register({
    requiresPermission: 'ping',
    name: 'e2e-notify',
    async executes(_ctx, { userId, tag }) {
      await ctx.notifications.send(userId, {
        title: 'Build finished',
        body: `Sent to ${userId} ${tag}`,
        data: { build: 7 }
      });

      return { ok: true };
    }
  });

  ctx.actions.register({
    requiresPermission: 'ping',
    name: 'e2e-category-cycle',
    async executes(_ctx, { name }) {
      const category = await ctx.categories.create(name);

      await ctx.categories.update(category.id, `${name} renamed`);
      await ctx.categories.delete(category.id);

      return { ok: true };
    }
  });

  ctx.actions.register({
    requiresPermission: 'ping',
    name: 'e2e-history',
    async executes(_ctx, options) {
      const messages = await ctx.messages.list(options);

      return messages.map(({ id }) => id);
    }
  });

  // walks every page one thread at a time, so a broken cursor shows up as a
  // repeated or missing id
  ctx.actions.register({
    requiresPermission: 'ping',
    name: 'e2e-threads',
    async executes(_ctx, { channelId }) {
      const ids = [];
      let before;

      for (;;) {
        const page = await ctx.threads.list({ channelId, limit: 1, before });

        if (page.length === 0) return ids;

        ids.push(...page.map(({ message }) => message.id));
        before = page.at(-1);
      }
    }
  });
};

export { onLoad };
