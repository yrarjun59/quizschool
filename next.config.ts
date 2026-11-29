import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  /* R2: typescript.ignoreBuildErrors removed (previous-migration P0-2 — it
     was still present in this lineage). Type errors now fail the build. */
  reactStrictMode: false,
  devIndicators: false,
};

export default nextConfig;
