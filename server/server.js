const { createApp } = require('./src/app');

const port = Number(process.env.PORT || 8000);
const host = process.env.HOST || '0.0.0.0';

const server = createApp();
server.listen(port, host, () => {
  const addr = server.address();
  console.log(`[stock-god] listening on http://${host}:${addr.port}  levels=${server.store.levels.length}`);
});

function shutdown() {
  console.log('[stock-god] shutting down');
  server.close(() => process.exit(0));
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
