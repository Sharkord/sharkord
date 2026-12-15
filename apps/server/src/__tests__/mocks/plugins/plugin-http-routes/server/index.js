const text = (res, body) => {
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end(body);
};

const onLoad = (ctx) => {
  ctx.http.get('/', (req, res) => text(res, 'root'));

  ctx.http.get('/duplicate', (req, res) => text(res, 'first'), { requiresPermission: null });
  ctx.http.get('/duplicate', (req, res) => text(res, 'second'), { requiresPermission: null });

  ctx.http.get('/wild/*', (req, res) => text(res, 'wildcard'), { requiresPermission: null });
  ctx.http.get('/wild/exact', (req, res) => text(res, 'exact'), { requiresPermission: null });

  ctx.http.get('/api/*', (req, res) => text(res, 'api'), { requiresPermission: null });
  ctx.http.get('/api/v1/*', (req, res) => text(res, 'api-v1'), { requiresPermission: null });

  ctx.http.get('/throws', () => {
    throw new Error('Plugin route failed');
  }, { requiresPermission: null });

  ctx.http.get('/throws-after-headers', (req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.write('partial');

    throw new Error('Plugin route failed mid-response');
  }, { requiresPermission: null });

  ctx.http.get('/trailing', (req, res) => text(res, 'trailing'), { requiresPermission: null });

  ctx.http.get('/encoded path', (req, res) => text(res, 'encoded'), { requiresPermission: null });

  ctx.http.post('/post-only', (req, res) => text(res, 'post-only'), { requiresPermission: null });

  ctx.http.delete('/*', (req, res) => text(res, 'catch-all'), { requiresPermission: null });
};

const onUnload = () => {};

export { onLoad, onUnload };
