/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'access.redhat.com',
      },
      {
        protocol: 'https',
        hostname: 'upload.wikimedia.org',
      },
      {
        protocol: 'https',
        hostname: 'qualitykiosk.com',
      },
      {
        protocol: 'https',
        hostname: 'www.staff-blog.faith-sol-tech.com',
      },
      {
        protocol: 'https',
        hostname: 'devio2023-media.developers.io',
      },
    ],
  },
  allowedDevOrigins: [
      'http://172.20.3.42:3003',
      'http://localhost:3003',
    ],
};

module.exports = nextConfig;
