// Babel compiles the app for webpack only; tests are transformed by Vitest.
module.exports = api => {
  const env = api.env();
  return {
    presets: [
      ['@babel/preset-env', { modules: false }],
      ['@babel/preset-react', { runtime: 'automatic' }],
    ],
    plugins: [
      'styled-components',
      ...(env === 'development' ? ['react-refresh/babel'] : []),
    ],
    env: {
      production: {
        only: ['app'],
        plugins: [
          'transform-react-remove-prop-types',
          '@babel/plugin-transform-react-constant-elements',
        ],
      },
    },
  };
};
