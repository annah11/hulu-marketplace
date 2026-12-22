import globals from "globals";
import { nextJsConfig } from "@mnalesh/eslint-config/next-js";

/** @type {import("eslint").Linter.Config[]} */
export default [
  ...nextJsConfig,
  { ignores: ["playwright-report/**", "test-results/**", ".next-e2e/**"] },
  // Config files, the E2E suite and its Chapa stub run in Node.
  { files: ["*.config.{js,ts,mjs}", "e2e/**"], languageOptions: { globals: globals.node } },
];
