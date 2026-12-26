import { env } from "cloudflare:workers";
import { defineMiddleware, sequence } from "astro:middleware";
import { clerkMiddleware } from "@clerk/astro/server";

import { getDb } from "./server/db/index.js";

interface RuntimeEnv {
  DB: D1Database;
  ADMIN_TOKEN: string;
}

const attachRuntime = defineMiddleware((context, next) => {
  const runtime = env as unknown as RuntimeEnv;
  context.locals.env = { ADMIN_TOKEN: runtime.ADMIN_TOKEN };
  context.locals.db = getDb(runtime.DB);
  return next();
});

export const onRequest = sequence(clerkMiddleware(), attachRuntime);
