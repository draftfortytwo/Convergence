/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // PGlite (the local database) ships WebAssembly; keep it out of the server bundle
  serverExternalPackages: ['@electric-sql/pglite'],
};
export default nextConfig;
