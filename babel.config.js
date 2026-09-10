module.exports = api => {
  const env = api.env();
  return {
    presets: [
      ['@babel/preset-env', { modules: env === 'test' ? 'commonjs' : false }],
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
          'lodash',
          'transform-react-remove-prop-types',
          '@babel/plugin-transform-react-constant-elements',
        ],
      },
    },
  };
};
