import { defineConfig } from "tsup";

// Bundles the API and the workspace TypeScript packages it imports into dist/.
// Prisma's generated client and other node_modules stay external.
export default defineConfig({
  entry: ["src/main.ts", "src/database/seed.ts", "src/database/reindex.ts"],
  format: ["esm"],
  target: "node20",
  platform: "node",
  outDir: "dist",
  sourcemap: true,
  clean: true,
  noExternal: [/^@mnalesh\//],
  external: ["@prisma/client", ".prisma/client"],
});
