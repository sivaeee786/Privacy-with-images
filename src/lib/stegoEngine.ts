/**
 * Bit-for-bit compatible WebCrypto + HTML5 Canvas implementation of:
 * - StegoCrypto.kt (zlib pre-compression if smaller, PBKDF2WithHmacSHA256 100k iterations, AES-256-GCM 12-byte IV, 128-bit tag)
 * - LsbSteganography.kt (3 bits/pixel RGB LSB sequential embedding, Alpha untouched, lossless PNG)
 */

export const SALT_BYTES = 16;
export const IV_BYTES = 12;
export const HEADER_BYTES = SALT_BYTES + IV_BYTES + 4; // 32 bytes
export const GCM_TAG_BYTES = 16;
export const PBKDF2_ITERATIONS = 100_000;
const MAGIC_RAW = new Uint8Array([0x53, 0x54, 0x45, 0x47]);        // "STEG"
const MAGIC_COMPRESSED = new Uint8Array([0x53, 0x54, 0x47, 0x5a]); // "STGZ"

export interface PreparedPayload {
  bytes: Uint8Array;
  isCompressed: boolean;
}

export interface DecryptedPayload {
  filename: string;
  data: Uint8Array;
  wasCompressed: boolean;
}

export interface EncodeMetrics {
  packetSizeBytes: number;
  capacityBytes: number;
  bitsUsed: number;
  pixelsModified: number;
  totalPixels: number;
  saltHex: string;
  ivHex: string;
  wasCompressed: boolean;
}

export function calculateCapacityBytes(width: number, height: number): number {
  if (width <= 0 || height <= 0) return 0;
  return Math.floor((width * height * 3) / 8);
}

export function estimatePacketSizeBytes(filename: string, payloadSizeBytes: number): number {
  const filenameBytes = new TextEncoder().encode(filename || 'hidden_file').length;
  const plaintextSize = 4 + 2 + filenameBytes + 4 + payloadSizeBytes;
  const ciphertextSize = plaintextSize + GCM_TAG_BYTES;
  return HEADER_BYTES + ciphertextSize;
}

/**
 * Compresses fileBytes using standard zlib DEFLATE (RFC 1950) only when it strictly reduces size.
 */
export async function compressIfSmaller(fileBytes: Uint8Array): Promise<PreparedPayload> {
  if (fileBytes.byteLength === 0 || typeof CompressionStream === 'undefined') {
    return { bytes: fileBytes, isCompressed: false };
  }

  try {
    const cs = new CompressionStream('deflate');
    const writer = cs.writable.getWriter();
    const copy = new Uint8Array(fileBytes);
    const writePromise = writer.write(copy).then(() => writer.close());
    const [compressedBuffer] = await Promise.all([
      new Response(cs.readable).arrayBuffer(),
      writePromise,
    ]);
    const compressed = new Uint8Array(compressedBuffer);
    if (compressed.byteLength < fileBytes.byteLength) {
      return { bytes: compressed, isCompressed: true };
    }
    return { bytes: fileBytes, isCompressed: false };
  } catch {
    return { bytes: fileBytes, isCompressed: false };
  }
}

async function decompressZlib(compressedBytes: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Browser does not support DecompressionStream for compressed payloads.');
  }
  try {
    const ds = new DecompressionStream('deflate');
    const writer = ds.writable.getWriter();
    const copy = new Uint8Array(compressedBytes);
    const writePromise = writer.write(copy).then(() => writer.close());
    const [decompressedBuffer] = await Promise.all([
      new Response(ds.readable).arrayBuffer(),
      writePromise,
    ]);
    return new Uint8Array(decompressedBuffer);
  } catch {
    throw new Error('Could not restore the hidden file because the image data appears damaged.');
  }
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function deriveAesGcmKey(personalKey: string, salt: Uint8Array, usage: KeyUsage[]): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(personalKey),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt.buffer.slice(salt.byteOffset, salt.byteOffset + salt.byteLength) as ArrayBuffer,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    usage
  );
}

export async function encryptPreparedPayload(
  filename: string,
  prepared: PreparedPayload,
  personalKey: string
): Promise<{ packet: Uint8Array; saltHex: string; ivHex: string; wasCompressed: boolean }> {
  if (!personalKey) {
    throw new Error('Please enter a password.');
  }

  const encoder = new TextEncoder();
  const cleanName = filename.trim() || 'hidden_file';
  const filenameBytes = encoder.encode(cleanName);
  if (filenameBytes.length > 0xffff) {
    throw new Error('This file name is too long. Please rename the file and try again.');
  }

  const magic = prepared.isCompressed ? MAGIC_COMPRESSED : MAGIC_RAW;
  const payloadBytes = prepared.bytes;

  // Pack plaintext: [4B magic "STEG"/"STGZ"] + [2B filename length] + [UTF-8 filename] + [4B payload size] + [payload bytes]
  const plaintextSize = 4 + 2 + filenameBytes.length + 4 + payloadBytes.length;
  const plaintext = new Uint8Array(plaintextSize);
  const pView = new DataView(plaintext.buffer);
  plaintext.set(magic, 0);
  pView.setUint16(4, filenameBytes.length, false);
  plaintext.set(filenameBytes, 6);
  pView.setUint32(6 + filenameBytes.length, payloadBytes.length, false);
  plaintext.set(payloadBytes, 10 + filenameBytes.length);

  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const aesKey = await deriveAesGcmKey(personalKey, salt, ['encrypt']);

  const ciphertextBuffer = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: iv.buffer.slice(iv.byteOffset, iv.byteOffset + iv.byteLength) as ArrayBuffer,
      tagLength: 128,
    },
    aesKey,
    plaintext
  );
  const ciphertext = new Uint8Array(ciphertextBuffer);

  // Prefix packet: [16B salt] + [12B IV] + [4B ciphertext length] + [ciphertext]
  const packet = new Uint8Array(HEADER_BYTES + ciphertext.length);
  const packetView = new DataView(packet.buffer);
  packet.set(salt, 0);
  packet.set(iv, SALT_BYTES);
  packetView.setUint32(SALT_BYTES + IV_BYTES, ciphertext.length, false);
  packet.set(ciphertext, HEADER_BYTES);

  return { packet, saltHex: toHex(salt), ivHex: toHex(iv), wasCompressed: prepared.isCompressed };
}

export async function encryptPayload(
  filename: string,
  fileBytes: Uint8Array,
  personalKey: string
): Promise<{ packet: Uint8Array; saltHex: string; ivHex: string; wasCompressed: boolean }> {
  const prepared = await compressIfSmaller(fileBytes);
  return encryptPreparedPayload(filename, prepared, personalKey);
}

function matchesMagic(bytes: Uint8Array, expected: Uint8Array): boolean {
  for (let i = 0; i < 4; i++) {
    if (bytes[i] !== expected[i]) return false;
  }
  return true;
}

export async function decryptPayload(
  packet: Uint8Array,
  personalKey: string
): Promise<DecryptedPayload> {
  if (!personalKey) {
    throw new Error('Please enter your password.');
  }
  if (packet.length < HEADER_BYTES + GCM_TAG_BYTES + 4) {
    throw new Error('No hidden file was found in this image.');
  }

  const view = new DataView(packet.buffer, packet.byteOffset, packet.byteLength);
  const salt = packet.slice(0, SALT_BYTES);
  const iv = packet.slice(SALT_BYTES, SALT_BYTES + IV_BYTES);
  const ciphertextLength = view.getUint32(SALT_BYTES + IV_BYTES, false);

  if (ciphertextLength <= GCM_TAG_BYTES || HEADER_BYTES + ciphertextLength > packet.length) {
    throw new Error('No hidden file was found in this image.');
  }

  const ciphertext = packet.slice(HEADER_BYTES, HEADER_BYTES + ciphertextLength);
  const aesKey = await deriveAesGcmKey(personalKey, salt, ['decrypt']);

  let plaintextBuffer: ArrayBuffer;
  try {
    plaintextBuffer = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: iv.buffer.slice(iv.byteOffset, iv.byteOffset + iv.byteLength) as ArrayBuffer,
        tagLength: 128,
      },
      aesKey,
      ciphertext
    );
  } catch {
    throw new Error('Wrong password, or this image does not contain a hidden file.');
  }

  const plaintext = new Uint8Array(plaintextBuffer);
  if (plaintext.length < 10) {
    throw new Error('No hidden file was found in this image.');
  }

  let isCompressed = false;
  if (matchesMagic(plaintext, MAGIC_COMPRESSED)) {
    isCompressed = true;
  } else if (!matchesMagic(plaintext, MAGIC_RAW)) {
    throw new Error('No hidden file was found in this image.');
  }

  const ptView = new DataView(plaintext.buffer, plaintext.byteOffset, plaintext.byteLength);
  const filenameLength = ptView.getUint16(4, false);
  if (filenameLength === 0 || 6 + filenameLength + 4 > plaintext.length) {
    throw new Error('The hidden file inside this image appears damaged.');
  }

  const filename = new TextDecoder().decode(plaintext.slice(6, 6 + filenameLength));
  const payloadSize = ptView.getUint32(6 + filenameLength, false);
  const dataStart = 10 + filenameLength;

  if (dataStart + payloadSize !== plaintext.length) {
    throw new Error('The hidden file inside this image appears damaged.');
  }

  const storedBytes = plaintext.slice(dataStart, dataStart + payloadSize);
  const restoredData = isCompressed ? await decompressZlib(storedBytes) : storedBytes;

  return {
    filename,
    data: restoredData,
    wasCompressed: isCompressed,
  };
}

function getBit(data: Uint8Array, bitIndex: number): number {
  const byteIndex = bitIndex >>> 3;
  const bitInByte = 7 - (bitIndex & 7);
  return (data[byteIndex] >>> bitInByte) & 1;
}

export async function embedPacketInImage(
  imageSourceUrl: string,
  filename: string,
  prepared: PreparedPayload,
  personalKey: string
): Promise<{ pngBlob: Blob; previewUrl: string; metrics: EncodeMetrics }> {
  const img = await loadHtmlImage(imageSourceUrl);
  const width = img.naturalWidth;
  const height = img.naturalHeight;
  const capacityBytes = calculateCapacityBytes(width, height);

  const { packet, saltHex, ivHex, wasCompressed } = await encryptPreparedPayload(
    filename,
    prepared,
    personalKey
  );
  if (packet.length > capacityBytes) {
    throw new Error(
      `Encrypted payload (${packet.length.toLocaleString()} bytes) exceeds image capacity (${capacityBytes.toLocaleString()} bytes).`
    );
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Unable to initialize 2D canvas context.');

  ctx.drawImage(img, 0, 0);
  const imageData = ctx.getImageData(0, 0, width, height);
  const rgba = imageData.data;

  const totalBits = packet.length * 8;
  let bitCursor = 0;
  let pixelIndex = 0;
  const totalPixels = width * height;

  // Embed 3 bits per pixel sequentially into R, G, B LSBs only; Alpha (rgba[base + 3]) is untouched
  while (bitCursor < totalBits && pixelIndex < totalPixels) {
    const base = pixelIndex * 4;
    if (bitCursor < totalBits) {
      rgba[base] = (rgba[base] & 0xfe) | getBit(packet, bitCursor++);
    }
    if (bitCursor < totalBits) {
      rgba[base + 1] = (rgba[base + 1] & 0xfe) | getBit(packet, bitCursor++);
    }
    if (bitCursor < totalBits) {
      rgba[base + 2] = (rgba[base + 2] & 0xfe) | getBit(packet, bitCursor++);
    }
    pixelIndex++;
  }

  ctx.putImageData(imageData, 0, 0);

  const pngBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to encode lossless PNG output.'));
    }, 'image/png');
  });

  const previewUrl = URL.createObjectURL(pngBlob);

  return {
    pngBlob,
    previewUrl,
    metrics: {
      packetSizeBytes: packet.length,
      capacityBytes,
      bitsUsed: totalBits,
      pixelsModified: pixelIndex,
      totalPixels,
      saltHex,
      ivHex,
      wasCompressed,
    },
  };
}

export async function extractAndDecryptFromPng(
  stegoPngUrl: string,
  personalKey: string
): Promise<DecryptedPayload> {
  const img = await loadHtmlImage(stegoPngUrl);
  const width = img.naturalWidth;
  const height = img.naturalHeight;
  const maxCapacityBytes = calculateCapacityBytes(width, height);

  if (maxCapacityBytes < HEADER_BYTES) {
    throw new Error('Image is too small to contain a hidden payload.');
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Unable to initialize 2D canvas context.');

  ctx.drawImage(img, 0, 0);
  const rgba = ctx.getImageData(0, 0, width, height).data;

  const extractBits = (
    startBit: number,
    bitCount: number,
    target: Uint8Array,
    targetByteOffset = 0
  ) => {
    for (let i = 0; i < bitCount; i++) {
      const globalBit = startBit + i;
      const pixelIndex = Math.floor(globalBit / 3);
      const channel = globalBit % 3;
      const bit = rgba[pixelIndex * 4 + channel] & 1;

      if (bit === 1) {
        const byteIndex = targetByteOffset + (i >>> 3);
        const bitInByte = 7 - (i & 7);
        target[byteIndex] |= 1 << bitInByte;
      }
    }
  };

  const header = new Uint8Array(HEADER_BYTES);
  const headerBits = HEADER_BYTES * 8;
  extractBits(0, headerBits, header);

  const headerView = new DataView(header.buffer);
  const ciphertextLength = headerView.getUint32(SALT_BYTES + IV_BYTES, false);

  if (ciphertextLength <= GCM_TAG_BYTES || HEADER_BYTES + ciphertextLength > maxCapacityBytes) {
    throw new Error('No hidden file found in this PNG image.');
  }

  const fullPacket = new Uint8Array(HEADER_BYTES + ciphertextLength);
  fullPacket.set(header, 0);
  extractBits(headerBits, ciphertextLength * 8, fullPacket, HEADER_BYTES);

  return decryptPayload(fullPacket, personalKey);
}

export function loadHtmlImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Unable to decode the selected image.'));
    img.src = url;
  });
}

export function isImageFile(filename: string, mimeType?: string): boolean {
  if (mimeType && mimeType.startsWith('image/')) return true;
  const ext = filename.split('.').pop()?.toLowerCase() ?? '';
  return ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'avif', 'heic', 'heif'].includes(ext);
}

export interface ShrunkImageResult {
  filename: string;
  bytes: Uint8Array;
  width: number;
  height: number;
  originalWidth: number;
  originalHeight: number;
  fitted: boolean;
}

function toJpgFilename(filename: string): string {
  const dot = filename.lastIndexOf('.');
  const base = dot > 0 ? filename.slice(0, dot) : filename;
  return `${base}.jpg`;
}

/**
 * Rescales and compresses an input image (similar to WhatsApp media optimization)
 * so its encrypted StegoVault packet fits inside maxPacketBytes.
 */
export async function shrinkImageToFit(
  rawBytes: Uint8Array,
  originalFilename: string,
  maxPacketBytes: number
): Promise<ShrunkImageResult | null> {
  const blob = new Blob([rawBytes.buffer as ArrayBuffer]);
  const objectUrl = URL.createObjectURL(blob);

  try {
    const img = await loadHtmlImage(objectUrl);
    const origW = img.naturalWidth;
    const origH = img.naturalHeight;
    if (origW <= 0 || origH <= 0) return null;

    const jpgName = toJpgFilename(originalFilename);
    const overhead = estimatePacketSizeBytes(jpgName, 0);
    const targetPayloadBytes = maxPacketBytes - overhead;
    if (targetPayloadBytes <= 512) return null;

    const origMaxDim = Math.max(origW, origH);
    const candidateDims = Array.from(
      new Set(
        [1600, 1280, 1024, 800, 640, 480, 320, 240]
          .map((d) => Math.min(origMaxDim, d))
          .filter((d) => d >= 120)
      )
    ).sort((a, b) => b - a);

    const qualities = [0.82, 0.72, 0.6, 0.48, 0.36];
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    let bestAttempt: ShrunkImageResult | null = null;

    for (const maxDim of candidateDims) {
      const scale = Math.min(1, maxDim / origMaxDim);
      const targetW = Math.max(1, Math.round(origW * scale));
      const targetH = Math.max(1, Math.round(origH * scale));

      canvas.width = targetW;
      canvas.height = targetH;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      // Fill white background in case source PNG had transparency
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, targetW, targetH);
      ctx.drawImage(img, 0, 0, targetW, targetH);

      for (const quality of qualities) {
        const jpegBlob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob((b) => resolve(b), 'image/jpeg', quality)
        );
        if (!jpegBlob) continue;

        const jpegBytes = new Uint8Array(await jpegBlob.arrayBuffer());
        const attempt: ShrunkImageResult = {
          filename: jpgName,
          bytes: jpegBytes,
          width: targetW,
          height: targetH,
          originalWidth: origW,
          originalHeight: origH,
          fitted: jpegBytes.byteLength <= targetPayloadBytes,
        };

        if (!bestAttempt || jpegBytes.byteLength < bestAttempt.bytes.byteLength) {
          bestAttempt = attempt;
        }

        if (attempt.fitted) {
          return attempt;
        }
      }
    }

    return bestAttempt;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

