import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { makeTestDb, type TestDb } from "../../lib/test/db.js";
import { createTenant } from "./tenants.js";

describe("createTenant", () => {
  let fixture: TestDb;

  beforeEach(async () => {
    fixture = await makeTestDb();
  });

  afterEach(async () => {
    await fixture.close();
  });

  it("inserts a tenant and returns the row", async () => {
    const tenant = await createTenant(fixture.db, { slug: "acme", name: "Acme Events" });
    expect(tenant.slug).toBe("acme");
    expect(tenant.name).toBe("Acme Events");
    expect(tenant.id).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
  });

  it("rejects a duplicate slug at the DB layer", async () => {
    await createTenant(fixture.db, { slug: "acme", name: "First" });
    await expect(
      createTenant(fixture.db, { slug: "acme", name: "Second" }),
    ).rejects.toThrow();
  });
});
