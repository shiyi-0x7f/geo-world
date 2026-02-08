import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async rewrites() {
    return [
      {
        source: '/api/:path*',
        destination: `${process.env.BACKEND_URL || 'https://geobk.11xy.cn'}/:path*`, // Proxy to Backend
      },
      {
        source: '/docs',
        destination: `${process.env.BACKEND_URL || 'https://geobk.11xy.cn'}/docs`, // Proxy Swagger UI
      },
      {
        source: '/openapi.json',
        destination: `${process.env.BACKEND_URL || 'https://geobk.11xy.cn'}/openapi.json`, // Proxy OpenAPI Spec
      },
    ];
  },
};

export default nextConfig;
