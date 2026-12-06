import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@election/api-contracts"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
