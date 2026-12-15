const onLoad = (ctx) => {
  ctx.logger.log('Plugin slow command loaded');

  ctx.commands.register({
    name: 'hang',
    description: 'A command that hangs forever',
    async executes() {
      return new Promise(() => {});
    }
  });

  ctx.actions.register({
    requiresPermission: null,
    name: 'hang',
    description: 'An action that hangs forever',
    async executes() {
      return new Promise(() => {});
    }
  });
};

const onUnload = () => {};

export { onLoad, onUnload };
