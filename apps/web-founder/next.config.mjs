/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ['@fundos/ui', '@fundos/design-system'],
  // Keep server-only / native deps out of the webpack bundle (used by auth/BFF routes).
  experimental: {
    serverComponentsExternalPackages: ['@fundos/database', '@prisma/client', 'bcryptjs'],
  },
};

export default nextConfig;
