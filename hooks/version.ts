/**
 * The version of CC-Docket this code is. A mod is not told its own version and
 * may not read its manifest, so it is written here as well as in
 * `.claude-plugin/plugin.json`. `node scripts/check-version.mjs` fails when the
 * two, or the changelog's latest heading, disagree.
 *
 * Between releases it reads as the next version with `-dev`, so that a session
 * running code from the folder does not pass for the last release. The check
 * fails on it, which is what stops a `-dev` build being tagged.
 */
export const VERSION = '0.7.11-dev'
