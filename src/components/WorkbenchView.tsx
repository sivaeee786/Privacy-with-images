import { ChangeEvent, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileArchive,
  FileText,
  FileUp,
  Image as ImageIcon,
  Loader2,
  Lock,
  LockOpen,
  MessageSquareText,
  Share2,
  ShieldCheck,
} from 'lucide-react';
import {
  calculateCapacityBytes,
  compressIfSmaller,
  DecryptedPayload,
  embedPacketInImage,
  EncodeMetrics,
  estimatePacketSizeBytes,
  extractAndDecryptFromPng,
  isImageFile,
  loadHtmlImage,
  PreparedPayload,
  shrinkImageToFit,
} from '../lib/stegoEngine';
import {
  buildZipBlob,
  extractFirstPngFromZip,
  isZipFile,
  looksLikeZipHeader,
} from '../lib/zipBuilder';
import alpineCoverUrl from '../assets/images/cover_alpine_lake_1795927657840.jpg';
import concreteCoverUrl from '../assets/images/cover_architectural_concrete_1795927657919.jpg';

interface CoverState {
  url: string;
  name: string;
  width: number;
  height: number;
  capacityBytes: number;
}

interface ImageResizeInfo {
  originalWidth: number;
  originalHeight: number;
  width: number;
  height: number;
}

interface InputFileState {
  originalName: string;
  originalBytes: Uint8Array;
  originalSizeBytes: number;
  originalPrepared: PreparedPayload;
  isImage: boolean;
  name: string;
  prepared: PreparedPayload;
  resizeInfo: ImageResizeInfo | null;
}

const SAMPLE_COVERS = [
  {
    id: 'alpine',
    label: 'Alpine Lake Photo',
    url: alpineCoverUrl,
    filename: 'alpine_lake.jpg',
  },
  {
    id: 'concrete',
    label: 'Architecture Photo',
    url: concreteCoverUrl,
    filename: 'concrete_pavilion.jpg',
  },
];

function formatReadableSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes.toLocaleString('en-US')} bytes`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

type DecodedPreviewKind = 'image' | 'text' | 'audio' | 'video' | 'pdf' | 'binary';

function detectMimeAndKind(filename: string, bytes: Uint8Array): {
  kind: DecodedPreviewKind;
  mimeType: string;
  textContent?: string;
} {
  const ext = filename.split('.').pop()?.toLowerCase() ?? '';
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'].includes(ext)) {
    const mime = ext === 'jpg' ? 'image/jpeg' : `image/${ext}`;
    return { kind: 'image', mimeType: mime };
  }
  if (['mp3', 'wav', 'ogg', 'm4a', 'aac'].includes(ext)) {
    return { kind: 'audio', mimeType: ext === 'mp3' ? 'audio/mpeg' : `audio/${ext}` };
  }
  if (['mp4', 'webm', 'mov'].includes(ext)) {
    return { kind: 'video', mimeType: ext === 'mov' ? 'video/quicktime' : `video/${ext}` };
  }
  if (ext === 'pdf') {
    return { kind: 'pdf', mimeType: 'application/pdf' };
  }

  // Try safe printable UTF-8 text preview
  const sampleLimit = Math.min(bytes.byteLength, 16384);
  let hasNul = false;
  for (let i = 0; i < sampleLimit; i++) {
    if (bytes[i] === 0) {
      hasNul = true;
      break;
    }
  }
  if (!hasNul) {
    try {
      const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes.slice(0, sampleLimit));
      let controlCount = 0;
      for (let i = 0; i < decoded.length; i++) {
        const code = decoded.charCodeAt(i);
        if (code < 32 && code !== 9 && code !== 10 && code !== 13) {
          controlCount++;
        }
      }
      if (controlCount <= decoded.length * 0.05) {
        const textContent = bytes.byteLength > sampleLimit ? `${decoded}\n...` : decoded;
        return { kind: 'text', mimeType: 'text/plain', textContent };
      }
    } catch {
      // Not valid UTF-8 text; fall through to binary
    }
  }

  return { kind: 'binary', mimeType: 'application/octet-stream' };
}

export function WorkbenchView() {
  const [activeTab, setActiveTab] = useState<'encode' | 'decode'>('encode');
  const [inputMode, setInputMode] = useState<'file' | 'message'>('file');
  const [secretMessage, setSecretMessage] = useState('');
  const [copiedDecodedText, setCopiedDecodedText] = useState(false);

  // Hide file state
  const [pickedFile, setPickedFile] = useState<InputFileState | null>(null);
  const [messagePayload, setMessagePayload] = useState<InputFileState | null>(null);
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

  // Extract file state
  const [stegoImage, setStegoImage] = useState<CoverState | null>(null);
  const [decodeKey, setDecodeKey] = useState('');
  const [showDecodeKey, setShowDecodeKey] = useState(false);
  const [isDecoding, setIsDecoding] = useState(false);
  const [decodeError, setDecodeError] = useState<string | null>(null);
  const [decodedResult, setDecodedResult] = useState<DecryptedPayload | null>(null);

  const [isOptimizingImage, setIsOptimizingImage] = useState(false);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [shareNote, setShareNote] = useState<string | null>(null);
  const [showEncodeDoneModal, setShowEncodeDoneModal] = useState(false);

  useEffect(() => {
    setShareNote(null);
  }, [encodedResult]);

  const triggerBlobDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const buildSafeZipForEncoded = async (): Promise<{ zipBlob: Blob; zipFilename: string } | null> => {
    if (!encodedResult) return null;
    const pngBytes = new Uint8Array(await encodedResult.pngBlob.arrayBuffer());
    const baseName = encodedResult.suggestedFilename.replace(/\.[^.]+$/, '') || 'stego_image';
    const zipFilename = `${baseName}.zip`;
    const zipBlob = buildZipBlob([{ path: encodedResult.suggestedFilename, content: pngBytes }]);
    return { zipBlob, zipFilename };
  };

  const handleShareEncodedAsFile = async () => {
    if (!encodedResult) return;
    setShareNote(null);

    try {
      const zipped = await buildSafeZipForEncoded();
      if (zipped && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        const zipFile = new File([zipped.zipBlob], zipped.zipFilename, {
          type: 'application/zip',
        });
        if (navigator.canShare?.({ files: [zipFile] })) {
          await navigator.share({
            files: [zipFile],
            title: zipped.zipFilename,
          });
          return;
        }

        const rawFile = new File([encodedResult.pngBlob], encodedResult.suggestedFilename, {
          type: 'application/octet-stream',
        });
        if (navigator.canShare?.({ files: [rawFile] })) {
          await navigator.share({
            files: [rawFile],
            title: encodedResult.suggestedFilename,
          });
          return;
        }
      }

      if (zipped) {
        triggerBlobDownload(zipped.zipBlob, zipped.zipFilename);
        setShareNote(
          `Downloaded ${zipped.zipFilename}. In WhatsApp, attach it using the paperclip icon and choose Document so it is never compressed.`
        );
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      setShareNote('Could not open the share menu. Try downloading the Safe ZIP instead.');
    }
  };

  const handleDownloadSafeZip = async () => {
    setShareNote(null);
    const zipped = await buildSafeZipForEncoded();
    if (!zipped) return;
    triggerBlobDownload(zipped.zipBlob, zipped.zipFilename);
    setShareNote(
      `Saved ${zipped.zipFilename}. Attach it in WhatsApp as a Document to keep every hidden detail intact.`
    );
  };

  const inputFile = inputMode === 'file' ? pickedFile : messagePayload;

  const requiredPacketBytes = useMemo(() => {
    if (!inputFile) return null;
    return estimatePacketSizeBytes(inputFile.name, inputFile.prepared.bytes.byteLength);
  }, [inputFile]);

  const compressionSavedPct = useMemo(() => {
    if (!inputFile || inputFile.originalSizeBytes === 0) return 0;
    const effectiveSize = inputFile.prepared.bytes.byteLength;
    if (effectiveSize >= inputFile.originalSizeBytes) return 0;
    return Math.round(
      ((inputFile.originalSizeBytes - effectiveSize) / inputFile.originalSizeBytes) * 100
    );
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
    !isOptimizingImage &&
    inputFile !== null &&
    coverImage !== null &&
    encodeKey.length > 0 &&
    !exceedsCapacity;

  const canDecode = !isDecoding && stegoImage !== null && decodeKey.length > 0;

  const fitInputToCoverCapacity = async (
    candidate: InputFileState,
    cover: CoverState | null
  ): Promise<InputFileState> => {
    if (!candidate.isImage || !cover) {
      return {
        ...candidate,
        name: candidate.originalName,
        prepared: candidate.originalPrepared,
        resizeInfo: null,
      };
    }

    const rawNeeded = estimatePacketSizeBytes(
      candidate.originalName,
      candidate.originalPrepared.bytes.byteLength
    );
    if (rawNeeded <= cover.capacityBytes) {
      return {
        ...candidate,
        name: candidate.originalName,
        prepared: candidate.originalPrepared,
        resizeInfo: null,
      };
    }

    setIsOptimizingImage(true);
    try {
      const shrunk = await shrinkImageToFit(
        candidate.originalBytes,
        candidate.originalName,
        cover.capacityBytes
      );
      if (shrunk && shrunk.bytes.byteLength < candidate.originalPrepared.bytes.byteLength) {
        return {
          ...candidate,
          name: shrunk.filename,
          prepared: { bytes: shrunk.bytes, isCompressed: false },
          resizeInfo: {
            originalWidth: shrunk.originalWidth,
            originalHeight: shrunk.originalHeight,
            width: shrunk.width,
            height: shrunk.height,
          },
        };
      }
      return candidate;
    } finally {
      setIsOptimizingImage(false);
    }
  };

  const processInputFile = async (file: File) => {
    setEncodeError(null);
    setEncodedResult(null);
    const buffer = await file.arrayBuffer();
    const rawBytes = new Uint8Array(buffer);
    const imageFlag = isImageFile(file.name, file.type);
    const prepared = imageFlag
      ? { bytes: rawBytes, isCompressed: false }
      : await compressIfSmaller(rawBytes);

    const baseState: InputFileState = {
      originalName: file.name,
      originalBytes: rawBytes,
      originalSizeBytes: buffer.byteLength,
      originalPrepared: prepared,
      isImage: imageFlag,
      name: file.name,
      prepared,
      resizeInfo: null,
    };

    const fitted = await fitInputToCoverCapacity(baseState, coverImage);
    setPickedFile(fitted);
  };

  const handleInputFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await processInputFile(file);
  };

  const handleSecretMessageChange = async (text: string) => {
    setSecretMessage(text);
    setEncodeError(null);
    setEncodedResult(null);
    if (text.length === 0) {
      setMessagePayload(null);
      return;
    }
    const rawBytes = new TextEncoder().encode(text);
    const prepared = await compressIfSmaller(rawBytes);
    setMessagePayload({
      originalName: 'secret_message.txt',
      originalBytes: rawBytes,
      originalSizeBytes: rawBytes.byteLength,
      originalPrepared: prepared,
      isImage: false,
      name: 'secret_message.txt',
      prepared,
      resizeInfo: null,
    });
  };

  const handleCreateQuickSecret = async () => {
    const content = `Private note created on ${new Date().toLocaleString()}.\nOnly someone with your personal password can unlock and read this message.\n`;
    setInputMode('message');
    await handleSecretMessageChange(content);
  };

  const loadCoverFromUrl = async (url: string, name: string) => {
    setEncodeError(null);
    setEncodedResult(null);
    try {
      const img = await loadHtmlImage(url);
      const nextCover: CoverState = {
        url,
        name,
        width: img.naturalWidth,
        height: img.naturalHeight,
        capacityBytes: calculateCapacityBytes(img.naturalWidth, img.naturalHeight),
      };
      setCoverImage(nextCover);
      if (pickedFile) {
        const fitted = await fitInputToCoverCapacity(pickedFile, nextCover);
        setPickedFile(fitted);
      }
    } catch (err) {
      setEncodeError(err instanceof Error ? err.message : 'Unable to open that photo.');
    }
  };

  const processCoverFile = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      setEncodeError('Please choose a valid photo or image file.');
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
    setShowEncodeDoneModal(false);
    try {
      const result = await embedPacketInImage(
        coverImage.url,
        inputFile.name,
        inputFile.prepared,
        encodeKey
      );
      const baseName = coverImage.name.replace(/\.[^.]+$/, '');
      const suggestedFilename = `locked_${baseName}.png`;
      setEncodedResult({
        ...result,
        suggestedFilename,
      });
      setShowEncodeDoneModal(true);

      const downloadUrl = URL.createObjectURL(result.pngBlob);
      const a = document.createElement('a');
      a.href = downloadUrl;
      a.download = suggestedFilename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
    } catch (err) {
      setEncodeError(err instanceof Error ? err.message : 'Could not hide the file inside this photo.');
    } finally {
      setIsEncoding(false);
    }
  };

  const processStegoFile = async (file: File) => {
    setDecodeError(null);
    setDecodedResult(null);
    try {
      let imageBlob: Blob = file;
      let displayName = file.name;

      const bytes = new Uint8Array(await file.arrayBuffer());
      if (isZipFile(file) || looksLikeZipHeader(bytes)) {
        const extracted = await extractFirstPngFromZip(bytes);
        imageBlob = new Blob([extracted.bytes.slice().buffer as ArrayBuffer], {
          type: 'image/png',
        });
        displayName = extracted.filename;
      }

      const objectUrl = URL.createObjectURL(imageBlob);
      const img = await loadHtmlImage(objectUrl);
      setStegoImage({
        url: objectUrl,
        name: displayName,
        width: img.naturalWidth,
        height: img.naturalHeight,
        capacityBytes: calculateCapacityBytes(img.naturalWidth, img.naturalHeight),
      });
    } catch (err) {
      setDecodeError(err instanceof Error ? err.message : 'Unable to open that PNG or ZIP file.');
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
      setDecodeError(err instanceof Error ? err.message : 'Unable to open the image.');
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
      setDecodeError(err instanceof Error ? err.message : 'Could not unlock a hidden file from this image.');
    } finally {
      setIsDecoding(false);
    }
  };

  const decodedPreview = useMemo(() => {
    if (!decodedResult) return null;
    const detected = detectMimeAndKind(decodedResult.filename, decodedResult.data);
    const blob = new Blob([decodedResult.data.buffer as ArrayBuffer], {
      type: detected.mimeType,
    });
    const url = URL.createObjectURL(blob);
    return { ...detected, url };
  }, [decodedResult]);

  useEffect(() => {
    return () => {
      if (decodedPreview?.url) {
        URL.revokeObjectURL(decodedPreview.url);
      }
    };
  }, [decodedPreview]);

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
            Hide or Extract Secret Files
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Lock any file inside an ordinary photo using your personal password.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Choose mode"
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
            <span>Hide File</span>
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
            <span>Extract File</span>
          </button>
        </div>
      </div>

      <div className="flex items-center gap-3.5 rounded-xl bg-gradient-to-r from-[#0F4C5C] via-[#135A6B] to-[#0B3A47] px-5 py-3.5 text-white shadow-sm">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-emerald-300/30 bg-emerald-400/15 text-emerald-300">
          <ShieldCheck className="h-5 w-5" />
        </div>
        <p className="text-sm sm:text-base font-semibold tracking-tight leading-snug">
          Everything runs privately on your device—
          <span className="text-emerald-200">nothing is ever uploaded.</span>
        </p>
      </div>

      {activeTab === 'encode' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-5">
            {/* Step 1: Choose File or Secret Message */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">
                    1. Choose what to hide
                  </h3>
                  <p className="text-xs text-slate-600">
                    Upload any file or type a private message directly.
                  </p>
                </div>

                <div
                  role="tablist"
                  aria-label="What to hide"
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={inputMode === 'file'}
                    onClick={() => {
                      setInputMode('file');
                      setEncodeError(null);
                      setEncodedResult(null);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      inputMode === 'file'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <FileUp className="h-3.5 w-3.5" />
                    <span>File</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={inputMode === 'message'}
                    onClick={() => {
                      setInputMode('message');
                      setEncodeError(null);
                      setEncodedResult(null);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      inputMode === 'message'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <MessageSquareText className="h-3.5 w-3.5" />
                    <span>Secret Message</span>
                  </button>
                </div>
              </div>

              {inputMode === 'file' ? (
                <>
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
                    <span>
                      {pickedFile ? 'Change file (or drag & drop)' : 'Choose or drag & drop any file'}
                    </span>
                    <input type="file" onChange={handleInputFileChange} className="sr-only" />
                  </label>

                  {isOptimizingImage && (
                    <div className="flex items-center gap-2 text-xs text-[#0F4C5C]">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Resizing photo to fit inside the cover photo...</span>
                    </div>
                  )}
                </>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="secret-message-input"
                      className="text-xs font-medium text-slate-700"
                    >
                      Your private message
                    </label>
                    <button
                      type="button"
                      onClick={() => void handleCreateQuickSecret()}
                      className="text-xs font-medium text-[#0F4C5C] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Insert sample message
                    </button>
                  </div>
                  <textarea
                    id="secret-message-input"
                    rows={4}
                    value={secretMessage}
                    onChange={(e) => void handleSecretMessageChange(e.target.value)}
                    placeholder="Write or paste the secret message you want to hide inside your photo..."
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0F4C5C] focus:outline-none focus:ring-2 focus:ring-[#0F4C5C]/20"
                  />
                </div>
              )}

              {inputFile && (
                <div className="space-y-1.5 pt-1 text-xs text-slate-600 border-t border-slate-100">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-medium text-slate-900 truncate max-w-xs">
                      {inputMode === 'message'
                        ? `Secret Message (${secretMessage.length.toLocaleString('en-US')} characters)`
                        : inputFile.name}
                    </span>
                    <span className="font-mono tabular-nums">
                      {inputFile.resizeInfo || inputFile.prepared.isCompressed
                        ? `${formatReadableSize(inputFile.originalSizeBytes)} → ${formatReadableSize(inputFile.prepared.bytes.byteLength)} (${compressionSavedPct}% smaller)`
                        : `Size: ${formatReadableSize(inputFile.originalSizeBytes)}`}
                    </span>
                  </div>
                  {inputFile.resizeInfo && (
                    <p className="text-[11px] text-emerald-700">
                      Auto-resized from {inputFile.resizeInfo.originalWidth}×{inputFile.resizeInfo.originalHeight} to {inputFile.resizeInfo.width}×{inputFile.resizeInfo.height} so it fits cleanly inside your cover photo.
                    </p>
                  )}
                </div>
              )}
            </section>

            {/* Step 2: Choose Photo */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">2. Choose a cover photo</h3>
                  <p className="text-xs text-slate-600">
                    Larger, sharper photos can hold larger hidden files.
                  </p>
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
                <span>{coverImage ? 'Change cover photo (or drag & drop)' : 'Choose or drag & drop a photo'}</span>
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
                      {coverImage.width} × {coverImage.height} · Holds up to {formatReadableSize(coverImage.capacityBytes)}
                    </span>
                  </div>
                </div>
              )}
            </section>

            {/* Step 3: Password & Save */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
              <div>
                <label
                  htmlFor="encode-personal-key"
                  className="block text-sm font-semibold text-slate-900"
                >
                  3. Set a personal password
                </label>
                <div className="mt-2 relative">
                  <input
                    id="encode-personal-key"
                    type={showEncodeKey ? 'text' : 'password'}
                    value={encodeKey}
                    onChange={(e) => setEncodeKey(e.target.value)}
                    placeholder="Enter a password to lock your hidden file"
                    className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-3.5 pr-11 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0F4C5C] focus:outline-none focus:ring-2 focus:ring-[#0F4C5C]/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowEncodeKey((v) => !v)}
                    aria-label={showEncodeKey ? 'Hide password' : 'Show password'}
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
                    This file ({formatReadableSize(requiredPacketBytes ?? 0)}) is too large for the chosen photo ({formatReadableSize(coverImage?.capacityBytes ?? 0)} max). Please pick a larger photo or a smaller file.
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
                    <span>Locking &amp; Saving Image...</span>
                  </>
                ) : (
                  <>
                    <Download className="h-4 w-4" />
                    <span>Hide File &amp; Download Image</span>
                  </>
                )}
              </button>

              {encodedResult && (
                <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
                  <div className="flex items-start gap-2.5 text-emerald-900">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
                    <div className="text-xs leading-relaxed">
                      <p className="font-semibold">Encoding Done — Saved {encodedResult.suggestedFilename}</p>
                      <p className="text-emerald-800">
                        Always send it as a file or document so WhatsApp doesn&apos;t shrink your photo.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleShareEncodedAsFile()}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0F4C5C] px-3 py-2 text-xs font-medium text-white hover:bg-[#0B3A47] transition-colors cursor-pointer"
                    >
                      <Share2 className="h-3.5 w-3.5" />
                      <span>Share to WhatsApp (as File)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDownloadSafeZip()}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 py-2 text-xs font-medium text-emerald-900 hover:bg-emerald-50 transition-colors cursor-pointer"
                    >
                      <FileArchive className="h-3.5 w-3.5" />
                      <span>Safe ZIP</span>
                    </button>
                  </div>
                  {shareNote && (
                    <p className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-[11px] leading-relaxed text-teal-900">
                      {shareNote}
                    </p>
                  )}
                </div>
              )}
            </section>
          </div>

          {/* Right Column: Space Summary & Result */}
          <aside className="lg:col-span-5 space-y-5">
            <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">Photo Space</h3>
                <span className="font-mono text-xs tabular-nums text-slate-600">
                  {coverImage && requiredPacketBytes !== null ? `${capacityRatioPct}% used` : 'Waiting for file & photo'}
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
                  <dt className="text-slate-600">Original File Size</dt>
                  <dd className="font-mono tabular-nums text-slate-900">
                    {inputFile ? formatReadableSize(inputFile.originalSizeBytes) : '—'}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-slate-600">Size After Shrinking</dt>
                  <dd className="font-mono tabular-nums text-slate-900">
                    {inputFile
                      ? inputFile.resizeInfo || inputFile.prepared.isCompressed
                        ? `${formatReadableSize(inputFile.prepared.bytes.byteLength)} (${compressionSavedPct}% saved)`
                        : `${formatReadableSize(inputFile.prepared.bytes.byteLength)}`
                      : '—'}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-slate-600 font-medium">Space Needed in Photo</dt>
                  <dd className="font-mono tabular-nums font-semibold text-slate-900">
                    {requiredPacketBytes !== null ? formatReadableSize(requiredPacketBytes) : '—'}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-slate-600 font-medium">Space Available in Photo</dt>
                  <dd className="font-mono tabular-nums font-semibold text-slate-900">
                    {coverImage ? formatReadableSize(coverImage.capacityBytes) : '—'}
                  </dd>
                </div>
              </dl>
            </section>

            {encodedResult && (
              <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
                <div className="flex items-center gap-2 text-emerald-700">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <h3 className="text-sm font-semibold">Your Hidden Image is Ready</h3>
                </div>

                <div className="h-44 w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
                  <img
                    src={encodedResult.previewUrl}
                    alt="Created image containing hidden file"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                </div>

                <dl className="divide-y divide-slate-100 text-xs">
                  <div className="flex items-center justify-between py-2">
                    <dt className="text-slate-600">Saved Image Name</dt>
                    <dd className="font-mono text-slate-900 truncate max-w-[190px]">
                      {encodedResult.suggestedFilename}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between py-2">
                    <dt className="text-slate-600">Password Protection</dt>
                    <dd className="text-emerald-700 font-medium">Locked &amp; Verified</dd>
                  </div>
                </dl>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => triggerBlobDownload(encodedResult.pngBlob, encodedResult.suggestedFilename)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0F4C5C] px-3 py-2 text-xs font-medium text-white hover:bg-[#0B3A47] transition-colors cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download Again</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('decode');
                      void handleUseLastEncodedPng();
                    }}
                    className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    Test Extracting It
                  </button>
                </div>

                <div className="pt-2 border-t border-slate-100 space-y-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleShareEncodedAsFile()}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-900 hover:bg-emerald-100 transition-colors cursor-pointer"
                    >
                      <Share2 className="h-3.5 w-3.5" />
                      <span>Share as File (WhatsApp)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDownloadSafeZip()}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <FileArchive className="h-3.5 w-3.5" />
                      <span>Safe ZIP</span>
                    </button>
                  </div>
                  <p className="text-[11px] leading-relaxed text-slate-600">
                    Shares as a file so WhatsApp and other apps won&apos;t shrink your photo.
                  </p>
                  {shareNote && (
                    <p className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-[11px] leading-relaxed text-teal-900">
                      {shareNote}
                    </p>
                  )}
                </div>
              </section>
            )}

            <section className="rounded-xl border border-amber-300 bg-amber-50 p-5 shadow-sm">
              <div className="flex items-start gap-3.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-amber-300 bg-amber-100 text-amber-700">
                  <AlertTriangle className="h-4 w-4" />
                </div>
                <div className="space-y-1.5">
                  <h3 className="text-sm font-semibold text-amber-950">Important Sharing Tip</h3>
                  <p className="text-xs leading-relaxed text-amber-900">
                    Your image downloads automatically as a PNG file. When sending it to someone,{' '}
                    <span className="font-semibold underline decoration-amber-400 underline-offset-2">
                      always send it as an original file or document
                    </span>
                    —messaging apps that shrink photos will erase the hidden file.
                  </p>
                </div>
              </div>
            </section>
          </aside>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-5">
            <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">
                    1. Choose an image or Safe ZIP
                  </h3>
                  <p className="text-xs text-slate-600">
                    Select the PNG image you saved, or the Safe ZIP received on WhatsApp.
                  </p>
                </div>
                {encodedResult && (
                  <button
                    type="button"
                    onClick={handleUseLastEncodedPng}
                    className="text-xs font-medium text-[#0F4C5C] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Use image I just created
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
                <span>
                  {stegoImage
                    ? 'Change PNG or ZIP (or drag & drop)'
                    : 'Choose or drag & drop PNG or ZIP'}
                </span>
                <input
                  type="file"
                  accept="image/png,.zip,application/zip,application/x-zip-compressed"
                  onChange={handleStegoFileChange}
                  className="sr-only"
                />
              </label>

              {stegoImage && (
                <div className="space-y-3 pt-1">
                  <div className="h-52 w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
                    <img
                      src={stegoImage.url}
                      alt={`Selected image preview for ${stegoImage.name}`}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                    <span className="font-mono text-slate-900">{stegoImage.name}</span>
                    <span className="font-mono tabular-nums">
                      {stegoImage.width} × {stegoImage.height}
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
                  2. Enter the personal password
                </label>
                <div className="mt-2 relative">
                  <input
                    id="decode-personal-key"
                    type={showDecodeKey ? 'text' : 'password'}
                    value={decodeKey}
                    onChange={(e) => setDecodeKey(e.target.value)}
                    placeholder="Enter the password used to lock this image"
                    className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-3.5 pr-11 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0F4C5C] focus:outline-none focus:ring-2 focus:ring-[#0F4C5C]/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowDecodeKey((v) => !v)}
                    aria-label={showDecodeKey ? 'Hide password' : 'Show password'}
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
                    <span>Unlocking &amp; Extracting...</span>
                  </>
                ) : (
                  <>
                    <LockOpen className="h-4 w-4" />
                    <span>Unlock &amp; Extract File</span>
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
                  <h3 className="text-sm font-semibold">Hidden File Unlocked</h3>
                </div>

                <dl className="divide-y divide-slate-100 text-xs">
                  <div className="flex items-center justify-between py-2.5">
                    <dt className="text-slate-600">Original File Name</dt>
                    <dd className="font-mono font-semibold text-slate-900 truncate max-w-[200px]">
                      {decodedResult.filename}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between py-2.5">
                    <dt className="text-slate-600">File Size</dt>
                    <dd className="font-mono tabular-nums text-slate-900">
                      {formatReadableSize(decodedResult.data.byteLength)}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between py-2.5">
                    <dt className="text-slate-600">Status</dt>
                    <dd className="text-emerald-700 font-medium">Verified &amp; Ready</dd>
                  </div>
                </dl>

                {decodedPreview && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs font-medium text-slate-700">Preview</div>
                      {decodedPreview.kind === 'text' && decodedPreview.textContent && (
                        <button
                          type="button"
                          onClick={async () => {
                            const fullText = new TextDecoder().decode(decodedResult.data);
                            await navigator.clipboard.writeText(fullText);
                            setCopiedDecodedText(true);
                            setTimeout(() => setCopiedDecodedText(false), 1800);
                          }}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                        >
                          {copiedDecodedText ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              <span>Copy Text</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                    {decodedPreview.kind === 'image' && (
                      <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                        <img
                          src={decodedPreview.url}
                          alt={`Preview of ${decodedResult.filename}`}
                          referrerPolicy="no-referrer"
                          className="max-h-64 w-full object-contain"
                        />
                      </div>
                    )}
                    {decodedPreview.kind === 'text' && (
                      <pre className="max-h-60 overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs leading-relaxed text-slate-800 whitespace-pre-wrap break-words">
                        {decodedPreview.textContent}
                      </pre>
                    )}
                    {decodedPreview.kind === 'audio' && (
                      <audio controls src={decodedPreview.url} className="w-full" />
                    )}
                    {decodedPreview.kind === 'video' && (
                      <video
                        controls
                        src={decodedPreview.url}
                        className="max-h-64 w-full rounded-lg border border-slate-200 bg-black"
                      />
                    )}
                    {decodedPreview.kind === 'pdf' && (
                      <iframe
                        src={decodedPreview.url}
                        title={`Preview of ${decodedResult.filename}`}
                        className="h-64 w-full rounded-lg border border-slate-200 bg-slate-50"
                      />
                    )}
                    {decodedPreview.kind === 'binary' && (
                      <div className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs text-slate-600">
                        <FileText className="h-4 w-4 shrink-0 text-slate-400" />
                        <span>
                          This file type cannot be previewed directly. Click below to download it.
                        </span>
                      </div>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleDownloadRestoredFile}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#0F4C5C] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#0B3A47] transition-colors cursor-pointer"
                >
                  <Download className="h-4 w-4" />
                  <span>Download {decodedResult.filename}</span>
                </button>
              </section>
            ) : (
              <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-2">
                <h3 className="text-sm font-semibold text-slate-900">Unlocking Your File</h3>
                <p className="text-xs leading-relaxed text-slate-600">
                  Enter the same password used when hiding the file. Your original file and file name will be restored automatically for you to save.
                </p>
              </section>
            )}
          </aside>
        </div>
      )}

      {showEncodeDoneModal && encodedResult && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="encoding-done-title"
          onClick={() => setShowEncodeDoneModal(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <h3 id="encoding-done-title" className="text-base font-semibold text-slate-900">
                  Encoding Done
                </h3>
                <p className="text-xs leading-relaxed text-slate-600">
                  Saved <span className="font-mono text-slate-900">{encodedResult.suggestedFilename}</span>. When sending on WhatsApp, always share it as a file or document (or Safe ZIP) so it isn&apos;t compressed.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => void handleDownloadSafeZip()}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 transition-colors cursor-pointer"
              >
                <FileArchive className="h-3.5 w-3.5" />
                <span>Safe ZIP</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowEncodeDoneModal(false);
                  void handleShareEncodedAsFile();
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0F4C5C] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#0B3A47] transition-colors cursor-pointer"
              >
                <Share2 className="h-3.5 w-3.5" />
                <span>Share to WhatsApp</span>
              </button>
              <button
                type="button"
                onClick={() => setShowEncodeDoneModal(false)}
                className="inline-flex items-center justify-center rounded-lg px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
