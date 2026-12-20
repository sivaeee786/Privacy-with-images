import { useMemo, useState } from 'react';
import { Check, Copy, Download, FileCode2, FolderOpen } from 'lucide-react';
import {
  ANDROID_PROJECT_FILES,
  AndroidProjectFile,
  downloadAndroidProjectZip,
} from '../lib/androidProject';

export function AndroidSourceView() {
  const [selectedPath, setSelectedPath] = useState<string>(
    () =>
      ANDROID_PROJECT_FILES.find((f) => f.relativePath.endsWith('StegoCrypto.kt'))?.relativePath ??
      ANDROID_PROJECT_FILES[0]?.relativePath ??
      ''
  );
  const [copiedPath, setCopiedPath] = useState<string | null>(null);

  const selectedFile = useMemo<AndroidProjectFile | undefined>(
    () => ANDROID_PROJECT_FILES.find((f) => f.relativePath === selectedPath),
    [selectedPath]
  );

  const groupedFiles = useMemo(() => {
    const groups = new Map<AndroidProjectFile['category'], AndroidProjectFile[]>();
    for (const file of ANDROID_PROJECT_FILES) {
      const list = groups.get(file.category) ?? [];
      list.push(file);
      groups.set(file.category, list);
    }
    return Array.from(groups.entries());
  }, []);

  const handleCopy = async () => {
    if (!selectedFile) return;
    await navigator.clipboard.writeText(selectedFile.content);
    setCopiedPath(selectedFile.relativePath);
    setTimeout(() => setCopiedPath(null), 1800);
  };

  const lines = selectedFile ? selectedFile.content.split('\n') : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-slate-200 pb-5">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900">
            Native Android Kotlin Project
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Jetpack Compose (Material 3) · Kotlin Coroutines (Dispatchers.Default) · minSdk 26 · targetSdk 34 (Android 14) · SAF Only
          </p>
        </div>
        <button
          type="button"
          onClick={downloadAndroidProjectZip}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#0F4C5C] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#0B3A47] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="h-4 w-4" />
          <span>Download Gradle Project (.zip)</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <aside className="lg:col-span-4 rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 bg-slate-50">
            <span className="text-xs font-semibold text-slate-700">
              Project Tree
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {ANDROID_PROJECT_FILES.length} files
            </span>
          </div>

          <div className="divide-y divide-slate-100 max-h-[680px] overflow-y-auto">
            {groupedFiles.map(([category, files]) => (
              <div key={category} className="py-2">
                <div className="flex items-center gap-2 px-4 py-1.5 text-xs font-medium text-slate-500">
                  <FolderOpen className="h-3.5 w-3.5 text-slate-400" />
                  <span>{category}</span>
                </div>
                <div className="mt-0.5 space-y-0.5 px-2">
                  {files.map((file) => {
                    const isActive = file.relativePath === selectedFile?.relativePath;
                    return (
                      <button
                        key={file.relativePath}
                        type="button"
                        onClick={() => setSelectedPath(file.relativePath)}
                        className={`w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-[#0F4C5C]/10 text-[#0F4C5C] font-semibold'
                            : 'text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <FileCode2 className="h-3.5 w-3.5 shrink-0 opacity-75" />
                          <span className="truncate font-mono">{file.filename}</span>
                        </span>
                        <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                          {file.content.split('\n').length}L
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </aside>

        <section className="lg:col-span-8 rounded-xl border border-slate-200 bg-white overflow-hidden">
          {selectedFile ? (
            <>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50">
                <div className="min-w-0">
                  <p className="font-mono text-xs font-medium text-slate-900 truncate">
                    android/{selectedFile.relativePath}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-600">{selectedFile.summary}</p>
                </div>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copiedPath === selectedFile.relativePath ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy File</span>
                    </>
                  )}
                </button>
              </div>

              <div className="bg-slate-950 text-slate-100 overflow-x-auto max-h-[620px] overflow-y-auto">
                <table className="w-full border-collapse font-mono text-xs leading-relaxed">
                  <tbody>
                    {lines.map((line, idx) => (
                      <tr key={idx} className="hover:bg-slate-900/80">
                        <td className="select-none px-4 py-0.5 text-right text-slate-500 tabular-nums w-12 align-top border-r border-slate-800/80">
                          {idx + 1}
                        </td>
                        <td className="px-4 py-0.5 whitespace-pre text-slate-100">
                          {line.length > 0 ? line : ' '}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <div className="p-8 text-sm text-slate-500">Select a file from the project tree.</div>
          )}
        </section>
      </div>
    </div>
  );
}
