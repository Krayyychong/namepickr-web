import { describe, expect, it } from "vitest";
import { getTableConfig } from "drizzle-orm/sqlite-core";

import { schema } from "./schema.js";

describe("schema: multi-tenancy invariant", () => {
  it("every table except `tenants` has a tenant_id column", () => {
    for (const [name, table] of Object.entries(schema)) {
      if (name === "tenants") continue;
      const { columns } = getTableConfig(table);
      const hasTenantId = columns.some((c) => c.name === "tenant_id");
      expect(hasTenantId, `table ${name} is missing tenant_id`).toBe(true);
    }
  });

  it("every tenant_id column is NOT NULL", () => {
    for (const [name, table] of Object.entries(schema)) {
      if (name === "tenants") continue;
      const { columns } = getTableConfig(table);
      const tenantCol = columns.find((c) => c.name === "tenant_id");
      expect(tenantCol, `table ${name} missing tenant_id`).toBeDefined();
      expect(tenantCol?.notNull, `${name}.tenant_id must be NOT NULL`).toBe(true);
    }
  });
});
