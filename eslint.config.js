import js from "@eslint/js";
import globals from "globals";

export default [
  {
    ignores: [
      "dist/",
      ".astro/",
      ".wrangler/",
      ".cloudflare/",
      "node_modules/",
      "public/",
      "**/*.ts",
      "**/*.tsx",
      "**/*.astro",
    ],
  },
  js.configs.recommended,
  {
    languageOptions: {
      ecmaVersion: 2024,
      sourceType: "module",
      globals: { ...globals.browser, ...globals.node },
    },
  },
];
