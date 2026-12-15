/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    instrumentationHook: true,
    serverComponentsExternalPackages: ["@prisma/client", "bcryptjs", "rets-client", "node-expat", "ffmpeg-static"],
    serverActions: {
      bodySizeLimit: "10mb",
    },
  },
  images: {
    domains: ["images.unsplash.com", "avatars.githubusercontent.com", "res.cloudinary.com", "i.imgur.com"],
  },
  // TikTok site verification: serves /tiktok<code>.txt from Railway variables
  // (app/api/tiktok-verify), so verifying the domain needs no code change.
  // Blog posts written before Dec 2026 link "ver propiedades disponibles" to
  // /search, the raw MLS map search that opens on a filter form. Send readers
  // to the Spanish listings page instead (temporary, so it can be undone).
  async redirects() {
    return [{ source: "/search", destination: "/homes", permanent: false }]
  },
  async rewrites() {
    return { beforeFiles: [{ source: "/:file(tiktok[A-Za-z0-9_-]+\\.txt)", destination: "/api/tiktok-verify/:file" }] }
  },
  webpack: (config, { isServer }) => {
    if (isServer) {
      // node-cron uses Node.js built-ins — keep it out of webpack bundling
      const existing = Array.isArray(config.externals) ? config.externals : config.externals ? [config.externals] : []
      config.externals = [...existing, "node-cron"]
    }
    return config
  },
}

module.exports = nextConfig
