import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    ".next-*/**",
    // The UI library copied from the design website and its helpers: kept as copied, linted there.
    "components/system/**",
    "components/layers/**",
    "components/ui/**",
    "components/ui-v2/**",
    "lib/ai/**",
    "lib/utils/**",
    "lib/helpers/**",
    "lib/realtime/**",
    "lib/hooks/**",
    "lib/analytics/**",
  ]),
]);

export default eslintConfig;
