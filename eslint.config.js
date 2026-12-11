// @ts-check

import { tanstackConfig } from "@tanstack/eslint-config";
import reactHooks from "eslint-plugin-react-hooks";

export default [
  ...tanstackConfig,

  {
    name: "homefolio/ignores",
    ignores: [
      "eslint.config.js",
      "prettier.config.js",
      "public/**/*.js",
      "drizzle/**",
      "dist/**",
      ".output/**",
      ".wrangler/**",
      "coverage/**",
      "src/routeTree.gen.ts",
    ],
  },

  {
    name: "homefolio/react-hooks",
    files: ["**/*.{ts,tsx}"],
    plugins: {
      "react-hooks": reactHooks,
    },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",
    },
  },

  {
    name: "homefolio/overrides",
    files: ["**/*.{ts,tsx}"],
    rules: {
      // Optional chaining is used defensively across the server functions
      // (API payloads, Better Auth session shapes) even where TS believes the
      // value is non-nullable.
      "@typescript-eslint/no-unnecessary-condition": "off",

      // Async functions without an await are intentional here: the server-fn
      // handlers are uniformly async by contract, and `getDb()` is
      // deliberately async on D1 despite awaiting nothing. Off rather than
      // "warn" because lint runs with --max-warnings 0.
      "@typescript-eslint/require-await": "off",

      "no-shadow": "warn",

      // `.json()` casts are load-bearing under tsc (it returns unknown); the
      // rule's type info disagrees and --fix strips them.
      "@typescript-eslint/no-unnecessary-type-assertion": "off",
    },
  },
];
