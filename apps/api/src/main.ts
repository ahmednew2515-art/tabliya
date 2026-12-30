import 'reflect-metadata';
import { createApp } from './app';
import { env } from './core/env';

async function main() {
  void env.jwtSecret; // fail fast when misconfigured
  const app = await createApp();
  await app.listen(env.port, '0.0.0.0');
  console.log(`Tabliya API listening on :${env.port} (${env.local ? 'local' : 'cloud'} mode)`);
}
void main();
