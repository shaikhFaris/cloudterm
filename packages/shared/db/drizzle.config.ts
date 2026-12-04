// THIS FILE IS FOR DRIZZLE KIT TOOLS TO WORK

import { defineConfig } from 'drizzle-kit';
import { env } from './env';

export default defineConfig({
  out: './drizzle',
  schema: ['./schema/*.ts'],
  dialect: 'postgresql',
  dbCredentials: {
    // bun drizzle-kit migrate tool uses this url for db connection
    url: env.DB_URL!,
    // url: "postgres://postgres:pass123@localhost:5431/postgres",
  },
});
