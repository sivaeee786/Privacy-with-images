export const filesPartB = import.meta.glob<string>(
  ['/src/lib/webProjectFilesA.ts'],
  {
    query: '?raw',
    import: 'default',
    eager: true,
  }
);
