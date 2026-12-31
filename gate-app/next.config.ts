import type { NextConfig } from 'next';

const configuredBackend = process.env.BACKEND_API_URL?.trim().replace(/\/+$/, '');
const backendApiUrl =
  configuredBackend || (process.env.NODE_ENV !== 'production' ? 'http://localhost:4000' : '');

const nextConfig: NextConfig = {
  reactStrictMode: true,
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
