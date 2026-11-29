import { ChangeEvent, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  FileUp,
  Image as ImageIcon,
  Loader2,
  Lock,
  LockOpen,
} from 'lucide-react';
import {
  calculateCapacityBytes,
  DecryptedPayload,
  embedPacketInImage,
  EncodeMetrics,
  estimatePacketSizeBytes,
  extractAndDecryptFromPng,
  loadHtmlImage,
} from '../lib/stegoEngine';
import alpineCoverUrl from '../assets/images/cover_alpine_lake_1795927657840.jpg';
import concreteCoverUrl from '../assets/images/cover_architectural_concrete_1795927657919.jpg';

interface CoverState {
  url: string;
  name: string;
  width: number;
  height: number;
  capacityBytes: number;
}

interface InputFileState {
  name: string;
  sizeBytes: number;
  bytes: Uint8Array;
}

const SAMPLE_COVERS = [
  {
    id: 'alpine',
    label: 'Alpine Lake Cover',
    url: alpineCoverUrl,
    filename: 'alpine_lake.jpg',
  },
  {
    id: 'concrete',
    label: 'Concrete Pavilion Cover',
    url: concreteCoverUrl,
    filename: 'concrete_pavilion.jpg',
  },
];

function formatBytes(bytes: number): string {
  return `${bytes.toLocaleString('en-US')} bytes`;
}

export function WorkbenchView() {
  const [activeTab, setActiveTab] = useState<'encode' | 'decode'>('encode');

  // Encode state
  const [inputFile, setInputFile] = useState<InputFileState | null>(null);
  const [coverImage, setCoverImage] = useState<CoverState | null>(null);
  const [encodeKey, setEncodeKey] = useState('');
  const [showEncodeKey, setShowEncodeKey] = useState(false);
  const [isEncoding, setIsEncoding] = useState(false);
  const [encodeError, setEncodeError] = useState<string | null>(null);
  const [encodedResult, setEncodedResult] = useState<{
    pngBlob: Blob;
    previewUrl: string;
    suggestedFilename: string;
    metrics: EncodeMetrics;
  } | null>(null);

  // Decode state
  const [stegoImage, setStegoImage] = useState<CoverState | null>(null);
  const [decodeKey, setDecodeKey] = useState('');
  const [showDecodeKey, setShowDecodeKey] = useState(false);
  const [isDecoding, setIsDecoding] = useState(false);
  const [decodeError, setDecodeError] = useState<string | null>(null);
  const [decodedResult, setDecodedResult] = useState<DecryptedPayload | null>(null);

  // Image load fallback tracking
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  const requiredPacketBytes = useMemo(() => {
    if (!inputFile) return null;
    return estimatePacketSizeBytes(inputFile.name, inputFile.sizeBytes);
  }, [inputFile]);

  const exceedsCapacity = useMemo(() => {
    if (requiredPacketBytes === null || !coverImage) return false;
    return requiredPacketBytes > coverImage.capacityBytes;
  }, [requiredPacketBytes, coverImage]);

  const capacityRatioPct = useMemo(() => {
    if (requiredPacketBytes === null || !coverImage || coverImage.capacityBytes === 0) return 0;
    return Math.min(100, Math.round((requiredPacketBytes / coverImage.capacityBytes) * 1000) / 10);
  }, [requiredPacketBytes, coverImage]);

  const canEncode =
    !isEncoding &&
    inputFile !== null &&
    coverImage !== null &&
    encodeKey.length > 0 &&
    !exceedsCapacity;

  const canDecode = !isDecoding && stegoImage !== null && decodeKey.length > 0;

  const processInputFile = async (file: File) => {
    setEncodeError(null);
    setEncodedResult(null);
    const buffer = await file.arrayBuffer();
    setInputFile({
      name: file.name,
      sizeBytes: buffer.byteLength,
      bytes: new Uint8Array(buffer),
    });
  };

  const handleInputFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await processInputFile(file);
  };

  const handleCreateQuickSecret = () => {
    const content = `StegoVault verification payload\nCreated: ${new Date().toISOString()}\nCipher: AES-256-GCM (PBKDF2WithHmacSHA256, 100,000 iterations)\n`;
    const bytes = new TextEncoder().encode(content);
    setEncodeError(null);
    setEncodedResult(null);
    setInputFile({
      name: 'vault_note.txt',
      sizeBytes: bytes.byteLength,
      bytes,
    });
  };

  const loadCoverFromUrl = async (url: string, name: string) => {
    setEncodeError(null);
    setEncodedResult(null);
    try {
      const img = await loadHtmlImage(url);
      setCoverImage({
        url,
        name,
        width: img.naturalWidth,
        height: img.naturalHeight,
        capacityBytes: calculateCapacityBytes(img.naturalWidth, img.naturalHeight),
      });
    } catch (err) {
      setEncodeError(err instanceof Error ? err.message : 'Unable to load cover image.');
    }
  };

  const processCoverFile = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      setEncodeError('Please choose a valid image file (image/*).');
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    await loadCoverFromUrl(objectUrl, file.name);
  };

  const handleCoverFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await processCoverFile(file);
  };

  const handleEncodeAndSave = async () => {
    if (!inputFile || !coverImage || !encodeKey) return;
    setIsEncoding(true);
    setEncodeError(null);
    try {
      const result = await embedPacketInImage(
        coverImage.url,
        inputFile.name,
        inputFile.bytes,
        encodeKey
      );
      const baseName = coverImage.name.replace(/\.[^.]+$/, '');
      const suggestedFilename = `stego_${baseName}.png`;
      setEncodedResult({
        ...result,
        suggestedFilename,
      });

      const downloadUrl = URL.createObjectURL(result.pngBlob);
      const a = document.createElement('a');
      a.href = downloadUrl;
      a.download = suggestedFilename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
    } catch (err) {
      setEncodeError(err instanceof Error ? err.message : 'Encoding failed.');
    } finally {
      setIsEncoding(false);
    }
  };

  const processStegoFile = async (file: File) => {
    setDecodeError(null);
    setDecodedResult(null);
    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await loadHtmlImage(objectUrl);
      setStegoImage({
        url: objectUrl,
        name: file.name,
        width: img.naturalWidth,
        height: img.naturalHeight,
        capacityBytes: calculateCapacityBytes(img.naturalWidth, img.naturalHeight),
      });
    } catch (err) {
      setDecodeError(err instanceof Error ? err.message : 'Unable to load PNG image.');
    }
  };

  const handleStegoFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await processStegoFile(file);
  };

  const handleUseLastEncodedPng = async () => {
    if (!encodedResult) return;
    setDecodeError(null);
    setDecodedResult(null);
    try {
      const img = await loadHtmlImage(encodedResult.previewUrl);
      setStegoImage({
        url: encodedResult.previewUrl,
        name: encodedResult.suggestedFilename,
        width: img.naturalWidth,
        height: img.naturalHeight,
        capacityBytes: calculateCapacityBytes(img.naturalWidth, img.naturalHeight),
      });
    } catch (err) {
      setDecodeError(err instanceof Error ? err.message : 'Unable to load generated stego PNG.');
    }
  };

  const handleDecodeAndRestore = async () => {
    if (!stegoImage || !decodeKey) return;
    setIsDecoding(true);
    setDecodeError(null);
    setDecodedResult(null);
    try {
      const payload = await extractAndDecryptFromPng(stegoImage.url, decodeKey);
      setDecodedResult(payload);
    } catch (err) {
      setDecodeError(err instanceof Error ? err.message : 'Failed to extract hidden file.');
    } finally {
      setIsDecoding(false);
    }
  };

  const handleDownloadRestoredFile = () => {
    if (!decodedResult) return;
    const blob = new Blob([decodedResult.data.buffer as ArrayBuffer], {
      type: 'application/octet-stream',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = decodedResult.filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-slate-200 pb-5">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900">
            Interactive Steganography Workbench
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Runs PBKDF2-HMAC-SHA256 (100k iterations), AES-256-GCM, and 3-bit RGB LSB locally in your browser — bit-compatible with the Android app.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Steganography Mode"
          className="inline-flex items-center gap-1 rounded-lg bg-slate-200/75 p-1 self-start sm:self-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'encode'}
            onClick={() => setActiveTab('encode')}
            className={`inline-flex items-center gap-2 rounded-md px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'encode'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Lock className="h-4 w-4" />
            <span>Encode</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'decode'}
            onClick={() => setActiveTab('decode')}
            className={`inline-flex items-center gap-2 rounded-md px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'decode'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <LockOpen className="h-4 w-4" />
            <span>Decode</span>
          </button>
        </div>
      </div>

      {activeTab === 'encode' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-5">
            {/* Step 1: Input File */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">1. Secret Input File</h3>
                  <p className="text-xs text-slate-600">Any MIME type is packed with its original filename.</p>
                </div>
                <button
                  type="button"
                  onClick={handleCreateQuickSecret}
                  className="text-xs font-medium text-[#0F4C5C] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Use sample note
                </button>
              </div>

              <label
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const file = e.dataTransfer.files?.[0];
                  if (file) void processInputFile(file);
                }}
                className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 py-4 text-sm font-medium text-slate-700 hover:border-[#0F4C5C] hover:bg-slate-100/70 transition-colors cursor-pointer"
              >
                <FileUp className="h-4 w-4 text-slate-500" />
                <span>{inputFile ? 'Replace input file (or drag & drop)' : 'Choose or drag & drop any file to hide'}</span>
                <input type="file" onChange={handleInputFileChange} className="sr-only" />
              </label>

              {inputFile && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-slate-600 border-t border-slate-100">
                  <span className="font-mono font-medium text-slate-900 truncate max-w-xs">
                    {inputFile.name}
                  </span>
                  <span className="font-mono tabular-nums">
                    Raw {formatBytes(inputFile.sizeBytes)} · Packet {formatBytes(requiredPacketBytes ?? 0)}
                  </span>
                </div>
              )}
            </section>

            {/* Step 2: Cover Image */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">2. Target Cover Image</h3>
                  <p className="text-xs text-slate-600">Capacity calculated as (width × height × 3) / 8 bytes.</p>
                </div>
                <div className="flex items-center gap-3">
                  {SAMPLE_COVERS.map((sample) => (
                    <button
                      key={sample.id}
                      type="button"
                      onClick={() => loadCoverFromUrl(sample.url, sample.filename)}
                      className="text-xs font-medium text-[#0F4C5C] hover:underline whitespace-nowrap cursor-pointer"
                    >
                      {sample.label}
                    </button>
                  ))}
                </div>
              </div>

              <label
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const file = e.dataTransfer.files?.[0];
                  if (file) void processCoverFile(file);
                }}
                className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 py-4 text-sm font-medium text-slate-700 hover:border-[#0F4C5C] hover:bg-slate-100/70 transition-colors cursor-pointer"
              >
                <ImageIcon className="h-4 w-4 text-slate-500" />
                <span>{coverImage ? 'Replace cover image (or drag & drop)' : 'Choose or drag & drop cover image (image/*)'}</span>
                <input type="file" accept="image/*" onChange={handleCoverFileChange} className="sr-only" />
              </label>

              {coverImage && (
                <div className="space-y-3 pt-1">
                  <div className="relative h-52 w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
                    {brokenImages[coverImage.url] ? (
                      <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-slate-500">
                        <ImageIcon className="h-6 w-6" />
                        <span className="text-xs font-medium">{coverImage.name}</span>
                      </div>
                    ) : (
                      <img
                        src={coverImage.url}
                        alt={`Cover preview for ${coverImage.name}`}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setBrokenImages((prev) => ({ ...prev, [coverImage.url]: true }))
                        }
                        className="h-full w-full object-cover"
                      />
                    )}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                    <span className="font-mono text-slate-900">{coverImage.name}</span>
                    <span className="font-mono tabular-nums">
                      {coverImage.width} × {coverImage.height} px · Max {formatBytes(coverImage.capacityBytes)}
                    </span>
                  </div>
                </div>
              )}
            </section>

            {/* Step 3: Personal Key & Action */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
              <div>
                <label
                  htmlFor="encode-personal-key"
                  className="block text-sm font-semibold text-slate-900"
                >
                  3. Personal Key
                </label>
                <div className="mt-2 relative">
                  <input
                    id="encode-personal-key"
                    type={showEncodeKey ? 'text' : 'password'}
                    value={encodeKey}
                    onChange={(e) => setEncodeKey(e.target.value)}
                    placeholder="Enter personal passphrase for AES-256 key derivation"
                    className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-3.5 pr-11 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0F4C5C] focus:outline-none focus:ring-2 focus:ring-[#0F4C5C]/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowEncodeKey((v) => !v)}
                    aria-label={showEncodeKey ? 'Hide personal key' : 'Show personal key'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 cursor-pointer"
                  >
                    {showEncodeKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {exceedsCapacity && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
                  <span>
                    Encrypted packet ({formatBytes(requiredPacketBytes ?? 0)}) exceeds cover image capacity ({formatBytes(coverImage?.capacityBytes ?? 0)}). Select a higher-resolution cover image or a smaller file.
                  </span>
                </div>
              )}

              {encodeError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
                  <span>{encodeError}</span>
                </div>
              )}

              <button
                type="button"
                disabled={!canEncode}
                onClick={handleEncodeAndSave}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#0F4C5C] px-4 py-3 text-sm font-medium text-white hover:bg-[#0B3A47] disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                {isEncoding ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Encrypting &amp; Embedding PNG...</span>
                  </>
                ) : (
                  <>
                    <Download className="h-4 w-4" />
                    <span>Encode &amp; Save PNG</span>
                  </>
                )}
              </button>
            </section>
          </div>

          {/* Right Column: Capacity Allocation & Output Verification */}
          <aside className="lg:col-span-5 space-y-5">
            <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">Capacity Allocation</h3>
                <span className="font-mono text-xs tabular-nums text-slate-600">
                  {coverImage && requiredPacketBytes !== null ? `${capacityRatioPct}% used` : 'Awaiting inputs'}
                </span>
              </div>

              <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className={`h-full transition-all duration-200 ${
                    exceedsCapacity ? 'bg-red-600' : 'bg-[#0F4C5C]'
                  }`}
                  style={{ width: `${coverImage && requiredPacketBytes !== null ? Math.max(2, capacityRatioPct) : 0}%` }}
                />
              </div>

              <dl className="divide-y divide-slate-100 text-xs">
                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-slate-600">Raw Input File</dt>
                  <dd className="font-mono tabular-nums text-slate-900">
                    {inputFile ? formatBytes(inputFile.sizeBytes) : '—'}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-slate-600">Packet + GCM Tag + Filename Overhead</dt>
                  <dd className="font-mono tabular-nums text-slate-900">
                    {inputFile && requiredPacketBytes !== null
                      ? formatBytes(requiredPacketBytes - inputFile.sizeBytes)
                      : '—'}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-slate-600 font-medium">Total Encrypted Packet</dt>
                  <dd className="font-mono tabular-nums font-semibold text-slate-900">
                    {requiredPacketBytes !== null ? formatBytes(requiredPacketBytes) : '—'}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-slate-600 font-medium">Cover Max Capacity (W×H×3/8)</dt>
                  <dd className="font-mono tabular-nums font-semibold text-slate-900">
                    {coverImage ? formatBytes(coverImage.capacityBytes) : '—'}
                  </dd>
                </div>
              </dl>
            </section>

            {encodedResult ? (
              <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
                <div className="flex items-center gap-2 text-emerald-700">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <h3 className="text-sm font-semibold">Lossless Stego PNG Ready</h3>
                </div>

                <div className="h-44 w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
                  <img
                    src={encodedResult.previewUrl}
                    alt="Encoded stego PNG preview"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                </div>

                <dl className="divide-y divide-slate-100 text-xs">
                  <div className="flex items-center justify-between py-2">
                    <dt className="text-slate-600">Output Filename</dt>
                    <dd className="font-mono text-slate-900 truncate max-w-[190px]">
                      {encodedResult.suggestedFilename}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between py-2">
                    <dt className="text-slate-600">Pixels Modified (RGB LSB)</dt>
                    <dd className="font-mono tabular-nums text-slate-900">
                      {encodedResult.metrics.pixelsModified.toLocaleString()} /{' '}
                      {encodedResult.metrics.totalPixels.toLocaleString()}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between py-2">
                    <dt className="text-slate-600">Salt (16B)</dt>
                    <dd className="font-mono text-[11px] text-slate-700 truncate max-w-[180px]">
                      {encodedResult.metrics.saltHex}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between py-2">
                    <dt className="text-slate-600">GCM IV (12B)</dt>
                    <dd className="font-mono text-[11px] text-slate-700">
                      {encodedResult.metrics.ivHex}
                    </dd>
                  </div>
                </dl>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const url = URL.createObjectURL(encodedResult.pngBlob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = encodedResult.suggestedFilename;
                      document.body.appendChild(a);
                      a.click();
                      a.remove();
                      setTimeout(() => URL.revokeObjectURL(url), 1000);
                    }}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0F4C5C] px-3 py-2 text-xs font-medium text-white hover:bg-[#0B3A47] transition-colors cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download PNG</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('decode');
                      void handleUseLastEncodedPng();
                    }}
                    className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    Send to Decode
                  </button>
                </div>
              </section>
            ) : (
              <section className="rounded-xl border border-slate-200 bg-white p-5">
                <h3 className="text-sm font-semibold text-slate-900">Output Verification</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                  Once encoded, your lossless PNG downloads automatically and appears here with the exact pixel count modified, 16-byte salt, and 12-byte GCM initialization vector.
                </p>
              </section>
            )}
          </aside>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-5">
            <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">1. Stego PNG Image</h3>
                  <p className="text-xs text-slate-600">
                    Select a PNG created by StegoVault Android or this workbench.
                  </p>
                </div>
                {encodedResult && (
                  <button
                    type="button"
                    onClick={handleUseLastEncodedPng}
                    className="text-xs font-medium text-[#0F4C5C] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Load last encoded PNG
                  </button>
                )}
              </div>

              <label
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const file = e.dataTransfer.files?.[0];
                  if (file) void processStegoFile(file);
                }}
                className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 py-4 text-sm font-medium text-slate-700 hover:border-[#0F4C5C] hover:bg-slate-100/70 transition-colors cursor-pointer"
              >
                <ImageIcon className="h-4 w-4 text-slate-500" />
                <span>{stegoImage ? 'Replace stego PNG' : 'Choose stego PNG (image/png)'}</span>
                <input
                  type="file"
                  accept="image/png"
                  onChange={handleStegoFileChange}
                  className="sr-only"
                />
              </label>

              {stegoImage && (
                <div className="space-y-3 pt-1">
                  <div className="h-52 w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
                    <img
                      src={stegoImage.url}
                      alt={`Stego PNG preview for ${stegoImage.name}`}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                    <span className="font-mono text-slate-900">{stegoImage.name}</span>
                    <span className="font-mono tabular-nums">
                      {stegoImage.width} × {stegoImage.height} px
                    </span>
                  </div>
                </div>
              )}
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
              <div>
                <label
                  htmlFor="decode-personal-key"
                  className="block text-sm font-semibold text-slate-900"
                >
                  2. Personal Key
                </label>
                <div className="mt-2 relative">
                  <input
                    id="decode-personal-key"
                    type={showDecodeKey ? 'text' : 'password'}
                    value={decodeKey}
                    onChange={(e) => setDecodeKey(e.target.value)}
                    placeholder="Enter the personal key used during encoding"
                    className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-3.5 pr-11 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0F4C5C] focus:outline-none focus:ring-2 focus:ring-[#0F4C5C]/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowDecodeKey((v) => !v)}
                    aria-label={showDecodeKey ? 'Hide personal key' : 'Show personal key'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 cursor-pointer"
                  >
                    {showDecodeKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {decodeError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
                  <span>{decodeError}</span>
                </div>
              )}

              <button
                type="button"
                disabled={!canDecode}
                onClick={handleDecodeAndRestore}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#0F4C5C] px-4 py-3 text-sm font-medium text-white hover:bg-[#0B3A47] disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                {isDecoding ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Extracting &amp; Decrypting...</span>
                  </>
                ) : (
                  <>
                    <LockOpen className="h-4 w-4" />
                    <span>Decode &amp; Extract File</span>
                  </>
                )}
              </button>
            </section>
          </div>

          <aside className="lg:col-span-5">
            {decodedResult ? (
              <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
                <div className="flex items-center gap-2 text-emerald-700">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <h3 className="text-sm font-semibold">Authenticated Payload Extracted</h3>
                </div>

                <dl className="divide-y divide-slate-100 text-xs">
                  <div className="flex items-center justify-between py-2.5">
                    <dt className="text-slate-600">Restored Filename</dt>
                    <dd className="font-mono font-semibold text-slate-900 truncate max-w-[200px]">
                      {decodedResult.filename}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between py-2.5">
                    <dt className="text-slate-600">Extracted Byte Size</dt>
                    <dd className="font-mono tabular-nums text-slate-900">
                      {formatBytes(decodedResult.data.byteLength)}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between py-2.5">
                    <dt className="text-slate-600">Magic Header</dt>
                    <dd className="font-mono text-emerald-700">STEG verified</dd>
                  </div>
                  <div className="flex items-center justify-between py-2.5">
                    <dt className="text-slate-600">AES-256-GCM Tag</dt>
                    <dd className="font-mono text-emerald-700">128-bit valid</dd>
                  </div>
                </dl>

                <button
                  type="button"
                  onClick={handleDownloadRestoredFile}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#0F4C5C] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#0B3A47] transition-colors cursor-pointer"
                >
                  <Download className="h-4 w-4" />
                  <span>Save {decodedResult.filename}</span>
                </button>
              </section>
            ) : (
              <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-2">
                <h3 className="text-sm font-semibold text-slate-900">Extraction Verification</h3>
                <p className="text-xs leading-relaxed text-slate-600">
                  Extraction validates the 32-byte outer header, verifies the 128-bit AES-GCM authentication tag, checks the 4-byte <span className="font-mono text-slate-800">STEG</span> magic signature, and restores the exact original filename before saving.
                </p>
              </section>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
