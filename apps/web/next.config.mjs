import path from 'node:path';
import { fileURLToPath } from 'node:url';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const isProduction = process.env.NODE_ENV === 'production';

export default {
  output: 'standalone',
  outputFileTracingRoot: path.join(currentDir, '../../'),
  productionBrowserSourceMaps: false,

  rewrites: async () =>
    isProduction
      ? []
      : [
          {
            source: '/api/:path*',
            destination: `${process.env.API_URL ?? 'http://localhost:4000'}/api/:path*`,
          },
        ],

  redirects: async () => [
    {
      source: '/',
      destination: '/en/login',
      permanent: false,
    },
  ],
};