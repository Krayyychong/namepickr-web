import { ulid as ulidCore } from "ulid";

export function ulid(): string {
  return ulidCore();
}
