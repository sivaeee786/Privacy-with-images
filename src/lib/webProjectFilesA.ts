export const filesPartA = import.meta.glob<string>(
  [
    '/package.json',
    '/index.html',
    '/tsconfig.json',
    '/vite.config.ts',
    '/.gitignore',
    '/.github/workflows/deploy-pages.yml',
    '/src/App.tsx',
    '/src/main.tsx',
    '/src/index.css',
    '/src/components/**/*.tsx',
    '/src/lib/androidProject.ts',
    '/src/lib/stegoEngine.ts',
    '/src/lib/zipBuilder.ts',
    '/src/lib/webProjectZip.ts',
    '/android/**/*',
  ],
  {
    query: '?raw',
    import: 'default',
    eager: true,
  }
);
