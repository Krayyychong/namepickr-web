/// <reference types="astro/client" />

import type { Db } from "./server/db/index.js";
import type { User } from "./types/db.js";

declare global {
  namespace App {
    interface Locals {
      env: {
        ADMIN_TOKEN: string;
      };
      db: Db;
      tenantId?: string;
      user?: User;
    }
  }
}

export {};
