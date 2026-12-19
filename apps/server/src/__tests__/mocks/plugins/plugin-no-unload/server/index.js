const onLoad = (ctx) => {
  ctx.logger.log('Plugin without onUnload loaded');

  ctx.tasks.register({
    name: 'heartbeat',
    intervalMs: 60000,
    runOnStart: true,
    executes(signal) {
      ctx.logger.log('heartbeat started');
      signal.addEventListener('abort', () => ctx.logger.log('heartbeat stopped'));
    }
  });
};

export { onLoad };
