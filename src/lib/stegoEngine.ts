/**
 * Bit-for-bit compatible WebCrypto + HTML5 Canvas implementation of:
 * - StegoCrypto.kt (PBKDF2WithHmacSHA256 100k iterations, AES-256-GCM 12-byte IV, 128-bit tag)
 * - LsbSteganography.kt (3 bits/pixel RGB LSB sequential embedding, Alpha untouched, lossless PNG)
 */

export const SALT_BYTES = 16;
export const IV_BYTES = 12;
export const HEADER_BYTES = SALT_BYTES + IV_BYTES + 4; // 32 bytes
export const GCM_TAG_BYTES = 16;
export const PBKDF2_ITERATIONS = 100_000;
const MAGIC_BYTES = new Uint8Array([0x53, 0x54, 0x45, 0x47]); // "STEG"

export interface DecryptedPayload {
  filename: string;
  data: Uint8Array;
}

export interface EncodeMetrics {
  packetSizeBytes: number;
  capacityBytes: number;
  bitsUsed: number;
  pixelsModified: number;
  totalPixels: number;
  saltHex: string;
  ivHex: string;
}

export function calculateCapacityBytes(width: number, height: number): number {
  if (width <= 0 || height <= 0) return 0;
  return Math.floor((width * height * 3) / 8);
}

export function estimatePacketSizeBytes(filename: string, fileSizeBytes: number): number {
  const filenameBytes = new TextEncoder().encode(filename || 'hidden_file').length;
  const plaintextSize = 4 + 2 + filenameBytes + 4 + fileSizeBytes;
  const ciphertextSize = plaintextSize + GCM_TAG_BYTES;
  return HEADER_BYTES + ciphertextSize;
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

export async function encryptPayload(
  filename: string,
  fileBytes: Uint8Array,
  personalKey: string
): Promise<{ packet: Uint8Array; saltHex: string; ivHex: string }> {
  if (!personalKey) {
    throw new Error('Personal key must not be empty.');
  }

  const encoder = new TextEncoder();
  const cleanName = filename.trim() || 'hidden_file';
  const filenameBytes = encoder.encode(cleanName);
  if (filenameBytes.length > 0xffff) {
    throw new Error('Filename exceeds maximum supported length (65,535 UTF-8 bytes).');
  }

  // Pack plaintext: [4B magic "STEG"] + [2B filename length] + [UTF-8 filename] + [4B file size] + [raw file bytes]
  const plaintextSize = 4 + 2 + filenameBytes.length + 4 + fileBytes.length;
  const plaintext = new Uint8Array(plaintextSize);
  const pView = new DataView(plaintext.buffer);
  plaintext.set(MAGIC_BYTES, 0);
  pView.setUint16(4, filenameBytes.length, false);
  plaintext.set(filenameBytes, 6);
  pView.setUint32(6 + filenameBytes.length, fileBytes.length, false);
  plaintext.set(fileBytes, 10 + filenameBytes.length);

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

  return { packet, saltHex: toHex(salt), ivHex: toHex(iv) };
}

export async function decryptPayload(
  packet: Uint8Array,
  personalKey: string
): Promise<DecryptedPayload> {
  if (!personalKey) {
    throw new Error('Please enter the personal key.');
  }
  if (packet.length < HEADER_BYTES + GCM_TAG_BYTES + 4) {
    throw new Error('No hidden file found in this image.');
  }

  const view = new DataView(packet.buffer, packet.byteOffset, packet.byteLength);
  const salt = packet.slice(0, SALT_BYTES);
  const iv = packet.slice(SALT_BYTES, SALT_BYTES + IV_BYTES);
  const ciphertextLength = view.getUint32(SALT_BYTES + IV_BYTES, false);

  if (ciphertextLength <= GCM_TAG_BYTES || HEADER_BYTES + ciphertextLength > packet.length) {
    throw new Error('This image does not contain a valid hidden file.');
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
    throw new Error('Decryption failed: incorrect personal key or corrupted image data.');
  }

  const plaintext = new Uint8Array(plaintextBuffer);
  if (plaintext.length < 10) {
    throw new Error('Invalid hidden payload structure.');
  }

  for (let i = 0; i < 4; i++) {
    if (plaintext[i] !== MAGIC_BYTES[i]) {
      throw new Error('No hidden file found: invalid magic signature.');
    }
  }

  const ptView = new DataView(plaintext.buffer, plaintext.byteOffset, plaintext.byteLength);
  const filenameLength = ptView.getUint16(4, false);
  if (filenameLength === 0 || 6 + filenameLength + 4 > plaintext.length) {
    throw new Error('Corrupted filename metadata in hidden payload.');
  }

  const filename = new TextDecoder().decode(plaintext.slice(6, 6 + filenameLength));
  const fileSize = ptView.getUint32(6 + filenameLength, false);
  const dataStart = 10 + filenameLength;

  if (dataStart + fileSize !== plaintext.length) {
    throw new Error('Corrupted file length in hidden payload.');
  }

  return {
    filename,
    data: plaintext.slice(dataStart, dataStart + fileSize),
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
  fileBytes: Uint8Array,
  personalKey: string
): Promise<{ pngBlob: Blob; previewUrl: string; metrics: EncodeMetrics }> {
  const img = await loadHtmlImage(imageSourceUrl);
  const width = img.naturalWidth;
  const height = img.naturalHeight;
  const capacityBytes = calculateCapacityBytes(width, height);

  const { packet, saltHex, ivHex } = await encryptPayload(filename, fileBytes, personalKey);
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
