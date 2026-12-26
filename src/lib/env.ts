import { z } from "zod";

const EnvSchema = z.object({
  PUBLIC_SITE_URL: z.url().default("http://localhost:4321"),
});

export const env = EnvSchema.parse(import.meta.env);
