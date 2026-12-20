import { createAppServer } from './app.js';
import { config } from './config.js';

const { server, decks, close } = await createAppServer(config);

server.listen(config.port, () => {
  console.log(`Meme Night server on http://localhost:${config.port}`);
  console.log(`Data folder: ${config.dataDir} (${decks.list().length} decks)`);
  if (!config.adminPassword) console.warn('ADMIN_PASSWORD is not set: deck editing is disabled.');
  if (config.allowedOrigins.length === 0) console.warn('ALLOWED_ORIGINS is not set: any website may call the API.');
});

const shutdown = () => {
  close().then(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
