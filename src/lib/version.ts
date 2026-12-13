// Which version of the app is running.
//
// The pages and the server are built from the same commit, but a browser tab
// keeps running whatever it loaded, even after a new version is deployed.
// Comparing the two tells a tab when it's out of date.

/** The version this page was built from (baked in by next.config.ts). */
export const PAGE_VERSION = process.env.NEXT_PUBLIC_APP_VERSION ?? "dev";

/** The version the server is running. Only meaningful on the server. */
export function serverVersion(): string {
  return (process.env.RENDER_GIT_COMMIT ?? "dev").slice(0, 7);
}
