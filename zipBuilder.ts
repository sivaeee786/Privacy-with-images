/**
 * Zero-dependency ZIP archive builder (STORE method with standard CRC-32)
 * for bundling the native Android Kotlin + Jetpack Compose project.
 */

export interface ZipEntryInput {
  path: string;
  content: string | Uint8Array;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function buildZipBlob(entries: ZipEntryInput[]): Blob {
  const encoder = new TextEncoder();
  const localChunks: Uint8Array[] = [];
  const centralChunks: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const cleanPath = entry.path.replace(/^\/+/, '');
    const nameBytes = encoder.encode(cleanPath);
    const dataBytes =
      typeof entry.content === 'string' ? encoder.encode(entry.content) : entry.content;
    const crc = crc32(dataBytes);

    // Local file header (30 bytes + filename)
    const localHeader = new ArrayBuffer(30 + nameBytes.length);
    const lv = new DataView(localHeader);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true); // version needed
    lv.setUint16(6, 0x0800, true); // UTF-8 flag
    lv.setUint16(8, 0, true); // STORE compression
    lv.setUint16(10, 0, true); // mod time
    lv.setUint16(12, 0x5421, true); // mod date
    lv.setUint32(14, crc, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true); // extra length
    new Uint8Array(localHeader, 30).set(nameBytes);

    localChunks.push(new Uint8Array(localHeader), dataBytes);

    // Central directory header (46 bytes + filename)
    const centralHeader = new ArrayBuffer(46 + nameBytes.length);
    const cv = new DataView(centralHeader);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x5421, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    new Uint8Array(centralHeader, 46).set(nameBytes);

    centralChunks.push(new Uint8Array(centralHeader));
    offset += 30 + nameBytes.length + dataBytes.length;
  }

  const centralSize = centralChunks.reduce((acc, c) => acc + c.length, 0);
  const eocd = new ArrayBuffer(22);
  const ev = new DataView(eocd);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const blobParts: BlobPart[] = [
    ...localChunks.map((u) => u.buffer as ArrayBuffer),
    ...centralChunks.map((u) => u.buffer as ArrayBuffer),
    eocd,
  ];
  return new Blob(blobParts, { type: 'application/zip' });
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const MAX_EXTRACTED_PNG_BYTES = 150 * 1024 * 1024;

export function isZipFile(file: File): boolean {
  const name = file.name.toLowerCase();
  return (
    name.endsWith('.zip') ||
    file.type === 'application/zip' ||
    file.type === 'application/x-zip-compressed'
  );
}

export function looksLikeZipHeader(bytes: Uint8Array): boolean {
  return (
    bytes.byteLength >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04
  );
}

function hasPngSignature(bytes: Uint8Array): boolean {
  if (bytes.byteLength < PNG_SIGNATURE.length) return false;
  for (let i = 0; i < PNG_SIGNATURE.length; i++) {
    if (bytes[i] !== PNG_SIGNATURE[i]) return false;
  }
  return true;
}

export async function extractFirstPngFromZip(
  zipBytes: Uint8Array
): Promise<{ filename: string; bytes: Uint8Array }> {
  const view = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);
  const decoder = new TextDecoder('utf-8');

  // Locate End of Central Directory (EOCD) scanning backwards
  const minEocdOffset = Math.max(0, zipBytes.byteLength - 22 - 65535);
  let eocdOffset = -1;
  for (let i = zipBytes.byteLength - 22; i >= minEocdOffset; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('This does not appear to be a valid ZIP file.');
  }

  const entryCount = view.getUint16(eocdOffset + 10, true);
  const centralOffset = view.getUint32(eocdOffset + 16, true);
  if (centralOffset >= zipBytes.byteLength) {
    throw new Error('This ZIP file appears to be damaged or incomplete.');
  }

  let cursor = centralOffset;
  let chosen: {
    filename: string;
    method: number;
    flags: number;
    compressedSize: number;
    uncompressedSize: number;
    localHeaderOffset: number;
  } | null = null;

  for (let i = 0; i < entryCount; i++) {
    if (cursor + 46 > zipBytes.byteLength || view.getUint32(cursor, true) !== 0x02014b50) {
      break;
    }
    const flags = view.getUint16(cursor + 8, true);
    const method = view.getUint16(cursor + 10, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const localHeaderOffset = view.getUint32(cursor + 42, true);

    const nameStart = cursor + 46;
    const nameEnd = nameStart + nameLen;
    if (nameEnd > zipBytes.byteLength) {
      throw new Error('This ZIP file appears to be damaged or incomplete.');
    }
    const fullName = decoder.decode(zipBytes.subarray(nameStart, nameEnd));
    cursor = nameEnd + extraLen + commentLen;

    if (
      fullName.endsWith('/') ||
      fullName.startsWith('__MACOSX/') ||
      !fullName.toLowerCase().endsWith('.png')
    ) {
      continue;
    }

    const baseName = fullName.split('/').pop() || fullName;
    chosen = {
      filename: baseName,
      method,
      flags,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
    };
    break;
  }

  if (!chosen) {
    throw new Error('No PNG image was found inside this ZIP file.');
  }
  if ((chosen.flags & 0x01) !== 0) {
    throw new Error('This ZIP file is password-protected. Please unzip it first and upload the PNG image.');
  }
  if (chosen.uncompressedSize > MAX_EXTRACTED_PNG_BYTES) {
    throw new Error('The PNG inside this ZIP file is too large to open in the browser.');
  }

  const lh = chosen.localHeaderOffset;
  if (lh + 30 > zipBytes.byteLength || view.getUint32(lh, true) !== 0x04034b50) {
    throw new Error('This ZIP file appears to be damaged or incomplete.');
  }
  const localNameLen = view.getUint16(lh + 26, true);
  const localExtraLen = view.getUint16(lh + 28, true);
  const dataStart = lh + 30 + localNameLen + localExtraLen;
  const dataEnd = dataStart + chosen.compressedSize;
  if (dataEnd > zipBytes.byteLength) {
    throw new Error('This ZIP file appears to be damaged or incomplete.');
  }

  const compressedData = zipBytes.subarray(dataStart, dataEnd);
  let outputBytes: Uint8Array;

  if (chosen.method === 0) {
    outputBytes = compressedData.slice();
  } else if (chosen.method === 8) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('Your browser cannot open compressed ZIP files. Please unzip it first and upload the PNG.');
    }
    const stream = new Blob([compressedData.slice()])
      .stream()
      .pipeThrough(new DecompressionStream('deflate-raw'));
    const buffer = await new Response(stream).arrayBuffer();
    if (buffer.byteLength > MAX_EXTRACTED_PNG_BYTES) {
      throw new Error('The PNG inside this ZIP file is too large to open in the browser.');
    }
    outputBytes = new Uint8Array(buffer);
  } else {
    throw new Error('Unsupported ZIP compression method. Please unzip it first and upload the PNG.');
  }

  if (!hasPngSignature(outputBytes)) {
    throw new Error('The file inside this ZIP is not a valid PNG image.');
  }

  return { filename: chosen.filename, bytes: outputBytes };
}
