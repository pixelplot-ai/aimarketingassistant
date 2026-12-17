import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  // sharp is a native module — keep it external for serverless/Vercel bundles
  serverExternalPackages: ["sharp"],
}

export default nextConfig
