import type { NextConfig } from 'next';

// NEXT_DIST_DIR lets a preview build sit beside the one being served.
const nextConfig: NextConfig = {
  distDir: process.env.NEXT_DIST_DIR || '.next',
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default nextConfig;
