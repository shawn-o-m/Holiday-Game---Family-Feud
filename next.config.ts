import type { NextConfig } from "next";

// Render sets RENDER_GIT_COMMIT to the commit being deployed. We bake its first
// 7 characters into the pages at build time, so each page knows its version.
const appVersion = (process.env.RENDER_GIT_COMMIT ?? "dev").slice(0, 7);

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  env: {
    NEXT_PUBLIC_APP_VERSION: appVersion,
  },
};

export default nextConfig;
