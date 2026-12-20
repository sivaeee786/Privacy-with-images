import { buildZipBlob } from './zipBuilder';

export interface AndroidProjectFile {
  path: string;
  relativePath: string;
  filename: string;
  category: 'Cryptography & Engine' | 'Jetpack Compose UI' | 'Manifest & Resources' | 'Gradle Build';
  language: 'kotlin' | 'xml' | 'gradle' | 'properties';
  content: string;
  summary: string;
}

const rawModules = import.meta.glob<string>('/android/**/*', {
  query: '?raw',
  import: 'default',
  eager: true,
});

function categorize(relativePath: string): {
  category: AndroidProjectFile['category'];
  language: AndroidProjectFile['language'];
  summary: string;
} {
  if (relativePath.includes('/crypto/') || relativePath.includes('/stego/') || relativePath.includes('/test/')) {
    return {
      category: 'Cryptography & Engine',
      language: 'kotlin',
      summary: relativePath.includes('StegoCrypto.kt')
        ? 'PBKDF2WithHmacSHA256 (100k iterations, 16-byte salt) and AES/GCM/NoPadding (12-byte IV, 128-bit tag).'
        : relativePath.includes('LsbSteganography.kt')
          ? 'Unpremultiplied ARGB_8888 decoding, 3-bit sequential RGB LSB embedding, Alpha untouched, PNG quality 100.'
          : 'JUnit round-trip encryption and wrong-key AEADBadTagException test suite.',
    };
  }
  if (relativePath.includes('/ui/') || relativePath.endsWith('MainActivity.kt')) {
    return {
      category: 'Jetpack Compose UI',
      language: 'kotlin',
      summary: relativePath.includes('StegoViewModel.kt')
        ? 'Coroutines Dispatchers.Default worker state, capacity checks, and SAF document queries.'
        : relativePath.includes('StegoScreen.kt')
          ? 'Material 3 two-tab Encode/Decode UI with OpenDocument & CreateDocument SAF launchers.'
          : relativePath.includes('Theme.kt')
            ? 'Material 3 dynamic and light/dark color schemes.'
            : 'Edge-to-edge ComponentActivity host.',
    };
  }
  if (relativePath.endsWith('.xml')) {
    return {
      category: 'Manifest & Resources',
      language: 'xml',
      summary: relativePath.endsWith('AndroidManifest.xml')
        ? 'Storage Access Framework only — zero legacy external storage permissions.'
        : 'Android application string and Material theme resources.',
    };
  }
  return {
    category: 'Gradle Build',
    language: relativePath.endsWith('.kts') ? 'gradle' : 'properties',
    summary: relativePath.endsWith('app/build.gradle.kts')
      ? 'Android 14 (targetSdk 34, compileSdk 34, minSdk 26), Compose BOM, Material 3, Coroutines.'
      : 'Root Gradle wrapper and project build configuration.',
  };
}

const CATEGORY_ORDER: AndroidProjectFile['category'][] = [
  'Cryptography & Engine',
  'Jetpack Compose UI',
  'Manifest & Resources',
  'Gradle Build',
];

export const ANDROID_PROJECT_FILES: AndroidProjectFile[] = Object.entries(rawModules)
  .map(([fullPath, content]) => {
    const relativePath = fullPath.replace(/^\/android\//, '');
    const filename = relativePath.split('/').pop() || relativePath;
    const meta = categorize(relativePath);
    return {
      path: fullPath,
      relativePath,
      filename,
      content,
      ...meta,
    };
  })
  .sort((a, b) => {
    const catDiff = CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category);
    if (catDiff !== 0) return catDiff;
    return a.relativePath.localeCompare(b.relativePath);
  });

export function downloadAndroidProjectZip(): void {
  const blob = buildZipBlob(
    ANDROID_PROJECT_FILES.map((file) => ({
      path: `StegoVault-Android/${file.relativePath}`,
      content: file.content,
    }))
  );
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'StegoVault-Android-Kotlin.zip';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
