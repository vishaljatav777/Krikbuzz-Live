import { loadConfig } from './config.js';
import { createApp } from './app.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const instance = await createApp(config);

  instance.server.listen(config.port, () => {
    console.log(
      `[Krikbuzz Live:${config.instanceId}] listening on http://localhost:${config.port} (db=mongodb:${config.mongodbDbName}, bus=${instance.bus.mode}, ai=${instance.ai.getProviderLabel()}, sim=${instance.simulator.isRunning() ? `${config.simulatorIntervalMs}ms` : 'off'})`,
    );
    console.log(`[Krikbuzz Live] Seeded admin account: ${config.adminEmail}`);
  });

  const shutdown = async (signal: string): Promise<void> => {
    console.log(`[Krikbuzz Live] Received ${signal}, shutting down...`);
    await new Promise<void>((resolve) => instance.server.close(() => resolve()));
    await instance.close();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((err) => {
  console.error('[Krikbuzz Live] Startup failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
