import { beforeEach, describe, expect, mock, test } from 'bun:test';
import { EventBus } from '../event-bus';

describe('event-bus', () => {
  let eventBus: EventBus;

  beforeEach(() => {
    eventBus = new EventBus();
  });

  test('filters direct messages from a mixed channel batch', async () => {
    const bus = new EventBus(true);
    const handler = mock(() => {});

    bus.register('observer', 'message:deleted', handler);

    await bus.emitChannelBatch('message:deleted', [
      { messageId: 1, channelId: 1, parentMessageId: null },
      { messageId: 2, channelId: 3, parentMessageId: null }
    ]);

    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith({
      messageId: 1,
      channelId: 1,
      parentMessageId: null
    });
  });

  describe('register', () => {
    test('should register a handler for a plugin', () => {
      const handler = mock(() => {});

      eventBus.register('plugin1', 'message:created', handler);

      expect(eventBus.getListenersCount('message:created')).toBe(1);
      expect(
        eventBus.getPluginHandlersCount('plugin1', 'message:created')
      ).toBe(1);
    });

    test('should register multiple handlers for the same event', () => {
      const handler1 = mock(() => {});
      const handler2 = mock(() => {});

      eventBus.register('plugin1', 'message:created', handler1);
      eventBus.register('plugin1', 'message:created', handler2);

      expect(eventBus.getListenersCount('message:created')).toBe(2);
      expect(
        eventBus.getPluginHandlersCount('plugin1', 'message:created')
      ).toBe(2);
    });

    test('should register handlers from different plugins for the same event', () => {
      const handler1 = mock(() => {});
      const handler2 = mock(() => {});

      eventBus.register('plugin1', 'message:created', handler1);
      eventBus.register('plugin2', 'message:created', handler2);

      expect(eventBus.getListenersCount('message:created')).toBe(2);
      expect(
        eventBus.getPluginHandlersCount('plugin1', 'message:created')
      ).toBe(1);
      expect(
        eventBus.getPluginHandlersCount('plugin2', 'message:created')
      ).toBe(1);
    });

    test('should register handlers for different events from the same plugin', () => {
      const handler1 = mock(() => {});
      const handler2 = mock(() => {});

      eventBus.register('plugin1', 'message:created', handler1);
      eventBus.register('plugin1', 'user:joined', handler2);

      expect(eventBus.getListenersCount('message:created')).toBe(1);
      expect(eventBus.getListenersCount('user:joined')).toBe(1);
      expect(
        eventBus.getPluginHandlersCount('plugin1', 'message:created')
      ).toBe(1);
      expect(eventBus.getPluginHandlersCount('plugin1', 'user:joined')).toBe(1);
    });
  });

  describe('unload', () => {
    test('should remove all handlers for a plugin', () => {
      const handler1 = mock(() => {});
      const handler2 = mock(() => {});

      eventBus.register('plugin1', 'message:created', handler1);
      eventBus.register('plugin1', 'user:joined', handler2);

      expect(eventBus.hasPlugin('plugin1')).toBe(true);
      expect(eventBus.getListenersCount('message:created')).toBe(1);
      expect(eventBus.getListenersCount('user:joined')).toBe(1);

      eventBus.unload('plugin1');

      expect(eventBus.hasPlugin('plugin1')).toBe(false);
      expect(eventBus.getListenersCount('message:created')).toBe(0);
      expect(eventBus.getListenersCount('user:joined')).toBe(0);
    });

    test('should only remove handlers for the specified plugin', () => {
      const handler1 = mock(() => {});
      const handler2 = mock(() => {});
      const handler3 = mock(() => {});

      eventBus.register('plugin1', 'message:created', handler1);
      eventBus.register('plugin2', 'message:created', handler2);
      eventBus.register('plugin2', 'user:joined', handler3);

      eventBus.unload('plugin1');

      expect(eventBus.hasPlugin('plugin1')).toBe(false);
      expect(eventBus.hasPlugin('plugin2')).toBe(true);
      expect(eventBus.getListenersCount('message:created')).toBe(1);
      expect(eventBus.getListenersCount('user:joined')).toBe(1);
    });

    test('should clean up empty event listener sets', () => {
      const handler = mock(() => {});

      eventBus.register('plugin1', 'message:created', handler);
      expect(eventBus.getListenersCount('message:created')).toBe(1);

      eventBus.unload('plugin1');
      expect(eventBus.getListenersCount('message:created')).toBe(0);
    });

    test('should handle unloading a non-existent plugin gracefully', () => {
      expect(() => {
        eventBus.unload('non-existent-plugin');
      }).not.toThrow();
    });

    test('should handle unloading the same plugin twice', () => {
      const handler = mock(() => {});
      eventBus.register('plugin1', 'message:created', handler);

      eventBus.unload('plugin1');
      expect(eventBus.hasPlugin('plugin1')).toBe(false);

      expect(() => {
        eventBus.unload('plugin1');
      }).not.toThrow();
    });
  });

  describe('emit', () => {
    const dmMessage = {
      messageId: 2,
      channelId: 3,
      userId: 3,
      pluginId: null,
      content: 'Hello User B',
      textContent: 'Hello User B',
      parentMessageId: null,
      replyToMessageId: null,
      fileIds: []
    };

    test('should keep payloads in a dm from the server event bus', async () => {
      const serverBus = new EventBus(true);
      const handler = mock(() => {});

      serverBus.register('plugin1', 'message:created', handler);

      await serverBus.emit('message:created', dmMessage);

      expect(handler).not.toHaveBeenCalled();
    });

    // plugin api payloads belong to the plugins, so a dm channel in one is not filtered
    test('should deliver payloads that mention a dm channel on other buses', async () => {
      const handler = mock(() => {});

      eventBus.register('plugin1', 'message:created', handler);

      await eventBus.emit('message:created', dmMessage);

      expect(handler).toHaveBeenCalledTimes(1);
    });

    test('should call registered handler when event is emitted', async () => {
      const handler = mock(() => {});

      eventBus.register('plugin1', 'message:created', handler);

      await eventBus.emit('message:created', {
        messageId: 1,
        channelId: 2,
        userId: 3,
        pluginId: null,
        content: 'test message',
        textContent: 'test message',
        parentMessageId: null,
        replyToMessageId: null,
        fileIds: []
      });

      expect(handler).toHaveBeenCalledTimes(1);
      expect(handler).toHaveBeenCalledWith({
        messageId: 1,
        channelId: 2,
        userId: 3,
        pluginId: null,
        content: 'test message',
        textContent: 'test message',
        parentMessageId: null,
        replyToMessageId: null,
        fileIds: []
      });
    });

    test('should call multiple handlers for the same event', async () => {
      const handler1 = mock(() => {});
      const handler2 = mock(() => {});

      eventBus.register('plugin1', 'message:created', handler1);
      eventBus.register('plugin2', 'message:created', handler2);

      await eventBus.emit('message:created', {
        messageId: 1,
        channelId: 2,
        userId: 3,
        pluginId: null,
        content: 'test',
        textContent: 'test',
        parentMessageId: null,
        replyToMessageId: null,
        fileIds: []
      });

      expect(handler1).toHaveBeenCalledTimes(1);
      expect(handler2).toHaveBeenCalledTimes(1);
    });

    test('should not call handler after plugin is unloaded', async () => {
      const handler = mock(() => {});

      eventBus.register('plugin1', 'message:created', handler);

      await eventBus.emit('message:created', {
        messageId: 1,
        channelId: 2,
        userId: 3,
        pluginId: null,
        content: 'test',
        textContent: 'test',
        parentMessageId: null,
        replyToMessageId: null,
        fileIds: []
      });

      expect(handler).toHaveBeenCalledTimes(1);

      eventBus.unload('plugin1');

      await eventBus.emit('message:created', {
        messageId: 2,
        channelId: 2,
        userId: 3,
        pluginId: null,
        content: 'test2',
        textContent: 'test2',
        parentMessageId: null,
        replyToMessageId: null,
        fileIds: []
      });

      expect(handler).toHaveBeenCalledTimes(1);
    });

    test('should handle async handlers', async () => {
      const handler = mock(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
      });

      eventBus.register('plugin1', 'user:joined', handler);

      await eventBus.emit('user:joined', {
        userId: 1,
        username: 'testuser'
      });

      expect(handler).toHaveBeenCalledTimes(1);
    });

    test('should not throw when emitting event with no handlers', async () => {
      await expect(
        eventBus.emit('message:created', {
          messageId: 1,
          channelId: 2,
          userId: 3,
          pluginId: null,
          content: 'test',
          textContent: 'test',
          parentMessageId: null,
          replyToMessageId: null,
          fileIds: []
        })
      ).resolves.toBeUndefined();
    });

    test('should continue calling other handlers if one throws', async () => {
      const handler1 = mock(() => {
        throw new Error('Handler 1 error');
      });
      const handler2 = mock(() => {});

      eventBus.register('plugin1', 'message:created', handler1);
      eventBus.register('plugin2', 'message:created', handler2);

      await eventBus.emit('message:created', {
        messageId: 1,
        channelId: 2,
        userId: 3,
        pluginId: null,
        content: 'test',
        textContent: 'test',
        parentMessageId: null,
        replyToMessageId: null,
        fileIds: []
      });

      expect(handler1).toHaveBeenCalledTimes(1);
      expect(handler2).toHaveBeenCalledTimes(1);
    });
  });

  describe('register and unregister', () => {
    test('should register handler with register method', async () => {
      const handler = mock(() => {});

      eventBus.register('plugin1', 'message:created', handler);

      await eventBus.emit('message:created', {
        messageId: 1,
        channelId: 2,
        userId: 3,
        pluginId: null,
        content: 'test',
        textContent: 'test',
        parentMessageId: null,
        replyToMessageId: null,
        fileIds: []
      });

      expect(handler).toHaveBeenCalledTimes(1);
    });

    test('should remove handler with unregister method', async () => {
      const handler = mock(() => {});

      eventBus.register('plugin1', 'message:created', handler);

      await eventBus.emit('message:created', {
        messageId: 1,
        channelId: 2,
        userId: 3,
        pluginId: null,
        content: 'test',
        textContent: 'test',
        parentMessageId: null,
        replyToMessageId: null,
        fileIds: []
      });

      expect(handler).toHaveBeenCalledTimes(1);

      eventBus.unregister('plugin1', 'message:created', handler);

      await eventBus.emit('message:created', {
        messageId: 2,
        channelId: 2,
        userId: 3,
        pluginId: null,
        content: 'test2',
        textContent: 'test2',
        parentMessageId: null,
        replyToMessageId: null,
        fileIds: []
      });

      expect(handler).toHaveBeenCalledTimes(1);
    });
  });

  describe('clear', () => {
    test('should remove all listeners and plugin handlers', () => {
      const handler1 = mock(() => {});
      const handler2 = mock(() => {});
      const handler3 = mock(() => {});

      eventBus.register('plugin1', 'message:created', handler1);
      eventBus.register('plugin2', 'user:joined', handler2);
      eventBus.register('plugin3', 'message:deleted', handler3);

      expect(eventBus.getListenersCount('message:created')).toBe(1);
      expect(eventBus.getListenersCount('user:joined')).toBe(1);
      expect(eventBus.getListenersCount('message:deleted')).toBe(1);

      eventBus.clear();

      expect(eventBus.getListenersCount('message:created')).toBe(0);
      expect(eventBus.getListenersCount('user:joined')).toBe(0);
      expect(eventBus.getListenersCount('message:deleted')).toBe(0);
      expect(eventBus.hasPlugin('plugin1')).toBe(false);
      expect(eventBus.hasPlugin('plugin2')).toBe(false);
    });
  });

  describe('complex scenarios', () => {
    test('should handle plugin reload (unload + register)', async () => {
      const handler1 = mock(() => {});
      const handler2 = mock(() => {});

      eventBus.register('plugin1', 'message:created', handler1);

      await eventBus.emit('message:created', {
        messageId: 1,
        channelId: 2,
        userId: 3,
        pluginId: null,
        content: 'test',
        textContent: 'test',
        parentMessageId: null,
        replyToMessageId: null,
        fileIds: []
      });

      expect(handler1).toHaveBeenCalledTimes(1);

      eventBus.unload('plugin1');

      eventBus.register('plugin1', 'message:created', handler2);

      await eventBus.emit('message:created', {
        messageId: 2,
        channelId: 2,
        userId: 3,
        pluginId: null,
        content: 'test2',
        textContent: 'test2',
        parentMessageId: null,
        replyToMessageId: null,
        fileIds: []
      });

      expect(handler1).toHaveBeenCalledTimes(1);
      expect(handler2).toHaveBeenCalledTimes(1);
    });

    test('should handle multiple plugins with multiple events', async () => {
      const plugin1Handler1 = mock(() => {});
      const plugin1Handler2 = mock(() => {});
      const plugin2Handler1 = mock(() => {});
      const plugin2Handler2 = mock(() => {});

      eventBus.register('plugin1', 'message:created', plugin1Handler1);
      eventBus.register('plugin1', 'user:joined', plugin1Handler2);
      eventBus.register('plugin2', 'message:created', plugin2Handler1);
      eventBus.register('plugin2', 'message:deleted', plugin2Handler2);

      await eventBus.emit('message:created', {
        messageId: 1,
        channelId: 2,
        userId: 3,
        pluginId: null,
        content: 'test',
        textContent: 'test',
        parentMessageId: null,
        replyToMessageId: null,
        fileIds: []
      });

      expect(plugin1Handler1).toHaveBeenCalledTimes(1);
      expect(plugin2Handler1).toHaveBeenCalledTimes(1);
      expect(plugin1Handler2).toHaveBeenCalledTimes(0);
      expect(plugin2Handler2).toHaveBeenCalledTimes(0);

      eventBus.unload('plugin1');

      await eventBus.emit('message:created', {
        messageId: 2,
        channelId: 2,
        userId: 3,
        pluginId: null,
        content: 'test2',
        textContent: 'test2',
        parentMessageId: null,
        replyToMessageId: null,
        fileIds: []
      });

      expect(plugin1Handler1).toHaveBeenCalledTimes(1);
      expect(plugin2Handler1).toHaveBeenCalledTimes(2);
    });
  });

  describe('register() return value (unsubscribe)', () => {
    test('register() returns a function that removes the handler', async () => {
      const handler = mock(() => {});

      const unsubscribe = eventBus.register(
        'plugin1',
        'message:created',
        handler
      );

      await eventBus.emit('message:created', {
        messageId: 1,
        channelId: 2,
        userId: 3,
        pluginId: null,
        content: 'test',
        textContent: 'test',
        parentMessageId: null,
        replyToMessageId: null,
        fileIds: []
      });

      expect(handler).toHaveBeenCalledTimes(1);

      unsubscribe();

      await eventBus.emit('message:created', {
        messageId: 2,
        channelId: 2,
        userId: 3,
        pluginId: null,
        content: 'test2',
        textContent: 'test2',
        parentMessageId: null,
        replyToMessageId: null,
        fileIds: []
      });

      expect(handler).toHaveBeenCalledTimes(1);
    });

    test('unsubscribing one handler does not remove other handlers for same plugin', async () => {
      const handler1 = mock(() => {});
      const handler2 = mock(() => {});

      const unsubscribe1 = eventBus.register(
        'plugin1',
        'message:created',
        handler1
      );
      eventBus.register('plugin1', 'message:created', handler2);

      unsubscribe1();

      await eventBus.emit('message:created', {
        messageId: 1,
        channelId: 2,
        userId: 3,
        pluginId: null,
        content: 'test',
        textContent: 'test',
        parentMessageId: null,
        replyToMessageId: null,
        fileIds: []
      });

      expect(handler1).toHaveBeenCalledTimes(0);
      expect(handler2).toHaveBeenCalledTimes(1);
    });

    test('unsubscribing via return value removes plugin entry when no more handlers', () => {
      const handler = mock(() => {});

      const unsubscribe = eventBus.register(
        'plugin1',
        'message:created',
        handler
      );

      expect(eventBus.hasPlugin('plugin1')).toBe(true);

      unsubscribe();

      expect(eventBus.hasPlugin('plugin1')).toBe(false);
    });
  });

  describe('register() return value (unsubscribe)', () => {
    test('register() returns a function that removes the handler', async () => {
      const handler = mock(() => {});

      const unsubscribe = eventBus.register(
        'plugin1',
        'message:created',
        handler
      );

      await eventBus.emit('message:created', {
        messageId: 1,
        channelId: 2,
        userId: 3,
        pluginId: null,
        content: 'test',
        textContent: 'test',
        parentMessageId: null,
        replyToMessageId: null,
        fileIds: []
      });

      expect(handler).toHaveBeenCalledTimes(1);

      unsubscribe();

      await eventBus.emit('message:created', {
        messageId: 2,
        channelId: 2,
        userId: 3,
        pluginId: null,
        content: 'test2',
        textContent: 'test2',
        parentMessageId: null,
        replyToMessageId: null,
        fileIds: []
      });

      expect(handler).toHaveBeenCalledTimes(1);
    });
  });

  describe('unregister()', () => {
    test('should remove a specific handler for a plugin', async () => {
      const handler1 = mock(() => {});
      const handler2 = mock(() => {});

      eventBus.register('plugin1', 'message:created', handler1);
      eventBus.register('plugin1', 'message:created', handler2);

      eventBus.unregister('plugin1', 'message:created', handler1);

      await eventBus.emit('message:created', {
        messageId: 1,
        channelId: 2,
        userId: 3,
        pluginId: null,
        content: 'test',
        textContent: 'test',
        parentMessageId: null,
        replyToMessageId: null,
        fileIds: []
      });

      expect(handler1).toHaveBeenCalledTimes(0);
      expect(handler2).toHaveBeenCalledTimes(1);
    });

    test('should clean up empty event maps when last handler is unregistered', () => {
      const handler = mock(() => {});

      eventBus.register('plugin1', 'message:created', handler);
      expect(eventBus.getListenersCount('message:created')).toBe(1);
      expect(eventBus.hasPlugin('plugin1')).toBe(true);

      eventBus.unregister('plugin1', 'message:created', handler);

      expect(eventBus.getListenersCount('message:created')).toBe(0);
      expect(eventBus.hasPlugin('plugin1')).toBe(false);
    });

    test('should handle unregistering a handler that was never registered', () => {
      const handler = mock(() => {});

      expect(() => {
        eventBus.unregister('plugin1', 'message:created', handler);
      }).not.toThrow();
    });

    test('should not remove other plugin handlers when unregistering', async () => {
      const handler1 = mock(() => {});
      const handler2 = mock(() => {});

      eventBus.register('plugin1', 'message:created', handler1);
      eventBus.register('plugin2', 'message:created', handler2);

      eventBus.unregister('plugin1', 'message:created', handler1);

      await eventBus.emit('message:created', {
        messageId: 1,
        channelId: 2,
        userId: 3,
        pluginId: null,
        content: 'test',
        textContent: 'test',
        parentMessageId: null,
        replyToMessageId: null,
        fileIds: []
      });

      expect(handler1).toHaveBeenCalledTimes(0);
      expect(handler2).toHaveBeenCalledTimes(1);
      expect(eventBus.hasPlugin('plugin2')).toBe(true);
    });
  });
});
