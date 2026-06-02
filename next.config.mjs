/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  output: "standalone",
  // wagmi/walletconnect pull in optional pretty-printers we don't need server-side
  webpack: (config) => {
    config.externals.push("pino-pretty", "lokijs", "encoding");
    // Optional native deps pulled by wallet connectors we don't use on web.
    config.resolve.alias = {
      ...config.resolve.alias,
      "@react-native-async-storage/async-storage": false,
    };
    return config;
  },
};

export default nextConfig;
