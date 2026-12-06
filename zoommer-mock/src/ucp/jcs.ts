// RFC 8785 JSON Canonicalization Scheme. Keys sorted by UTF-16 code units (JS default sort),
// strings and numbers serialized as ECMAScript JSON.stringify does (which is what RFC 8785 specifies),
// no whitespace. undefined members are dropped like JSON.stringify would.

export function jcs(value: unknown): string {
  if (value === null) return "null";
  switch (typeof value) {
    case "boolean":
      return value ? "true" : "false";
    case "number":
      if (!Number.isFinite(value)) throw new Error("JCS: non-finite number");
      return JSON.stringify(value);
    case "string":
      return JSON.stringify(value);
    case "object": {
      if (Array.isArray(value)) return `[${value.map((v) => (v === undefined ? "null" : jcs(v))).join(",")}]`;
      const obj = value as Record<string, unknown>;
      const keys = Object.keys(obj).filter((k) => obj[k] !== undefined).sort();
      return `{${keys.map((k) => `${JSON.stringify(k)}:${jcs(obj[k])}`).join(",")}}`;
    }
    default:
      throw new Error(`JCS: unsupported type ${typeof value}`);
  }
}

export const jcsBytes = (value: unknown): Buffer => Buffer.from(jcs(value), "utf8");
