import js from "@eslint/js";
import globals from "globals";
export default [
  { ignores: ["dist/**", "test-results/**"] },
  js.configs.recommended,
  { languageOptions: { globals: globals.node } },
  {
    files: ["public/*.js", "tests/*.spec.js"],
    languageOptions: { globals: globals.browser },
  },
];
