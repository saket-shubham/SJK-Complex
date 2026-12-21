// Works out what an uploaded picture really is from its first bytes. The file's name and
// the type the browser claimed are never believed: a file is a picture only if it starts as
// a PNG, JPEG or WebP file does and states its own size.

export interface ProbedImage {
  contentType: 'image/png' | 'image/jpeg' | 'image/webp';
  extension: 'png' | 'jpg' | 'webp';
  width: number;
  height: number;
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function startsWith(bytes: Uint8Array, signature: readonly number[], offset = 0): boolean {
  return signature.every((byte, index) => bytes[offset + index] === byte);
}

function ascii(bytes: Uint8Array, offset: number, length: number): string {
  return String.fromCharCode(...bytes.subarray(offset, offset + length));
}

function probePng(bytes: Uint8Array, view: DataView): ProbedImage | null {
  if (bytes.length < 24 || !startsWith(bytes, PNG_SIGNATURE)) return null;
  if (ascii(bytes, 12, 4) !== 'IHDR') return null;
  return {
    contentType: 'image/png',
    extension: 'png',
    width: view.getUint32(16),
    height: view.getUint32(20),
  };
}

function probeJpeg(bytes: Uint8Array, view: DataView): ProbedImage | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 9 < bytes.length) {
    if (bytes[offset] !== 0xff) return null;
    const marker = bytes[offset + 1] ?? 0;
    // Padding before a marker, and markers that carry no length.
    if (marker === 0xff) {
      offset += 1;
      continue;
    }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }
    const length = view.getUint16(offset + 2);
    if (length < 2) return null;
    // The "start of frame" markers hold the size. C4, C8 and CC are other things.
    const isFrame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    if (isFrame) {
      return {
        contentType: 'image/jpeg',
        extension: 'jpg',
        height: view.getUint16(offset + 5),
        width: view.getUint16(offset + 7),
      };
    }
    // The picture data begins: no frame header came before it.
    if (marker === 0xda) return null;
    offset += 2 + length;
  }
  return null;
}

function probeWebp(bytes: Uint8Array, view: DataView): ProbedImage | null {
  if (bytes.length < 30 || ascii(bytes, 0, 4) !== 'RIFF' || ascii(bytes, 8, 4) !== 'WEBP') {
    return null;
  }
  const found = (width: number, height: number): ProbedImage => ({
    contentType: 'image/webp',
    extension: 'webp',
    width,
    height,
  });
  switch (ascii(bytes, 12, 4)) {
    case 'VP8 ':
      if (!startsWith(bytes, [0x9d, 0x01, 0x2a], 23)) return null;
      return found(view.getUint16(26, true) & 0x3fff, view.getUint16(28, true) & 0x3fff);
    case 'VP8L': {
      if (bytes[20] !== 0x2f) return null;
      const bits = view.getUint32(21, true);
      return found((bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1);
    }
    case 'VP8X': {
      const width = 1 + (view.getUint16(24, true) | ((bytes[26] ?? 0) << 16));
      const height = 1 + (view.getUint16(27, true) | ((bytes[29] ?? 0) << 16));
      return found(width, height);
    }
    default:
      return null;
  }
}

/**
 * The kind and size of a picture, or `null` when the bytes are not a PNG, JPEG or WebP file
 * with a size above zero. SVG is deliberately not accepted: it can carry scripts.
 */
export function probeImage(bytes: Uint8Array): ProbedImage | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const image = probePng(bytes, view) ?? probeJpeg(bytes, view) ?? probeWebp(bytes, view);
  if (image === null || image.width < 1 || image.height < 1) return null;
  return image;
}
