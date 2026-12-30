import type { NextConfig } from 'next';

const backendApiUrl = process.env.BACKEND_API_URL?.trim().replace(/\/+$/, '');

const nextConfig: NextConfig = {
  reactStrictMode: true,
  ...(process.env.DOCKER_BUILD === 'true' ? { output: 'standalone' as const } : {}),
  async rewrites() {
    if (!backendApiUrl) return [];
    return [
      {
        source: '/api/:path*',
        destination: `${backendApiUrl}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
