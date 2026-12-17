import { readFile } from 'fs/promises';

const onLoad = (ctx) => {
  ctx.permissions.register([
    { key: 'sum', name: 'Sum', defaultAccess: 'everyone' },
    { key: 'test-command', name: 'Test-command', defaultAccess: 'everyone' },
    { key: 'sum-action', name: 'Sum-action', defaultAccess: 'everyone' },
    { key: 'admin-sum', name: 'Admin-sum', defaultAccess: 'everyone' },
    { key: 'admin-multiply', name: 'Admin-multiply', defaultAccess: 'everyone' },
    { key: 'multiply', name: 'Multiply', defaultAccess: 'everyone' },
    { key: 'read', name: 'Read', defaultAccess: 'everyone' },
    { key: 'view-stats', name: 'View stats', defaultAccess: 'owner' }
  ]);

  // deliberately the deprecated flat form, so removing ctx.log fails a test
  // instead of silently breaking existing plugins
  ctx.log('Plugin B loaded');

  // chat_actions is declared, topbar_right is left out and so stays public
  ctx.ui.enable({ chat_actions: 'MANAGE_MESSAGES' });

  ctx.commands.register({
    requiresPermission: 'test-command',
    name: 'test-command',
    description: 'A test command',
    args: [
      {
        name: 'message',
        type: 'string',
        description: 'Message to return',
        required: true
      }
    ],
    async executes(invokerCtx, args) {
      ctx.logger.log('Executing test-command with:', args);
      return { success: true, message: args.message };
    }
  });

  ctx.commands.register({
    requiresPermission: 'sum',
    name: 'sum',
    description: 'Sum two numbers',
    args: [
      {
        name: 'a',
        type: 'number',
        required: true
      },
      {
        name: 'b',
        type: 'number',
        required: true
      }
    ],
    async executes(invokerCtx, args) {
      return { result: args.a + args.b };
    }
  });

  // one of each declared type, with an optional one, for the arg validation
  ctx.commands.register({
    requiresPermission: null,
    name: 'echo-args',
    description: 'Returns the args it was called with',
    args: [
      { name: 'count', type: 'number', required: true },
      { name: 'flag', type: 'boolean', required: true },
      { name: 'note', type: 'string' }
    ],
    async executes(invokerCtx, args) {
      return args;
    }
  });

  // one argument of every richer kind, all optional so each can be tested alone
  ctx.commands.register({
    requiresPermission: null,
    name: 'echo-rich-args',
    description: 'Returns its pickers, choices and limited args',
    args: [
      { name: 'target', type: 'user' },
      { name: 'room', type: 'channel', channelTypes: ['VOICE'] },
      { name: 'role', type: 'role' },
      {
        name: 'mode',
        type: 'string',
        choices: [
          { value: 'soft', label: 'Soft' },
          { value: 'hard', label: 'Hard' }
        ],
        default: 'soft'
      },
      {
        name: 'count',
        type: 'number',
        min: 1,
        max: 100,
        integer: true,
        default: 10
      },
      { name: 'reason', type: 'string', minLength: 3, maxLength: 20 }
    ],
    async executes(invokerCtx, args) {
      return args;
    }
  });

  // hands the whole invoker context back, so tests can assert what reached it
  ctx.commands.register({
    requiresPermission: null,
    name: 'echo-invoker',
    description: 'Returns the invoker context it was called with',
    async executes(invokerCtx) {
      return invokerCtx;
    }
  });

  ctx.actions.register({
    requiresPermission: null,
    name: 'echo-invoker',
    description: 'Returns the invoker context it was called with',
    async executes(invokerCtx) {
      return invokerCtx;
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'can-manage-users',
    description: 'Whether a user may manage users',
    args: [{ name: 'userId', type: 'number', required: true }],
    async executes(invokerCtx, args) {
      return {
        allowed: await ctx.permissions.userCan(args.userId, 'MANAGE_USERS')
      };
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'grant-role',
    description: 'Assign a role to a user',
    args: [
      { name: 'userId', type: 'number', required: true },
      { name: 'roleId', type: 'number', required: true }
    ],
    async executes(invokerCtx, args) {
      await ctx.roles.assign(args.userId, args.roleId);

      return { ok: true };
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'revoke-role',
    description: 'Remove a role from a user',
    args: [
      { name: 'userId', type: 'number', required: true },
      { name: 'roleId', type: 'number', required: true }
    ],
    async executes(invokerCtx, args) {
      await ctx.roles.remove(args.userId, args.roleId);

      return { ok: true };
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'echo-optional',
    description: 'Echo two optional arguments back',
    args: [
      { name: 'label', type: 'string' },
      { name: 'count', type: 'number' }
    ],
    async executes(invokerCtx, args) {
      return { label: args.label ?? null, count: args.count ?? null };
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'whisper',
    description: 'Answer only the user who asked',
    args: [{ name: 'text', type: 'string', required: true, sensitive: true }],
    ephemeral: true,
    async executes(invokerCtx, args) {
      return `only you: ${args.text}`;
    }
  });

  // a public command with a secret, so the chip and the events must both mask it
  ctx.commands.register({
    requiresPermission: null,
    name: 'login',
    description: 'Log in to a service',
    args: [
      { name: 'account', type: 'string', required: true },
      { name: 'token', type: 'string', required: true, sensitive: true }
    ],
    async executes() {
      return 'logged in';
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'whisper-fail',
    description: 'An ephemeral command that fails',
    ephemeral: true,
    async executes() {
      throw new Error('whispered failure');
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'send-components',
    description: 'Send a message carrying components from a JSON list',
    args: [
      { name: 'channelId', type: 'number', required: true },
      { name: 'components', type: 'string', required: true }
    ],
    async executes(invokerCtx, args) {
      return ctx.messages.send(args.channelId, '<p>poll</p>', {
        components: JSON.parse(args.components)
      });
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'set-components',
    description: 'Replace the components of a message from JSON',
    args: [
      { name: 'messageId', type: 'number', required: true },
      { name: 'components', type: 'string', required: true }
    ],
    async executes(invokerCtx, args) {
      await ctx.messages.setComponents(
        args.messageId,
        JSON.parse(args.components)
      );

      return { ok: true };
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'render-result',
    description: 'Render its result as a component on the message it ran from',
    args: [{ name: 'text', type: 'string' }],
    async executes(invokerCtx, args) {
      if (invokerCtx.messageId) {
        await ctx.messages.setComponents(invokerCtx.messageId, [
          { name: 'card', props: { text: args.text ?? '' } }
        ]);
      }

      return 'card sent';
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'edit-text',
    description: 'Edit the text of a message',
    args: [{ name: 'messageId', type: 'number', required: true }],
    async executes(invokerCtx, args) {
      await ctx.messages.edit(args.messageId, '<p>poll edited</p>');

      return { ok: true };
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'voice-move',
    description: 'Move a user to another voice channel',
    args: [
      { name: 'userId', type: 'number', required: true },
      { name: 'channelId', type: 'number', required: true }
    ],
    async executes(invokerCtx, args) {
      await ctx.voice.move(args.userId, args.channelId);

      return { ok: true };
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'voice-disconnect',
    description: 'Take a user out of voice',
    args: [{ name: 'userId', type: 'number', required: true }],
    async executes(invokerCtx, args) {
      await ctx.voice.disconnect(args.userId);

      return { ok: true };
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'voice-mute',
    description: 'Server mute or unmute a user',
    args: [
      { name: 'userId', type: 'number', required: true },
      { name: 'muted', type: 'boolean', required: true }
    ],
    async executes(invokerCtx, args) {
      await ctx.voice.setServerMute(args.userId, args.muted);

      return { ok: true };
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'create-invite',
    description: 'Create an invite from a JSON input',
    args: [{ name: 'input', type: 'string', required: true }],
    async executes(invokerCtx, args) {
      return ctx.invites.create(JSON.parse(args.input));
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'create-emoji',
    description: 'Add an emoji from text bytes',
    args: [
      { name: 'name', type: 'string', required: true },
      { name: 'fileName', type: 'string', required: true },
      { name: 'userId', type: 'number', required: true }
    ],
    async executes(invokerCtx, args) {
      return ctx.emojis.create({
        name: args.name,
        fileName: args.fileName,
        data: new TextEncoder().encode('emoji bytes'),
        userId: args.userId
      });
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'delete-emoji',
    description: 'Delete an emoji',
    args: [{ name: 'emojiId', type: 'number', required: true }],
    async executes(invokerCtx, args) {
      await ctx.emojis.delete(args.emojiId);

      return { ok: true };
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'reorder-channels',
    description: 'Reorder channels from a JSON list of ids',
    args: [
      { name: 'categoryId', type: 'number', required: true },
      { name: 'channelIds', type: 'string', required: true }
    ],
    async executes(invokerCtx, args) {
      await ctx.channels.reorder(args.categoryId, JSON.parse(args.channelIds));

      return { ok: true };
    }
  });

  const toPermissionTarget = (args) =>
    args.userId ? { userId: args.userId } : { roleId: args.roleId };

  ctx.commands.register({
    requiresPermission: null,
    name: 'set-channel-permissions',
    description: 'Set channel overrides from a JSON list of permissions',
    args: [
      { name: 'channelId', type: 'number', required: true },
      { name: 'roleId', type: 'number', required: false },
      { name: 'userId', type: 'number', required: false },
      { name: 'permissions', type: 'string', required: true }
    ],
    async executes(invokerCtx, args) {
      await ctx.channels.setPermissions(
        args.channelId,
        toPermissionTarget(args),
        JSON.parse(args.permissions)
      );

      return { ok: true };
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'get-channel-permissions',
    description: 'Read channel overrides',
    args: [{ name: 'channelId', type: 'number', required: true }],
    async executes(invokerCtx, args) {
      return ctx.channels.getPermissions(args.channelId);
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'clear-channel-permissions',
    description: 'Clear channel overrides',
    args: [
      { name: 'channelId', type: 'number', required: true },
      { name: 'roleId', type: 'number', required: false },
      { name: 'userId', type: 'number', required: false }
    ],
    async executes(invokerCtx, args) {
      await ctx.channels.clearPermissions(
        args.channelId,
        toPermissionTarget(args)
      );

      return { ok: true };
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'create-role',
    description: 'Create a role from a JSON input',
    args: [{ name: 'input', type: 'string', required: true }],
    async executes(invokerCtx, args) {
      return ctx.roles.create(JSON.parse(args.input));
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'update-role',
    description: 'Update a role from JSON values',
    args: [
      { name: 'roleId', type: 'number', required: true },
      { name: 'values', type: 'string', required: true }
    ],
    async executes(invokerCtx, args) {
      return ctx.roles.update(args.roleId, JSON.parse(args.values));
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'server-settings',
    description: 'Read the public server settings',
    async executes() {
      return ctx.server.getSettings();
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'storage-set',
    description: 'Store a JSON value under a key',
    args: [
      { name: 'key', type: 'string', required: true },
      { name: 'value', type: 'string', required: true }
    ],
    async executes(invokerCtx, args) {
      await ctx.storage.set(args.key, JSON.parse(args.value));

      return { ok: true };
    }
  });

  const storageUpdaters = {
    increment: (current = 0) => current + 1,
    throw: () => {
      throw new Error('Not enough coins');
    },
    async: async (current = 0) => current + 1,
    delete: () => undefined,
    big: () => 'x'.repeat(70_000),
    function: () => () => {}
  };

  ctx.commands.register({
    requiresPermission: null,
    name: 'storage-update',
    description: 'Update a key with one of the named updaters',
    args: [
      { name: 'key', type: 'string', required: true },
      { name: 'updater', type: 'string', required: true }
    ],
    async executes(invokerCtx, args) {
      return {
        value: await ctx.storage.update(
          args.key,
          storageUpdaters[args.updater]
        )
      };
    }
  });

  // five increments started together, either with update or with get then set
  ctx.commands.register({
    requiresPermission: null,
    name: 'storage-race',
    description: 'Increment a key five times at once',
    args: [
      { name: 'key', type: 'string', required: true },
      { name: 'atomic', type: 'boolean', required: true }
    ],
    async executes(invokerCtx, args) {
      const increment = async () => {
        if (args.atomic) {
          await ctx.storage.update(args.key, storageUpdaters.increment);

          return;
        }

        const current = await ctx.storage.get(args.key);

        await ctx.storage.set(args.key, (current ?? 0) + 1);
      };

      await Promise.all([1, 2, 3, 4, 5].map(increment));

      return { value: await ctx.storage.get(args.key) };
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'storage-get',
    description: 'Read the value stored under a key',
    args: [{ name: 'key', type: 'string', required: true }],
    async executes(invokerCtx, args) {
      return { value: await ctx.storage.get(args.key) };
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'storage-delete',
    description: 'Delete the value stored under a key',
    args: [{ name: 'key', type: 'string', required: true }],
    async executes(invokerCtx, args) {
      await ctx.storage.delete(args.key);

      return { ok: true };
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'storage-list',
    description: 'List stored entries from JSON options',
    args: [{ name: 'options', type: 'string', required: false }],
    async executes(invokerCtx, args) {
      const options = args.options ? JSON.parse(args.options) : undefined;

      return { entries: await ctx.storage.list(options) };
    }
  });

  // declares its own default access, so an unconfigured capability is not public
  ctx.commands.register({
    requiresPermission: 'admin-sum',
    name: 'admin-sum',
    description: 'Sum two numbers, for message managers',
    requiresNativePermission: 'MANAGE_MESSAGES',
    args: [
      { name: 'a', type: 'number', required: true },
      { name: 'b', type: 'number', required: true }
    ],
    async executes(invokerCtx, args) {
      return { result: args.a + args.b };
    }
  });

  ctx.actions.register({
    requiresPermission: 'admin-multiply',
    name: 'admin-multiply',
    description: 'Multiply two numbers, for user managers',
    requiresNativePermission: 'MANAGE_USERS',
    async executes(invokerCtx, payload) {
      return { result: payload.a * payload.b };
    }
  });

  // same name as the 'admin-sum' command, and declares a different permission:
  // configuring one type must not swallow the other's declaration
  ctx.actions.register({
    requiresPermission: 'admin-sum',
    name: 'admin-sum',
    description: 'Sum two numbers, for user managers',
    requiresNativePermission: 'MANAGE_USERS',
    async executes(invokerCtx, payload) {
      return { result: payload.a + payload.b };
    }
  });

  // same name as this plugin's own 'sum' command, one type apart
  ctx.actions.register({
    requiresPermission: 'sum-action',
    name: 'sum',
    description: 'Sum two numbers as an action',
    async executes(invokerCtx, payload) {
      return { result: payload.a + payload.b };
    }
  });

  // returns what it was given, so a test can see validate's output replaced the payload
  ctx.actions.register({
    requiresPermission: null,
    name: 'validated-sum',
    description: 'Checks its payload before running',
    validate(payload) {
      if (typeof payload?.a !== 'number' || typeof payload?.b !== 'number') {
        throw new Error('a and b must be numbers');
      }

      return { a: payload.a, b: payload.b };
    },
    async executes(invokerCtx, payload) {
      return payload;
    }
  });

  ctx.actions.register({
    requiresPermission: 'multiply',
    name: 'multiply',
    logPayload: false,
    description: 'Multiply two numbers',
    async executes(invokerCtx, payload) {
      return { result: payload.a * payload.b };
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'make-ticket',
    description: 'Create a private channel in a category',
    args: [
      { name: 'name', type: 'string', required: true },
      { name: 'categoryId', type: 'number', required: true }
    ],
    async executes(invokerCtx, args) {
      const channel = await ctx.channels.create({
        name: args.name,
        type: 'TEXT',
        categoryId: args.categoryId,
        private: true
      });

      return { channelId: channel.id, private: channel.private };
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'attach',
    description: 'Store bytes and post them as an attachment',
    args: [
      { name: 'channelId', type: 'number', required: true },
      { name: 'name', type: 'string', required: true },
      { name: 'body', type: 'string', required: true }
    ],
    async executes(invokerCtx, args) {
      const { messageId } = await ctx.messages.send(args.channelId, '', {
        files: [{ name: args.name, data: new TextEncoder().encode(args.body) }]
      });

      return { messageId };
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'read-file',
    description: 'Read a stored file back from disk',
    args: [{ name: 'fileId', type: 'number', required: true }],
    async executes(invokerCtx, args) {
      const filePath = await ctx.files.getPath(args.fileId);

      if (!filePath) return { found: false };

      return { found: true, body: await readFile(filePath, 'utf-8') };
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'voice-react',
    description: 'Float an emoji on a voice user card',
    args: [
      { name: 'channelId', type: 'number', required: true },
      { name: 'userId', type: 'number', required: true },
      { name: 'emoji', type: 'string', required: true }
    ],
    async executes(invokerCtx, args) {
      await ctx.voice.react(args.channelId, args.userId, args.emoji);

      return { ok: true };
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'send-link',
    description: 'Post a link, with or without the host looking it up',
    args: [
      { name: 'channelId', type: 'number', required: true },
      { name: 'previews', type: 'boolean', required: true }
    ],
    async executes(invokerCtx, args) {
      return ctx.messages.send(
        args.channelId,
        '<p>https://example.com/thing</p>',
        { previews: args.previews }
      );
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'edit-link',
    description: 'Edit a message to a link, with or without the lookup',
    args: [
      { name: 'messageId', type: 'number', required: true },
      { name: 'previews', type: 'boolean', required: true }
    ],
    async executes(invokerCtx, args) {
      await ctx.messages.edit(
        args.messageId,
        '<p>https://example.com/edited</p>',
        { previews: args.previews }
      );

      return { ok: true };
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'send-too-many-files',
    description: 'Attach more files than the server allows',
    args: [{ name: 'channelId', type: 'number', required: true }],
    async executes(invokerCtx, args) {
      return ctx.messages.send(args.channelId, 'too many', {
        files: Array.from({ length: 50 }, (_, index) => ({
          name: `f-${index}.txt`,
          data: new TextEncoder().encode('x')
        }))
      });
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'notify',
    description: 'Send a native notification to users',
    args: [
      { name: 'userIds', type: 'string', required: true },
      { name: 'dataSize', type: 'number', required: false }
    ],
    async executes(invokerCtx, args) {
      await ctx.notifications.send(JSON.parse(args.userIds), {
        title: 'Ticket assigned',
        body: 'A new ticket is yours.',
        data: args.dataSize ? 'x'.repeat(args.dataSize) : { ticketId: 42 }
      });

      return { ok: true };
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'push',
    description: 'Push something to plugin clients',
    args: [
      { name: 'target', type: 'string', required: true },
      { name: 'userId', type: 'number', required: false },
      { name: 'channelId', type: 'number', required: false },
      { name: 'note', type: 'string', required: false },
      { name: 'permission', type: 'string', required: false }
    ],
    async executes(invokerCtx, args) {
      const data = { note: args.note ?? 'hi' };

      if (args.target === 'channel') {
        await ctx.push.toChannel(args.channelId, data);
      } else if (args.target === 'permission') {
        await ctx.push.toPermission(args.permission, data);
      } else if (args.target === 'all') {
        ctx.push.toAll(data);
      } else if (args.target === 'voice') {
        ctx.push.toVoiceChannel(args.channelId, data);
      } else if (args.target === 'users') {
        ctx.push.toUsers([args.userId], data);
      } else {
        ctx.push.toUser(args.userId, data);
      }

      return { ok: true };
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'push-too-big',
    description: 'Push more than the cap allows',
    args: [{ name: 'userId', type: 'number', required: true }],
    async executes(invokerCtx, args) {
      ctx.push.toUser(args.userId, { blob: 'x'.repeat(70000) });

      return { ok: true };
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'pin',
    description: 'Pin or unpin a message',
    args: [
      { name: 'messageId', type: 'number', required: true },
      { name: 'pinned', type: 'boolean', required: true }
    ],
    async executes(invokerCtx, args) {
      if (args.pinned) {
        await ctx.messages.pin(args.messageId);
      } else {
        await ctx.messages.unpin(args.messageId);
      }

      return { ok: true };
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'react',
    description: 'React or unreact as the plugin',
    args: [
      { name: 'messageId', type: 'number', required: true },
      { name: 'emoji', type: 'string', required: true },
      { name: 'remove', type: 'boolean', required: false }
    ],
    async executes(invokerCtx, args) {
      if (args.remove) {
        await ctx.messages.unreact(args.messageId, args.emoji);
      } else {
        await ctx.messages.react(args.messageId, args.emoji);
      }

      return { ok: true };
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'remember',
    description: 'Store and read back per-user data',
    args: [
      { name: 'userId', type: 'number', required: true },
      { name: 'value', type: 'string', required: false }
    ],
    async executes(invokerCtx, args) {
      if (args.value !== undefined) {
        await ctx.userData.set(args.userId, { note: args.value });
      }

      return { data: await ctx.userData.get(args.userId) };
    }
  });

  const userDataUpdaters = {
    increment: (data) => ({ ...data, count: (data.count ?? 0) + 1 }),
    throw: () => {
      throw new Error('Not enough coins');
    },
    async: async (data) => data,
    big: () => ({ note: 'x'.repeat(70_000) }),
    editInPlaceThenThrow: (data) => {
      data.leaked = true;

      throw new Error('Not enough coins');
    },
    list: () => [1, 2]
  };

  ctx.commands.register({
    requiresPermission: null,
    name: 'user-data-update',
    description: 'Update per-user data with one of the named updaters',
    args: [
      { name: 'userId', type: 'number', required: true },
      { name: 'updater', type: 'string', required: true },
      { name: 'times', type: 'number', required: false }
    ],
    async executes(invokerCtx, args) {
      const updates = Array.from({ length: args.times ?? 1 }, () =>
        ctx.userData.update(args.userId, userDataUpdaters[args.updater])
      );

      await Promise.all(updates);

      return { data: await ctx.userData.get(args.userId) };
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'forget',
    description: 'Drop per-user data',
    args: [{ name: 'userId', type: 'number', required: true }],
    async executes(invokerCtx, args) {
      await ctx.userData.delete(args.userId);

      return { ok: true };
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'moderate',
    description: 'Ban, unban or kick a user',
    args: [
      { name: 'action', type: 'string', required: true },
      { name: 'userId', type: 'number', required: true }
    ],
    async executes(invokerCtx, args) {
      if (args.action === 'ban') {
        await ctx.users.ban(args.userId, 'spam');
      } else if (args.action === 'unban') {
        await ctx.users.unban(args.userId);
      } else {
        await ctx.users.kick(args.userId, 'spam');
      }

      return { ok: true };
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'edit-profile',
    description: 'Edit a user profile',
    args: [
      { name: 'userId', type: 'number', required: true },
      { name: 'name', type: 'string', required: false },
      { name: 'bio', type: 'string', required: false },
      { name: 'profileColor', type: 'string', required: false },
      { name: 'clearBio', type: 'boolean', required: false }
    ],
    async executes(invokerCtx, args) {
      await ctx.users.update(args.userId, {
        name: args.name,
        bio: args.clearBio ? null : args.bio,
        profileColor: args.profileColor
      });

      return { ok: true };
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'lookup',
    description: 'Read one of each kind of thing by id',
    args: [
      { name: 'userId', type: 'number', required: true },
      { name: 'channelId', type: 'number', required: true },
      { name: 'categoryId', type: 'number', required: true },
      { name: 'roleId', type: 'number', required: true }
    ],
    async executes(invokerCtx, args) {
      const [user, channel, category, role] = await Promise.all([
        ctx.users.get(args.userId),
        ctx.channels.get(args.channelId),
        ctx.categories.get(args.categoryId),
        ctx.roles.get(args.roleId)
      ]);

      return {
        user: user?.name,
        channel: channel?.name,
        category: category?.name,
        role: role?.name,
        userCount: (await ctx.users.list()).length
      };
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'list-channels',
    description: 'List channels a plugin can act on',
    async executes() {
      const list = await ctx.channels.list();

      return { names: list.map((channel) => channel.name) };
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'rename-channel',
    description: 'Rename a channel',
    args: [
      { name: 'channelId', type: 'number', required: true },
      { name: 'name', type: 'string', required: true }
    ],
    async executes(invokerCtx, args) {
      await ctx.channels.update(args.channelId, { name: args.name });

      return { ok: true };
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'drop-channel',
    description: 'Delete a channel',
    args: [{ name: 'channelId', type: 'number', required: true }],
    async executes(invokerCtx, args) {
      await ctx.channels.delete(args.channelId);

      return { ok: true };
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'make-category',
    description: 'Create a category',
    args: [{ name: 'name', type: 'string', required: true }],
    async executes(invokerCtx, args) {
      const category = await ctx.categories.create(args.name);

      return {
        categoryId: category.id,
        count: (await ctx.categories.list()).length
      };
    }
  });

  ctx.commands.register({
    requiresPermission: null,
    name: 'drop-category',
    description: 'Delete a category',
    args: [{ name: 'categoryId', type: 'number', required: true }],
    async executes(invokerCtx, args) {
      await ctx.categories.delete(args.categoryId);

      return { ok: true };
    }
  });

  ctx.http.get('/hello', (req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ pluginId: ctx.pluginId, method: req.method }));
  }, { requiresPermission: null });

  // declares a caller, so the host resolves one before the handler runs
  ctx.http.get(
    '/me',
    (req, res, routeCtx) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ userId: routeCtx.userId }));
    },
    { requiresPermission: null, auth: true }
  );

  ctx.http.get(
    '/read',
    (req, res, { userId }) => res.end(String(userId)),
    { requiresPermission: 'read' }
  );

  ctx.http.get(
    '/admin-only',
    (req, res, routeCtx) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ userId: routeCtx.userId }));
    },
    { requiresPermission: 'read', requiresNativePermission: 'MANAGE_MESSAGES' }
  );

  ctx.http.post('/echo', async (req, res) => {
    let body = '';

    for await (const chunk of req) {
      body += chunk;
    }

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ body }));
  }, { requiresPermission: null });

  ctx.http.patch('/resource', (req, res) => {
    res.writeHead(202, { 'Content-Type': 'text/plain' });
    res.end('patched');
  }, { requiresPermission: null });

  ctx.http.delete('/resource', (req, res) => {
    res.writeHead(204);
    res.end();
  }, { requiresPermission: null });

  ctx.http.options('/cors', (req, res) => {
    res.writeHead(200, {
      Allow: 'POST, OPTIONS',
      'Content-Type': 'text/plain'
    });
    res.end('plugin options');
  }, { requiresPermission: null });

  ctx.http.post('/sdp/*', async (req, res) => {
    let body = '';

    for await (const chunk of req) {
      body += chunk;
    }

    const contentType = req.headers['content-type'];
    const authorization = req.headers.authorization;

    res.writeHead(201, {
      'Content-Type': contentType || 'text/plain',
      Location: req.url || '',
      ETag: '"plugin-sdp"'
    });

    res.end(
      [
        `method=${req.method}`,
        `authorization=${authorization}`,
        `content-type=${contentType}`,
        `url=${req.url}`,
        body
      ].join('\n')
    );
  }, { requiresPermission: null });
};

const onUnload = (ctx) => {
  ctx.logger.log('Plugin B unloaded');
};

export { onLoad, onUnload };
