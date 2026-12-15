import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  images: {
    formats: ["image/avif", "image/webp"],
  },
  async rewrites() {
    return [
      {
        source: "/images/:name*.png",
        destination: "/images/:name*.webp",
      },
      {
        source: "/images/:name*.jpg",
        destination: "/images/:name*.webp",
      },
      {
        source: "/images/:name*.jpeg",
        destination: "/images/:name*.webp",
      },
    ];
  },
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
