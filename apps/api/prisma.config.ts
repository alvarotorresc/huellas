import { existsSync } from 'node:fs';
import { defineConfig } from 'prisma/config';

const envFile = new URL('../../.env', import.meta.url);
if (existsSync(envFile)) {
  process.loadEnvFile(envFile);
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  // Migrations run as the owner of the tables, never with the role the API uses.
  // Generating the client does not need a database, so the URL stays optional.
  datasource: { url: process.env.MIGRATION_DATABASE_URL ?? '' },
});
