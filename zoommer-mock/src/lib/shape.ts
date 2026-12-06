// Zoommer response shapes come straight from the real Swagger (zoommer-swagger.json): every field the
// model declares is present (null when we have no value), our values are laid over the top.
import { readFileSync } from "node:fs";

const swagger = JSON.parse(readFileSync(new URL("../../zoommer-swagger.json", import.meta.url), "utf8")) as {
  components: { schemas: Record<string, { properties?: Record<string, unknown> }> };
};

export function full<T extends Record<string, unknown>>(model: string, values: T): Record<string, unknown> & T {
  const props = swagger.components.schemas[model]?.properties;
  if (!props) throw new Error(`Unknown Swagger model ${model}`);
  const base: Record<string, unknown> = {};
  for (const k of Object.keys(props)) base[k] = null;
  return { ...base, ...values };
}
