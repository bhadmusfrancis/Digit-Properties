/** @type {import('next').NextConfig} */
const nextConfig = {
  trailingSlash: false,
  experimental: {
    // Allow listing video uploads up to 50MB through the dev/proxy pipeline (small default can truncate bodies).
    proxyClientMaxBodySize: '55mb',
  },
  serverExternalPackages: ['sharp', 'tesseract.js'],
  images: {
    // Listing photos live on Cloudinary and bypass Vercel optimization; these settings cover
    // the remaining remote images (OAuth avatars, seed assets) and reduce transformation count.
    minimumCacheTTL: 2678400, // 31 days — listing media rarely changes
    formats: ['image/webp'],
    qualities: [75],
    deviceSizes: [640, 828, 1080, 1920],
    imageSizes: [80, 112, 152, 256, 280, 384, 520],
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'res.cloudinary.com',
        pathname: '/**',
      },
      {
        // Cloudflare Images delivery
        protocol: 'https',
        hostname: 'imagedelivery.net',
        pathname: '/**',
      },
      {
        // Cloudflare R2 public bucket (pub-*.r2.dev or custom domain)
        protocol: 'https',
        hostname: '**.r2.dev',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'lh3.googleusercontent.com',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'platform-lookaside.fbsbx.com',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
        pathname: '/**',
      },
      {
        // Production R2 public domain — always allowed (media.digitproperties.com)
        protocol: 'https',
        hostname: 'media.digitproperties.com',
        pathname: '/**',
      },
      // R2 custom public domain (when NEXT_PUBLIC_R2_PUBLIC_BASE_URL is a different branded host)
      ...(process.env.NEXT_PUBLIC_R2_PUBLIC_BASE_URL &&
      !process.env.NEXT_PUBLIC_R2_PUBLIC_BASE_URL.includes('r2.dev') &&
      !process.env.NEXT_PUBLIC_R2_PUBLIC_BASE_URL.includes('media.digitproperties.com')
        ? [
            {
              protocol: 'https',
              hostname: new URL(process.env.NEXT_PUBLIC_R2_PUBLIC_BASE_URL).hostname,
              pathname: '/**',
            },
          ]
        : []),
    ],
  },
  // Consolidate the apex domain onto the canonical www host so Google does not
  // index both and report "Duplicate, Google chose a different canonical".
  // Listing slug-move and deleted-listing 301s are served dynamically by
  // src/proxy.ts (DB lookup via resolveListingPublicSegment) — exporting them
  // as static routes exceeds Vercel's 2048-route limit.
  async redirects() {
    return [
      {
        source: '/:path*',
        has: [{ type: 'host', value: 'digitproperties.com' }],
        destination: 'https://www.digitproperties.com/:path*',
        statusCode: 301,
      },
      {
        source: '/:path+/',
        destination: '/:path+',
        statusCode: 301,
      },
      {
        source: '/listings/in/abuja',
        destination: '/listings/in/fct',
        statusCode: 301,
      },
      {
        source: '/listings/in/abuja/:path*',
        destination: '/listings/in/fct/:path*',
        statusCode: 301,
      },
    ];
  },
  async headers() {
    const noindex = [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }];
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), geolocation=(self)' },
        ],
      },
      { source: '/dashboard/:path*', headers: noindex },
      { source: '/admin/:path*', headers: noindex },
      { source: '/auth/:path*', headers: noindex },
      { source: '/listings/new', headers: noindex },
      { source: '/listings/:segment/edit', headers: noindex },
    ];
  },
};

module.exports = nextConfig;
