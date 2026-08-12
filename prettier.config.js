// @ts-check

/**
 * Prettier defaults, matching the sibling projects. The codebase is already
 * double-quoted and semicolon-terminated throughout, so these produce the
 * smallest possible reformat diff.
 *
 * Note the printWidth drop from the old oxlint/vp formatting (100) to 80.
 * That reflows some long lines but is what the other projects use.
 */
export default {
  semi: true,
  singleQuote: false,
  trailingComma: "all",
  printWidth: 80,
};
