import type { NextConfig } from 'next';

// The browser talks only to this site; these rewrites forward the API calls it needs, so the site can be
// shared through one address (a tunnel) without exposing the Control Tower or the run starter directly.
const CT = (process.env.CT_INTERNAL_URL ?? 'http://localhost:5080').replace(/\/$/, '');
const RUNNER = (process.env.RUNNER_INTERNAL_URL ?? 'http://localhost:5090').replace(/\/$/, '');

// NEXT_DIST_DIR lets a preview build sit beside the one being served.
const nextConfig: NextConfig = {
  distDir: process.env.NEXT_DIST_DIR || '.next',
  agentRules: false,
  experimental: { agentUpgrade: false },
  async rewrites() {
    return [
      { source: '/ct/api/:path*', destination: `${CT}/api/:path*` },
      { source: '/ct/health', destination: `${CT}/health` },
      { source: '/runner/runs/:path*', destination: `${RUNNER}/runs/:path*` },
      { source: '/runner/runs', destination: `${RUNNER}/runs` },
      { source: '/runner/health', destination: `${RUNNER}/health` },
    ];
  },
};

export default nextConfig;
