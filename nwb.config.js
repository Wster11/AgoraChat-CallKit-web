var path = require('path')
module.exports = {
  type: 'react-component',
  npm: {
    esModules: true,
    umd: false,
  },
  webpack: {
    aliases: {
      react: path.resolve('./node_modules/react'),
    },
    extra: {
      module: {
        rules: [
          {
            test: /\.js$/,
            include: /node_modules[\\/](agora-chat|zod)[\\/]/,
            use: {
              loader: 'babel-loader',
              options: {
                babelrc: false,
                configFile: false,
                presets: [['@babel/preset-env', { modules: false }]],
              },
            },
          },
        ],
      },
    },
  },
  devServer: {
    https: true
  }
}
