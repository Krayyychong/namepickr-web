import { env } from "cloudflare:workers";
import { defineMiddleware, sequence } from "astro:middleware";
import { clerkClient, clerkMiddleware } from "@clerk/astro/server";

import { getDb } from "./server/db/index.js";
import { findTenantBySlug } from "./server/services/tenants.js";
import { findOrCreateUser } from "./server/services/users.js";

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

function extractSlugFromHost(host: string | null): string | undefined {
  if (!host) return undefined;
  const hostname = host.split(":")[0];
  const parts = hostname.split(".");
  // demo.namepickr.my → 3 parts, slug = "demo". namepickr.my → 2 parts, no slug.
  if (parts.length < 3) return undefined;
  return parts[0];
}

const resolveTenant = defineMiddleware(async (context, next) => {
  const url = new URL(context.request.url);
  let slug = extractSlugFromHost(context.request.headers.get("host"));
  // shortcut: local dev without a real subdomain; drop before public launch.
  if (!slug && import.meta.env.DEV) {
    slug = url.searchParams.get("tenant") ?? undefined;
  }
  if (!slug) return next();
  const tenant = await findTenantBySlug(context.locals.db, slug);
  if (tenant) context.locals.tenantId = tenant.id;
  return next();
});

const upsertUser = defineMiddleware(async (context, next) => {
  if (typeof context.locals.auth !== "function") return next();
  const auth = context.locals.auth();
  if (!auth.userId || !context.locals.tenantId) return next();
  const clerkUser = await clerkClient(context).users.getUser(auth.userId);
  const email =
    clerkUser.primaryEmailAddress?.emailAddress ??
    clerkUser.emailAddresses[0]?.emailAddress ??
    "";
  const result = await findOrCreateUser(context.locals.db, {
    clerkUserId: auth.userId,
    email,
    tenantId: context.locals.tenantId,
  });
  if (!result.ok) {
    return new Response("Wrong tenant for this account", { status: 403 });
  }
  context.locals.user = result.user;
  return next();
});

export const onRequest = sequence(
  clerkMiddleware(),
  attachRuntime,
  resolveTenant,
  upsertUser,
);
