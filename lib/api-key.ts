import { createHash, randomBytes } from "node:crypto";

// Keys are shown once; only their sha256 is stored.
export const hashKey = (key: string) => createHash("sha256").update(key).digest("hex");

export function newKey() {
  const key = "exk_" + randomBytes(24).toString("base64url");
  return { key, hash: hashKey(key), prefix: key.slice(0, 10) };
}
