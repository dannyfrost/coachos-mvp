/** @type {import('next').NextConfig} */
const nextConfig = {
  // next/image is unused; this turns off the optimizer behind the Next 14 RCE advisories.
  images: { unoptimized: true },
}

module.exports = nextConfig
