/** @type {import('next').NextConfig} */
const API = process.env.API_PROXY_URL || "http://127.0.0.1:8002";

const nextConfig = {
  reactStrictMode: true,
  allowedDevOrigins: ["*.preview.emergentagent.com", "*.emergentagent.com"],
  images: { unoptimized: true },
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${API}/api/:path*` }];
  },
};

export default nextConfig;
