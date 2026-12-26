import { env } from "cloudflare:workers";
import { defineMiddleware } from "astro:middleware";

import { getDb } from "./server/db/index.js";

interface RuntimeEnv {
  DB: D1Database;
  ADMIN_TOKEN: string;
}

export const onRequest = defineMiddleware((context, next) => {
  const runtime = env as unknown as RuntimeEnv;
  context.locals.env = { ADMIN_TOKEN: runtime.ADMIN_TOKEN };
  context.locals.db = getDb(runtime.DB);
  return next();
});
