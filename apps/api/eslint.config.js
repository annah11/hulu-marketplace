import { config } from "@mnalesh/eslint-config/base";

/** @type {import("eslint").Linter.Config[]} */
export default [...config, { ignores: ["dist/**", "uploads/**"] }];
