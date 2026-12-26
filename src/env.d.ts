/// <reference types="astro/client" />

import type { Db } from "./server/db/index.js";

declare global {
  namespace App {
    interface Locals {
      env: {
        ADMIN_TOKEN: string;
      };
      db: Db;
    }
  }
}

export {};
