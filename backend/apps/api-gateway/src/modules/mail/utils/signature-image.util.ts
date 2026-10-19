/**
 * Works out what an uploaded signature image REALLY is by reading its first bytes — the browser's
 * claimed MIME type and the file's extension are never trusted. Only PNG and JPEG are accepted: they
 * are the two formats every mail client (including desktop Outlook) displays reliably.
 */
export interface DetectedImage {
  mime: 'image/png' | 'image/jpeg';
  ext: '.png' | '.jpg';
  width: number | null;
  height: number | null;
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
/** Anything outside this is a corrupt header, not a real signature. */
const sane = (n: number) => Number.isInteger(n) && n >= 1 && n <= 20000;

function pngSize(b: Buffer): { width: number; height: number } | null {
  // 8-byte signature, then the IHDR chunk: length(4) "IHDR"(4) width(4) height(4)
  if (b.length < 24 || b.subarray(12, 16).toString('latin1') !== 'IHDR') return null;
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
}

function jpegSize(b: Buffer): { width: number; height: number } | null {
  let i = 2; // after the FFD8 start-of-image marker
  while (i + 3 < b.length) {
    if (b[i] !== 0xff) return null; // lost sync — not a well-formed JPEG
    let marker = b[i + 1];
    while (marker === 0xff && i + 2 < b.length) { // fill bytes
      i++;
      marker = b[i + 1];
    }
    // Markers with no length field.
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2;
      continue;
    }
    if (marker === 0xd9 || marker === 0xda) return null; // end of image / start of scan reached with no frame header
    const len = b.readUInt16BE(i + 2);
    if (len < 2) return null;
    // SOF0..SOF15 carry the size — except 0xC4 (DHT), 0xC8 (JPG) and 0xCC (DAC).
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      if (i + 9 > b.length) return null;
      return { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) };
    }
    i += 2 + len;
  }
  return null;
}

/** Returns null when the bytes are not a PNG or JPEG. Size is null only if the header could not be read. */
export function detectSignatureImage(b: Buffer): DetectedImage | null {
  if (b.length >= 8 && b.subarray(0, 8).equals(PNG_SIGNATURE)) {
    const s = pngSize(b);
    return { mime: 'image/png', ext: '.png', width: s && sane(s.width) ? s.width : null, height: s && sane(s.height) ? s.height : null };
  }
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
    const s = jpegSize(b);
    return { mime: 'image/jpeg', ext: '.jpg', width: s && sane(s.width) ? s.width : null, height: s && sane(s.height) ? s.height : null };
  }
  return null;
}