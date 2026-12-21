import { fileURLToPath } from "node:url"
import { defineConfig } from "vitest/config"

// Unit and component tests for the Next.js app (jsdom + Testing Library).
// Test files live next to the code they test: `*.test.ts` / `*.test.tsx`.
export default defineConfig({
  resolve: {
    alias: {
      // Mirrors `"@/*": ["./*"]` in tsconfig.json.
      "@": fileURLToPath(new URL(".", import.meta.url)),
    },
  },
  test: {
    environment: "jsdom",
    include: ["**/*.test.{ts,tsx}"],
    exclude: ["node_modules/**", ".next/**"],
    setupFiles: ["./vitest.setup.ts"],
  },
})
