import { defineConfig } from '@rsbuild/core';
import { pluginReact } from '@rsbuild/plugin-react';

export default defineConfig({
  plugins: [pluginReact()],
  source: {
    entry: {
      index: './src/main.jsx'
    }
  },
  html: {
    title: 'MoGo',
    meta: { description: 'MoGo' }
  },
  server: {
    port: 3784,
    proxy: {
      '/api': process.env.MOGO_API_TARGET || 'http://localhost:4837'
    }
  }
});
