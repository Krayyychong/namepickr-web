import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { makeTestDb, type TestDb } from "../../lib/test/db.js";
import { createTenant } from "./tenants.js";
import { findOrCreateUser } from "./users.js";

describe("findOrCreateUser", () => {
  let fixture: TestDb;

  beforeEach(async () => {
    fixture = await makeTestDb();
  });
  afterEach(async () => {
    await fixture.close();
  });

  it("creates the first user of a tenant as admin", async () => {
    const t = await createTenant(fixture.db, { slug: "acme", name: "Acme" });
    const r = await findOrCreateUser(fixture.db, {
      clerkUserId: "clerk_1",
      email: "a@example.com",
      tenantId: t.id,
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.user.role).toBe("admin");
      expect(r.created).toBe(true);
    }
  });

  it("subsequent users of the same tenant are operators", async () => {
    const t = await createTenant(fixture.db, { slug: "acme", name: "Acme" });
    await findOrCreateUser(fixture.db, {
      clerkUserId: "clerk_1",
      email: "a@example.com",
      tenantId: t.id,
    });
    const r = await findOrCreateUser(fixture.db, {
      clerkUserId: "clerk_2",
      email: "b@example.com",
      tenantId: t.id,
    });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.user.role).toBe("operator");
  });

  it("returns the existing row on repeat sign-in", async () => {
    const t = await createTenant(fixture.db, { slug: "acme", name: "Acme" });
    const first = await findOrCreateUser(fixture.db, {
      clerkUserId: "clerk_1",
      email: "a@example.com",
      tenantId: t.id,
    });
    const again = await findOrCreateUser(fixture.db, {
      clerkUserId: "clerk_1",
      email: "a@example.com",
      tenantId: t.id,
    });
    expect(first.ok && again.ok).toBe(true);
    if (first.ok && again.ok) {
      expect(again.user.id).toBe(first.user.id);
      expect(again.created).toBe(false);
    }
  });

  it("rejects a user who already belongs to a different tenant", async () => {
    const a = await createTenant(fixture.db, { slug: "a", name: "A" });
    const b = await createTenant(fixture.db, { slug: "b", name: "B" });
    await findOrCreateUser(fixture.db, {
      clerkUserId: "clerk_1",
      email: "x@example.com",
      tenantId: a.id,
    });
    const r = await findOrCreateUser(fixture.db, {
      clerkUserId: "clerk_1",
      email: "x@example.com",
      tenantId: b.id,
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe("wrong_tenant");
  });
});
