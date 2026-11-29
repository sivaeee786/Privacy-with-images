import { buildZipBlob, ZipEntryInput } from './zipBuilder';
import { filesPartA } from './webProjectFilesA';
import { filesPartB } from './webProjectFilesB';
import alpineCoverUrl from '../assets/images/cover_alpine_lake_1795927657840.jpg';
import concreteCoverUrl from '../assets/images/cover_architectural_concrete_1795927657919.jpg';

const filesPartC = import.meta.glob<string>(
  ['/src/lib/webProjectFilesB.ts'],
  {
    query: '?raw',
    import: 'default',
    eager: true,
  }
);

const DEPLOY_README = `# StegoVault — GitHub Pages Deployment

## Option 1: Automatic GitHub Actions Build (Recommended)
1. Extract this archive and push all files (including \`.github/workflows/deploy-pages.yml\`) to a GitHub repository on the \`main\` branch.
2. Open **Settings → Pages** in your GitHub repository.
3. Under **Build and deployment → Source**, select **GitHub Actions**.
4. GitHub Actions will automatically build and publish the static site.

## Option 2: Local Build
\`\`\`bash
npm install --legacy-peer-deps
npm run build
\`\`\`
Upload the generated \`dist/\` folder contents directly to your \`gh-pages\` branch or static host.
`;

export async function downloadWebAppSourceZip(): Promise<void> {
  const allTextFiles: Record<string, string> = {
    ...filesPartA,
    ...filesPartB,
    ...filesPartC,
  };

  const entries: ZipEntryInput[] = Object.entries(allTextFiles).map(([fullPath, content]) => {
    const cleanPath = fullPath.replace(/^\/+/, '');
    let finalContent = content;
    if (cleanPath === 'package.json') {
      finalContent = content.replace('"esbuild": "^0.25.0"', '"esbuild": "^0.28.0"');
    }
    return {
      path: `StegoVault-Web/${cleanPath}`,
      content: finalContent,
    };
  });

  entries.push({
    path: 'StegoVault-Web/README.md',
    content: DEPLOY_README,
  });

  // Fetch bundled JPEG assets as binary Uint8Array
  const [alpineBuf, concreteBuf] = await Promise.all([
    fetch(alpineCoverUrl).then((r) => r.arrayBuffer()),
    fetch(concreteCoverUrl).then((r) => r.arrayBuffer()),
  ]);

  entries.push(
    {
      path: 'StegoVault-Web/src/assets/images/cover_alpine_lake_1795927657840.jpg',
      content: new Uint8Array(alpineBuf),
    },
    {
      path: 'StegoVault-Web/src/assets/images/cover_architectural_concrete_1795927657919.jpg',
      content: new Uint8Array(concreteBuf),
    }
  );

  const blob = buildZipBlob(entries);
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'StegoVault-WebApp-GitHubPages.zip';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
