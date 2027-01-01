const isProduction = process.env.NODE_ENV === 'production';

export default {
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