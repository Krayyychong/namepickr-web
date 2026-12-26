import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { makeTestDb, type TestDb } from "../../lib/test/db.js";
import { POST } from "./tenants.js";

const ADMIN_TOKEN = "test-token";

async function call(fixture: TestDb, init: RequestInit): Promise<Response> {
  const request = new Request("http://localhost/api/tenants", init);
  return POST({
    request,
    locals: {
      env: { ADMIN_TOKEN },
      db: fixture.db,
    },
  } as unknown as Parameters<typeof POST>[0]);
}

describe("POST /api/tenants", () => {
  let fixture: TestDb;

  beforeEach(async () => {
    fixture = await makeTestDb();
  });

  afterEach(async () => {
    await fixture.close();
  });

  it("creates a tenant on happy path and returns 201", async () => {
    const res = await call(fixture, {
      method: "POST",
      headers: {
        "x-admin-token": ADMIN_TOKEN,
        "content-type": "application/json",
      },
      body: JSON.stringify({ slug: "acme", name: "Acme Events" }),
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { ok: true; data: { slug: string } };
    expect(body.ok).toBe(true);
    expect(body.data.slug).toBe("acme");
  });

  it("rejects missing or wrong admin token with 401", async () => {
    const noHeader = await call(fixture, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ slug: "acme", name: "Acme" }),
    });
    expect(noHeader.status).toBe(401);

    const wrongHeader = await call(fixture, {
      method: "POST",
      headers: { "x-admin-token": "wrong", "content-type": "application/json" },
      body: JSON.stringify({ slug: "acme", name: "Acme" }),
    });
    expect(wrongHeader.status).toBe(401);
  });

  it("rejects malformed JSON with 400 invalid_json", async () => {
    const res = await call(fixture, {
      method: "POST",
      headers: { "x-admin-token": ADMIN_TOKEN, "content-type": "application/json" },
      body: "not-json",
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe("invalid_json");
  });

  it("rejects invalid slug with 400 validation_failed", async () => {
    const res = await call(fixture, {
      method: "POST",
      headers: { "x-admin-token": ADMIN_TOKEN, "content-type": "application/json" },
      body: JSON.stringify({ slug: "ACME!", name: "Bad" }),
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe("validation_failed");
  });

  it("returns 409 slug_taken on duplicate", async () => {
    const first = await call(fixture, {
      method: "POST",
      headers: { "x-admin-token": ADMIN_TOKEN, "content-type": "application/json" },
      body: JSON.stringify({ slug: "acme", name: "First" }),
    });
    expect(first.status).toBe(201);

    const second = await call(fixture, {
      method: "POST",
      headers: { "x-admin-token": ADMIN_TOKEN, "content-type": "application/json" },
      body: JSON.stringify({ slug: "acme", name: "Second" }),
    });
    expect(second.status).toBe(409);
    const body = (await second.json()) as { error: { code: string } };
    expect(body.error.code).toBe("slug_taken");
  });
});
