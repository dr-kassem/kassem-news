const isMobile = process.env.MOBILE_BUILD === '1';

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  eslint: { ignoreDuringBuilds: true },
  output: isMobile ? 'export' : undefined,
  trailingSlash: isMobile ? true : undefined,
  images: {
    unoptimized: isMobile,
    remotePatterns: [{ protocol: "https", hostname: "**" }],
  },
};

if (!isMobile) {
  nextConfig.redirects = async () => [
    { source: '/article/:id', destination: '/article?id=:id', permanent: true },
    { source: '/event/:id', destination: '/event?id=:id', permanent: true },
    { source: '/section/:slug', destination: '/section?slug=:slug', permanent: true },
    { source: '/region/:slug', destination: '/region?slug=:slug', permanent: true },
    { source: '/page/:slug', destination: '/page-slug?slug=:slug', permanent: true },
  ];
  nextConfig.headers = async () => [
    {
      source: "/(.*)",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "X-DNS-Prefetch-Control", value: "off" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
      ],
    },
    {
      source: "/admin/:path*",
      headers: [
        { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
        { key: "Cache-Control", value: "no-store, max-age=0" },
      ],
    },
  ];
}

export default nextConfig;
