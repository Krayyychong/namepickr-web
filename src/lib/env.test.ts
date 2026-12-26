import { describe, it, expect } from "vitest";
import { z } from "zod";

describe("env schema", () => {
  it("defaults PUBLIC_SITE_URL when absent", () => {
    const Schema = z.object({
      PUBLIC_SITE_URL: z.url().default("http://localhost:4321"),
    });
    expect(Schema.parse({}).PUBLIC_SITE_URL).toBe("http://localhost:4321");
  });
});
