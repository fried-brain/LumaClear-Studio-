import {
  FootprintCategory,
  FootprintEntry,
  FootprintReport,
  FootprintStripResult,
  MediaType,
} from '../types/studio';

const TEXT_DECODER = new TextDecoder('utf-8', { fatal: false });
const LATIN1_DECODER = new TextDecoder('latin1', { fatal: false });

const PNG_SIG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

// Well-known MP4 UUID box IDs (lowercase hex without hyphens)
const UUID_XMP = 'be7acfcb97a942e89c71999491e3afac';
const UUID_C2PA = 'd8fec3d61b0e483c92975828877ec481';
const UUID_ADOBE_XMP_ALT = '0537cdab9d0c4431a72a1d1f26646158';

// Real AI provenance keywords & generator signatures
const AI_PATTERN =
  /\b(comfyui|automatic1111|a1111|stable[\s_-]?diffusion|sdxl|flux\.?1|midjourney|dall[·\-\s]?e|firefly|adobe\s+firefly|gemini|imagen|veo\b|sora\b|runwayml|runway\b|kling|luma\s*dream|pika\b|hailuo|minimax|leonardo\.ai|ideogram|grok\s+imagine|synth[\s_-]?id|deepmind|c2pa|jumbf|trainedalgorithmicmedia|compositewithtrainedalgorithmicmedia|algorithmicmedia|digitalSourceType|ai[\s_-]?generated|negative prompt|cfg scale|denoising strength|sampler:|steps:\s*\d+)\b/i;

const SYNTHID_HEADER_PATTERN = /\b(synth[\s_-]?id|deepmind\s+synth[\s_-]?id)\b/i;

const PROMPT_KEY_PATTERN =
  /^(parameters|prompt|workflow|negative_prompt|comment|description|usercomment|sd-metadata|invokeai_metadata|dream|nai-generation)$/i;

const DEFAULT_UNTOUCHED_NOTICES = [
  'SynthID references in container headers/metadata are detected and stripped losslessly; invisible pixel-level SynthID watermarks cannot be reliably detected or removed locally and remain untouched.',
  'AI disclosures are recommended when publishing generated or AI-edited media.',
];

function bytesEqual(a: Uint8Array, offset: number, b: Uint8Array): boolean {
  if (offset + b.length > a.length) return false;
  for (let i = 0; i < b.length; i++) {
    if (a[offset + i] !== b[i]) return false;
  }
  return true;
}

function readAscii(data: Uint8Array, offset: number, len: number): string {
  const end = Math.min(data.length, offset + len);
  let out = '';
  for (let i = offset; i < end; i++) {
    const ch = data[i];
    out += ch >= 32 && ch <= 126 ? String.fromCharCode(ch) : '.';
  }
  return out;
}

function bytesToHex(data: Uint8Array, offset: number, len: number): string {
  let s = '';
  const end = Math.min(data.length, offset + len);
  for (let i = offset; i < end; i++) {
    s += data[i].toString(16).padStart(2, '0');
  }
  return s;
}

function cleanPreview(raw: string, maxLen = 140): string {
  const collapsed = raw
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!collapsed) return '(binary payload)';
  return collapsed.length > maxLen ? `${collapsed.slice(0, maxLen - 1)}…` : collapsed;
}

function extractReadableText(bytes: Uint8Array, maxBytes = 16384): string {
  const slice = bytes.length > maxBytes ? bytes.subarray(0, maxBytes) : bytes;
  const utf8 = TEXT_DECODER.decode(slice);
  // Keep readable stretches (printable ASCII + UTF-8 letters/punctuation)
  return utf8.replace(/[^\x20-\x7E\u00A0-\u024F\n\r\t]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function detectContainer(
  bytes: Uint8Array,
  fileName: string,
  mime: string
): { container: FootprintReport['container']; mediaType: MediaType; outMime: string } {
  if (bytesEqual(bytes, 0, PNG_SIG)) {
    return { container: 'PNG', mediaType: 'image', outMime: 'image/png' };
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { container: 'JPEG', mediaType: 'image', outMime: 'image/jpeg' };
  }
  if (
    bytes.length >= 12 &&
    readAscii(bytes, 0, 4) === 'RIFF' &&
    readAscii(bytes, 8, 4) === 'WEBP'
  ) {
    return { container: 'WebP', mediaType: 'image', outMime: 'image/webp' };
  }
  if (bytes.length >= 12 && readAscii(bytes, 4, 4) === 'ftyp') {
    return {
      container: 'MP4/MOV',
      mediaType: 'video',
      outMime: mime && mime.startsWith('video/') ? mime : /\.mov$/i.test(fileName) ? 'video/quicktime' : 'video/mp4',
    };
  }
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x1a &&
    bytes[1] === 0x45 &&
    bytes[2] === 0xdf &&
    bytes[3] === 0xa3
  ) {
    return { container: 'WebM', mediaType: 'video', outMime: 'video/webm' };
  }
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.png') || mime === 'image/png') {
    return { container: 'PNG', mediaType: 'image', outMime: 'image/png' };
  }
  if (/\.jpe?g$/.test(lower) || mime === 'image/jpeg') {
    return { container: 'JPEG', mediaType: 'image', outMime: 'image/jpeg' };
  }
  if (lower.endsWith('.webp') || mime === 'image/webp') {
    return { container: 'WebP', mediaType: 'image', outMime: 'image/webp' };
  }
  if (/\.(mp4|mov|m4v)$/.test(lower) || mime.startsWith('video/mp4') || mime.startsWith('video/quicktime')) {
    return { container: 'MP4/MOV', mediaType: 'video', outMime: mime || 'video/mp4' };
  }
  if (lower.endsWith('.webm') || mime === 'video/webm') {
    return { container: 'WebM', mediaType: 'video', outMime: 'video/webm' };
  }
  return {
    container: 'Unknown',
    mediaType: mime.startsWith('video/') ? 'video' : 'image',
    outMime: mime || 'application/octet-stream',
  };
}

function classifyText(
  key: string,
  text: string,
  defaultCategory: FootprintCategory
): { category: FootprintCategory; isAi: boolean } {
  const combined = `${key} ${text}`;
  const hasC2pa = /\b(c2pa|jumbf|caBX|contentauth|adobe:c2pa)\b/i.test(combined);
  if (hasC2pa) return { category: 'c2pa', isAi: true };
  if (PROMPT_KEY_PATTERN.test(key.trim()) && text.length > 4) {
    return { category: 'prompt', isAi: AI_PATTERN.test(combined) || /steps:|sampler:|cfg|workflow/i.test(text) };
  }
  if (AI_PATTERN.test(combined)) {
    const isPrompt = /negative prompt|steps:\s*\d+|cfg scale|"class_type"|"inputs":/i.test(text);
    return { category: isPrompt ? 'prompt' : defaultCategory, isAi: true };
  }
  return { category: defaultCategory, isAi: false };
}

function makeEntry(
  idx: number,
  category: FootprintCategory,
  location: string,
  key: string,
  preview: string,
  byteSize: number,
  isAiIndicator: boolean,
  removable = true
): FootprintEntry {
  return {
    id: `fp-${idx}-${location.replace(/\W+/g, '').toLowerCase()}`,
    category,
    location,
    key,
    preview: cleanPreview(preview),
    byteSize,
    isAiIndicator,
    removable,
    status: 'detected',
  };
}

async function tryInflateZlib(data: Uint8Array): Promise<string | null> {
  if (typeof DecompressionStream === 'undefined') return null;
  try {
    const ds = new DecompressionStream('deflate');
    const writer = ds.writable.getWriter();
    const reader = ds.readable.getReader();
    const copy = new Uint8Array(data);
    await writer.write(copy);
    await writer.close();
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        total += value.length;
        if (total > 32768) break;
      }
    }
    const merged = new Uint8Array(total);
    let pos = 0;
    for (const c of chunks) {
      const take = Math.min(c.length, total - pos);
      merged.set(c.subarray(0, take), pos);
      pos += take;
    }
    return TEXT_DECODER.decode(merged);
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// PNG parser & lossless stripper
// ---------------------------------------------------------------------------
const PNG_STRIP_CHUNKS = new Set(['tEXt', 'iTXt', 'zTXt', 'eXIf', 'caBX', 'tIME']);

async function inspectPng(bytes: Uint8Array): Promise<{
  items: FootprintEntry[];
  iccProfilePresent: boolean;
}> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const items: FootprintEntry[] = [];
  let iccProfilePresent = false;
  let offset = 8;
  let idx = 0;

  while (offset + 12 <= bytes.length) {
    const len = view.getUint32(offset, false);
    const type = readAscii(bytes, offset + 4, 4);
    const dataStart = offset + 8;
    const dataEnd = dataStart + len;
    if (dataEnd + 4 > bytes.length) break;
    const chunkData = bytes.subarray(dataStart, dataEnd);
    const totalSize = len + 12;

    if (type === 'iCCP') {
      iccProfilePresent = true;
    } else if (type === 'caBX') {
      const txt = extractReadableText(chunkData, 4096);
      items.push(
        makeEntry(
          idx++,
          'c2pa',
          'PNG caBX',
          'C2PA / JUMBF Manifest',
          txt || 'Embedded Content Credentials box',
          totalSize,
          true,
          true
        )
      );
    } else if (type === 'eXIf') {
      const txt = extractReadableText(chunkData, 8192);
      const cls = classifyText('EXIF', txt, 'metadata');
      items.push(
        makeEntry(
          idx++,
          cls.category,
          'PNG eXIf',
          'EXIF Metadata Block',
          txt || `${len} bytes of EXIF tags`,
          totalSize,
          cls.isAi,
          true
        )
      );
    } else if (type === 'tEXt') {
      const nul = chunkData.indexOf(0);
      const key = nul >= 0 ? LATIN1_DECODER.decode(chunkData.subarray(0, nul)) : 'Text';
      const val = nul >= 0 ? LATIN1_DECODER.decode(chunkData.subarray(nul + 1)) : '';
      const cls = classifyText(key, val, 'metadata');
      items.push(
        makeEntry(idx++, cls.category, 'PNG tEXt', key, val, totalSize, cls.isAi, true)
      );
    } else if (type === 'iTXt') {
      const nul1 = chunkData.indexOf(0);
      const key = nul1 >= 0 ? LATIN1_DECODER.decode(chunkData.subarray(0, nul1)) : 'iTXt';
      let p = nul1 >= 0 ? nul1 + 1 : 0;
      const compFlag = p < chunkData.length ? chunkData[p++] : 0;
      if (p < chunkData.length) p++; // comp method
      const nul2 = chunkData.indexOf(0, p);
      p = nul2 >= 0 ? nul2 + 1 : p;
      const nul3 = chunkData.indexOf(0, p);
      p = nul3 >= 0 ? nul3 + 1 : p;
      const rawVal = chunkData.subarray(p);
      let decoded = '';
      if (compFlag === 1) {
        decoded = (await tryInflateZlib(rawVal)) || `${rawVal.length} bytes compressed text`;
      } else {
        decoded = TEXT_DECODER.decode(rawVal);
      }
      const cls = classifyText(key, decoded, 'metadata');
      items.push(
        makeEntry(idx++, cls.category, 'PNG iTXt', key, decoded, totalSize, cls.isAi, true)
      );
    } else if (type === 'zTXt') {
      const nul = chunkData.indexOf(0);
      const key = nul >= 0 ? LATIN1_DECODER.decode(chunkData.subarray(0, nul)) : 'zTXt';
      const rawVal = nul >= 0 && nul + 2 <= chunkData.length ? chunkData.subarray(nul + 2) : new Uint8Array();
      const decoded = (await tryInflateZlib(rawVal)) || `${rawVal.length} bytes compressed text`;
      const cls = classifyText(key, decoded, 'metadata');
      items.push(
        makeEntry(idx++, cls.category, 'PNG zTXt', key, decoded, totalSize, cls.isAi, true)
      );
    } else if (type === 'tIME') {
      let preview = 'Embedded file timestamp';
      if (len >= 7) {
        const yr = (chunkData[0] << 8) | chunkData[1];
        const mo = String(chunkData[2]).padStart(2, '0');
        const dy = String(chunkData[3]).padStart(2, '0');
        preview = `${yr}-${mo}-${dy}`;
      }
      items.push(makeEntry(idx++, 'metadata', 'PNG tIME', 'Timestamp', preview, totalSize, false, true));
    }

    offset = dataEnd + 4;
    if (type === 'IEND') break;
  }

  return { items, iccProfilePresent };
}

function stripPng(bytes: Uint8Array, preserveIcc: boolean): { out: Uint8Array; removedLocations: string[] } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const keptParts: Uint8Array[] = [bytes.subarray(0, 8)];
  const removedLocations: string[] = [];
  let offset = 8;

  while (offset + 12 <= bytes.length) {
    const len = view.getUint32(offset, false);
    const type = readAscii(bytes, offset + 4, 4);
    const chunkEnd = offset + 12 + len;
    if (chunkEnd > bytes.length) break;

    const shouldStrip =
      PNG_STRIP_CHUNKS.has(type) || (!preserveIcc && type === 'iCCP');

    if (shouldStrip) {
      removedLocations.push(`PNG ${type}`);
    } else {
      keptParts.push(bytes.subarray(offset, chunkEnd));
    }

    offset = chunkEnd;
    if (type === 'IEND') break;
  }

  const totalLen = keptParts.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const p of keptParts) {
    out.set(p, pos);
    pos += p.length;
  }
  return { out, removedLocations };
}

// ---------------------------------------------------------------------------
// JPEG parser & lossless stripper
// ---------------------------------------------------------------------------
function isIccApp2(payload: Uint8Array): boolean {
  return payload.length >= 12 && readAscii(payload, 0, 11) === 'ICC_PROFILE';
}

function inspectJpeg(bytes: Uint8Array): {
  items: FootprintEntry[];
  iccProfilePresent: boolean;
} {
  const items: FootprintEntry[] = [];
  let iccProfilePresent = false;
  let offset = 2; // skip SOI (FF D8)
  let idx = 0;

  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) break;
    while (offset < bytes.length && bytes[offset] === 0xff) offset++;
    if (offset >= bytes.length) break;
    const marker = bytes[offset++];
    if (marker === 0xda || marker === 0xd9) break; // SOS / EOI
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue; // standalone
    if (offset + 2 > bytes.length) break;
    const segLen = (bytes[offset] << 8) | bytes[offset + 1];
    if (segLen < 2 || offset + segLen > bytes.length) break;
    const payload = bytes.subarray(offset + 2, offset + segLen);
    const totalSize = segLen + 2;

    if (marker === 0xe1) {
      // APP1: EXIF or XMP
      const header = readAscii(payload, 0, Math.min(32, payload.length));
      const isXmp = header.startsWith('http://ns.adobe.com/xap/1.0');
      const isExif = header.startsWith('Exif');
      const txt = extractReadableText(payload, 12288);
      const cls = classifyText(isXmp ? 'XMP' : isExif ? 'EXIF' : 'APP1', txt, 'metadata');
      items.push(
        makeEntry(
          idx++,
          cls.category,
          'JPEG APP1',
          isXmp ? 'XMP Metadata' : isExif ? 'EXIF Metadata' : 'APP1 Segment',
          txt || `${payload.length} bytes`,
          totalSize,
          cls.isAi,
          true
        )
      );
    } else if (marker === 0xeb) {
      // APP11: JUMBF / C2PA
      const txt = extractReadableText(payload, 4096);
      items.push(
        makeEntry(
          idx++,
          'c2pa',
          'JPEG APP11',
          'C2PA / JUMBF Content Credentials',
          txt || 'Embedded Content Credentials box',
          totalSize,
          true,
          true
        )
      );
    } else if (marker === 0xed) {
      // APP13: IPTC / Photoshop
      const txt = extractReadableText(payload, 8192);
      const cls = classifyText('IPTC', txt, 'metadata');
      items.push(
        makeEntry(
          idx++,
          cls.category,
          'JPEG APP13',
          'IPTC / Photoshop Metadata',
          txt || `${payload.length} bytes`,
          totalSize,
          cls.isAi,
          true
        )
      );
    } else if (marker === 0xe2 && isIccApp2(payload)) {
      iccProfilePresent = true;
    } else if (marker === 0xec) {
      // APP12: Ducky / Picture Info
      const txt = extractReadableText(payload, 4096);
      const cls = classifyText('APP12', txt, 'metadata');
      items.push(
        makeEntry(
          idx++,
          cls.category,
          'JPEG APP12',
          'Picture Info Metadata',
          txt || `${payload.length} bytes`,
          totalSize,
          cls.isAi,
          true
        )
      );
    } else if (marker === 0xfe) {
      // COM: JPEG comment
      const txt = TEXT_DECODER.decode(payload);
      const cls = classifyText('Comment', txt, 'metadata');
      items.push(
        makeEntry(
          idx++,
          cls.category,
          'JPEG COM',
          'Comment',
          txt,
          totalSize,
          cls.isAi,
          true
        )
      );
    }

    offset += segLen;
  }

  return { items, iccProfilePresent };
}

function stripJpeg(bytes: Uint8Array, preserveIcc: boolean): { out: Uint8Array; removedLocations: string[] } {
  const kept: Uint8Array[] = [bytes.subarray(0, 2)]; // SOI
  const removedLocations: string[] = [];
  let offset = 2;

  while (offset < bytes.length) {
    const markerStart = offset;
    if (bytes[offset] !== 0xff) {
      kept.push(bytes.subarray(offset));
      break;
    }
    while (offset < bytes.length && bytes[offset] === 0xff) offset++;
    if (offset >= bytes.length) {
      kept.push(bytes.subarray(markerStart));
      break;
    }
    const marker = bytes[offset++];
    if (marker === 0xda || marker === 0xd9) {
      // Keep SOS and entire entropy-coded image stream intact
      kept.push(bytes.subarray(markerStart));
      break;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      kept.push(bytes.subarray(markerStart, offset));
      continue;
    }
    if (offset + 2 > bytes.length) {
      kept.push(bytes.subarray(markerStart));
      break;
    }
    const segLen = (bytes[offset] << 8) | bytes[offset + 1];
    const segEnd = offset + segLen;
    if (segLen < 2 || segEnd > bytes.length) {
      kept.push(bytes.subarray(markerStart));
      break;
    }
    const payload = bytes.subarray(offset + 2, segEnd);

    const isMetaStrip =
      marker === 0xe1 ||
      marker === 0xeb ||
      marker === 0xec ||
      marker === 0xed ||
      marker === 0xfe;
    const isIccStrip = marker === 0xe2 && isIccApp2(payload) && !preserveIcc;

    if (isMetaStrip || isIccStrip) {
      const label =
        marker === 0xe1
          ? 'JPEG APP1'
          : marker === 0xeb
          ? 'JPEG APP11'
          : marker === 0xec
          ? 'JPEG APP12'
          : marker === 0xed
          ? 'JPEG APP13'
          : marker === 0xfe
          ? 'JPEG COM'
          : 'JPEG APP2 (ICC)';
      removedLocations.push(label);
    } else {
      kept.push(bytes.subarray(markerStart, segEnd));
    }

    offset = segEnd;
  }

  const totalLen = kept.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const p of kept) {
    out.set(p, pos);
    pos += p.length;
  }
  return { out, removedLocations };
}

// ---------------------------------------------------------------------------
// WebP RIFF parser & lossless stripper
// ---------------------------------------------------------------------------
const WEBP_STRIP_CHUNKS = new Set(['EXIF', 'XMP ', 'C2PA', 'JUMB']);

function inspectWebp(bytes: Uint8Array): {
  items: FootprintEntry[];
  iccProfilePresent: boolean;
} {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const items: FootprintEntry[] = [];
  let iccProfilePresent = false;
  let offset = 12;
  let idx = 0;

  while (offset + 8 <= bytes.length) {
    const type = readAscii(bytes, offset, 4);
    const size = view.getUint32(offset + 4, true);
    const padded = size + (size & 1);
    const dataStart = offset + 8;
    const chunkEnd = Math.min(bytes.length, dataStart + padded);
    const payload = bytes.subarray(dataStart, Math.min(bytes.length, dataStart + size));
    const totalSize = chunkEnd - offset;

    if (type === 'ICCP') {
      iccProfilePresent = true;
    } else if (type === 'C2PA' || type === 'JUMB') {
      const txt = extractReadableText(payload, 4096);
      items.push(
        makeEntry(
          idx++,
          'c2pa',
          `WebP ${type}`,
          'C2PA / JUMBF Content Credentials',
          txt || 'Embedded Content Credentials box',
          totalSize,
          true,
          true
        )
      );
    } else if (type === 'EXIF' || type === 'XMP ') {
      const txt = extractReadableText(payload, 12288);
      const cls = classifyText(type.trim(), txt, 'metadata');
      items.push(
        makeEntry(
          idx++,
          cls.category,
          `WebP ${type.trim()}`,
          type === 'XMP ' ? 'XMP Metadata' : 'EXIF Metadata',
          txt || `${size} bytes`,
          totalSize,
          cls.isAi,
          true
        )
      );
    }

    offset = chunkEnd;
  }

  return { items, iccProfilePresent };
}

function stripWebp(bytes: Uint8Array, preserveIcc: boolean): { out: Uint8Array; removedLocations: string[] } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const chunks: Uint8Array[] = [];
  const removedLocations: string[] = [];
  let offset = 12;
  let hasExif = false;
  let hasXmp = false;
  let hasIcc = false;

  while (offset + 8 <= bytes.length) {
    const type = readAscii(bytes, offset, 4);
    const size = view.getUint32(offset + 4, true);
    const padded = size + (size & 1);
    const chunkEnd = Math.min(bytes.length, offset + 8 + padded);
    const shouldStrip = WEBP_STRIP_CHUNKS.has(type) || (!preserveIcc && type === 'ICCP');

    if (shouldStrip) {
      removedLocations.push(`WebP ${type.trim()}`);
    } else {
      const copy = new Uint8Array(bytes.subarray(offset, chunkEnd));
      if (type === 'EXIF') hasExif = true;
      if (type === 'XMP ') hasXmp = true;
      if (type === 'ICCP') hasIcc = true;
      chunks.push(copy);
    }

    offset = chunkEnd;
  }

  // Keep VP8X feature flags synchronized with remaining metadata chunks
  for (const ch of chunks) {
    if (readAscii(ch, 0, 4) === 'VP8X' && ch.length >= 12) {
      let flags = ch[8];
      if (!hasExif) flags &= ~0x08;
      if (!hasXmp) flags &= ~0x04;
      if (!hasIcc) flags &= ~0x20;
      ch[8] = flags;
    }
  }

  const bodyLen = chunks.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(12 + bodyLen);
  out.set(bytes.subarray(0, 12), 0);
  const outView = new DataView(out.buffer);
  outView.setUint32(4, 4 + bodyLen, true); // RIFF payload size = 'WEBP' + chunks

  let pos = 12;
  for (const ch of chunks) {
    out.set(ch, pos);
    pos += ch.length;
  }
  return { out, removedLocations };
}

// ---------------------------------------------------------------------------
// MP4 / MOV ISO BMFF parser & safe equal-length `free` box stripper
// ---------------------------------------------------------------------------
interface Mp4BoxSpan {
  type: string;
  start: number;
  headerSize: number;
  end: number;
  uuid?: string;
}

function readMp4BoxHeader(bytes: Uint8Array, view: DataView, offset: number, limit: number): Mp4BoxSpan | null {
  if (offset + 8 > limit) return null;
  let size = view.getUint32(offset, false);
  const type = readAscii(bytes, offset + 4, 4);
  let headerSize = 8;

  if (size === 1) {
    if (offset + 16 > limit) return null;
    const hi = view.getUint32(offset + 8, false);
    const lo = view.getUint32(offset + 12, false);
    size = hi * 0x100000000 + lo;
    headerSize = 16;
  } else if (size === 0) {
    size = limit - offset;
  }

  if (size < headerSize || offset + size > limit) return null;
  let uuid: string | undefined;
  if (type === 'uuid' && headerSize + 16 <= size) {
    uuid = bytesToHex(bytes, offset + headerSize, 16);
  }
  return { type, start: offset, headerSize, end: offset + size, uuid };
}

function inspectMp4(bytes: Uint8Array): FootprintEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const items: FootprintEntry[] = [];
  let idx = 0;

  const walk = (start: number, end: number, path: string, depth: number) => {
    if (depth > 4) return;
    let offset = start;
    while (offset < end) {
      const box = readMp4BoxHeader(bytes, view, offset, end);
      if (!box) break;
      const boxPath = path ? `${path}/${box.type}` : box.type;
      const payloadStart = box.start + box.headerSize;
      const payload = bytes.subarray(payloadStart, box.end);
      const totalSize = box.end - box.start;

      if (box.type === 'uuid' && box.uuid) {
        const isC2pa = box.uuid === UUID_C2PA;
        const isXmp = box.uuid === UUID_XMP || box.uuid === UUID_ADOBE_XMP_ALT;
        const txt = extractReadableText(payload.subarray(16), 8192);
        if (isC2pa || /c2pa|jumbf|contentauth/i.test(txt)) {
          items.push(
            makeEntry(
              idx++,
              'c2pa',
              `MP4 ${boxPath}`,
              'C2PA / JUMBF Content Credentials',
              txt || `UUID ${box.uuid}`,
              totalSize,
              true,
              true
            )
          );
        } else if (isXmp || /<x:xmpmeta|digitalSourceType/i.test(txt)) {
          const cls = classifyText('XMP', txt, 'metadata');
          items.push(
            makeEntry(
              idx++,
              cls.category,
              `MP4 ${boxPath}`,
              'XMP Metadata Box',
              txt || `UUID ${box.uuid}`,
              totalSize,
              cls.isAi,
              true
            )
          );
        }
      } else if (box.type === 'udta' || (box.type === 'meta' && path.endsWith('moov'))) {
        const txt = extractReadableText(payload, 12288);
        const cls = classifyText(box.type, txt, 'container');
        items.push(
          makeEntry(
            idx++,
            cls.category,
            `MP4 ${boxPath}`,
            box.type === 'udta' ? 'User Data & Tool Tags' : 'Container Metadata (meta)',
            txt || `${payload.length} bytes container metadata`,
            totalSize,
            cls.isAi,
            true
          )
        );
      } else if (box.type === 'moov' || box.type === 'trak') {
        walk(payloadStart, box.end, boxPath, depth + 1);
      }

      offset = box.end;
    }
  };

  walk(0, bytes.length, '', 0);
  return items;
}

// Safely neutralizes metadata boxes by replacing their type with `free` and zeroing payload
// bytes of the exact same length so `stco`/`co64` chunk offsets remain 100% valid.
function stripMp4(bytes: Uint8Array): { out: Uint8Array; removedLocations: string[] } {
  const out = new Uint8Array(bytes);
  const view = new DataView(out.buffer);
  const removedLocations: string[] = [];

  const neutralize = (box: Mp4BoxSpan, label: string) => {
    out[box.start + 4] = 0x66; // f
    out[box.start + 5] = 0x72; // r
    out[box.start + 6] = 0x65; // e
    out[box.start + 7] = 0x65; // e
    out.fill(0, box.start + box.headerSize, box.end);
    removedLocations.push(label);
  };

  const walk = (start: number, end: number, path: string, depth: number) => {
    if (depth > 4) return;
    let offset = start;
    while (offset < end) {
      const box = readMp4BoxHeader(out, view, offset, end);
      if (!box) break;
      const boxPath = path ? `${path}/${box.type}` : box.type;
      const payloadStart = box.start + box.headerSize;

      if (box.type === 'uuid' && box.uuid) {
        const isC2pa = box.uuid === UUID_C2PA;
        const isXmp = box.uuid === UUID_XMP || box.uuid === UUID_ADOBE_XMP_ALT;
        if (isC2pa || isXmp) {
          neutralize(box, `MP4 ${boxPath}`);
          offset = box.end;
          continue;
        }
        const txt = extractReadableText(out.subarray(payloadStart + 16, box.end), 4096);
        if (/c2pa|jumbf|<x:xmpmeta|digitalSourceType|synth[\s_-]?id/i.test(txt)) {
          neutralize(box, `MP4 ${boxPath}`);
          offset = box.end;
          continue;
        }
      } else if (box.type === 'udta' || (box.type === 'meta' && path.endsWith('moov'))) {
        neutralize(box, `MP4 ${boxPath}`);
        offset = box.end;
        continue;
      } else if (box.type === 'moov' || box.type === 'trak') {
        walk(payloadStart, box.end, boxPath, depth + 1);
      }

      offset = box.end;
    }
  };

  walk(0, out.length, '', 0);
  return { out, removedLocations };
}

// Lightweight WebM header inspection (reports detectable strings, non-destructive)
function inspectWebm(bytes: Uint8Array): FootprintEntry[] {
  const sample = extractReadableText(bytes.subarray(0, Math.min(bytes.length, 65536)), 16384);
  const items: FootprintEntry[] = [];
  if (AI_PATTERN.test(sample)) {
    const match = sample.match(AI_PATTERN);
    items.push(
      makeEntry(
        0,
        'container',
        'WebM Header',
        'Detected Tool / AI String',
        match ? `Matched "${match[0]}" in WebM container header` : 'AI tool reference found',
        bytes.length,
        true,
        false
      )
    );
  }
  return items;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------
export function stripOutputNameFor(fileName: string, container: FootprintReport['container']): string {
  const base = fileName.replace(/\.[^.]+$/, '') || 'media';
  const extMatch = fileName.match(/\.([^.]+)$/);
  const ext = extMatch
    ? extMatch[1].toLowerCase()
    : container === 'JPEG'
    ? 'jpg'
    : container === 'WebP'
    ? 'webp'
    : container === 'MP4/MOV'
    ? 'mp4'
    : container === 'WebM'
    ? 'webm'
    : 'png';
  return `${base}-clean-meta.${ext}`;
}

export async function inspectMediaFootprints(file: File | Blob, nameOverride?: string): Promise<FootprintReport> {
  const fileName = nameOverride || (file instanceof File ? file.name : 'media');
  const mime = file.type || '';
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const { container, mediaType, outMime } = detectContainer(bytes, fileName, mime);

  let items: FootprintEntry[] = [];
  let iccProfilePresent = false;
  let supportedForLosslessStrip = false;

  if (container === 'PNG') {
    const res = await inspectPng(bytes);
    items = res.items;
    iccProfilePresent = res.iccProfilePresent;
    supportedForLosslessStrip = true;
  } else if (container === 'JPEG') {
    const res = inspectJpeg(bytes);
    items = res.items;
    iccProfilePresent = res.iccProfilePresent;
    supportedForLosslessStrip = true;
  } else if (container === 'WebP') {
    const res = inspectWebp(bytes);
    items = res.items;
    iccProfilePresent = res.iccProfilePresent;
    supportedForLosslessStrip = true;
  } else if (container === 'MP4/MOV') {
    items = inspectMp4(bytes);
    supportedForLosslessStrip = true;
  } else if (container === 'WebM') {
    items = inspectWebm(bytes);
    supportedForLosslessStrip = false;
  }

  const removableItems = items.filter((it) => it.removable);
  const aiIndicatorCount = items.filter((it) => it.isAiIndicator).length;
  const synthidHeaderCount = items.filter((it) =>
    SYNTHID_HEADER_PATTERN.test(`${it.location} ${it.key} ${it.preview}`)
  ).length;
  const removableBytes = removableItems.reduce((sum, it) => sum + it.byteSize, 0);

  return {
    fileName,
    mediaType,
    container,
    mime: outMime,
    originalBytes: bytes.length,
    items,
    aiIndicatorCount,
    removableCount: removableItems.length,
    removableBytes,
    c2paPresent: items.some((it) => it.category === 'c2pa'),
    promptMetadataPresent: items.some((it) => it.category === 'prompt'),
    aiLabelPresent: items.some((it) => it.isAiIndicator && it.category === 'metadata'),
    synthidHeaderPresent: synthidHeaderCount > 0,
    synthidHeaderCount,
    iccProfilePresent,
    supportedForLosslessStrip,
    untouchedNotices: [...DEFAULT_UNTOUCHED_NOTICES],
    scannedAt: new Date().toISOString(),
  };
}

export async function stripMediaFootprints(
  file: File | Blob,
  options: { preserveIcc?: boolean; fileName?: string } = {}
): Promise<FootprintStripResult> {
  const preserveIcc = options.preserveIcc ?? true;
  const fileName = options.fileName || (file instanceof File ? file.name : 'media');
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const { container, outMime } = detectContainer(bytes, fileName, file.type || '');

  let outBytes: Uint8Array = bytes;
  let removedLocations: string[] = [];

  if (container === 'PNG') {
    const res = stripPng(bytes, preserveIcc);
    outBytes = res.out;
    removedLocations = res.removedLocations;
  } else if (container === 'JPEG') {
    const res = stripJpeg(bytes, preserveIcc);
    outBytes = res.out;
    removedLocations = res.removedLocations;
  } else if (container === 'WebP') {
    const res = stripWebp(bytes, preserveIcc);
    outBytes = res.out;
    removedLocations = res.removedLocations;
  } else if (container === 'MP4/MOV') {
    const res = stripMp4(bytes);
    outBytes = res.out;
    removedLocations = res.removedLocations;
  } else {
    throw new Error('strip_unsupported');
  }

  const blob = toExactBlob(outBytes, outMime);
  const outputName = stripOutputNameFor(fileName, container);
  const verificationReport = await inspectMediaFootprints(blob, outputName);

  const preservedItems = ['Original pixel/video quality (zero re-encoding)'];
  if (container === 'MP4/MOV') {
    preservedItems.push('Original audio tracks, frame rate, and chunk offsets');
  } else {
    preservedItems.push('Original resolution and pixel dimensions');
    if (preserveIcc) preservedItems.push('ICC color profile (if present)');
  }

  return {
    blob,
    outputName,
    container,
    originalBytes: bytes.length,
    outputBytes: outBytes.length,
    bytesRemoved: Math.max(0, bytes.length - outBytes.length),
    removedCount: removedLocations.length,
    preservedIcc: preserveIcc,
    preservedItems,
    removedLocations,
    verificationReport,
  };
}

function toExactBlob(bytes: Uint8Array, mime: string): Blob {
  const ab = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(ab).set(bytes);
  return new Blob([ab], { type: mime });
}

// Fast binary sanitize helper applied to canvas-exported image blobs inside Studio
export async function sanitizeExportedImageBlob(
  blob: Blob,
  mime: string,
  fileName: string
): Promise<Blob> {
  try {
    const buf = await blob.arrayBuffer();
    const bytes = new Uint8Array(buf);
    const { container } = detectContainer(bytes, fileName, mime);
    if (container === 'PNG') return toExactBlob(stripPng(bytes, true).out, mime);
    if (container === 'JPEG') return toExactBlob(stripJpeg(bytes, true).out, mime);
    if (container === 'WebP') return toExactBlob(stripWebp(bytes, true).out, mime);
  } catch {
    // non-fatal; return original canvas blob
  }
  return blob;
}

export function createSampleFootprintReport(): FootprintReport {
  const items: FootprintEntry[] = [
    {
      id: 'sample-c2pa',
      category: 'c2pa',
      location: 'PNG caBX',
      key: 'C2PA / JUMBF Manifest',
      preview: 'Claim generator: Google Gemini / Imagen · SynthID header assertion · DigitalSourceType: trainedAlgorithmicMedia',
      byteSize: 18420,
      isAiIndicator: true,
      removable: true,
      status: 'detected',
    },
    {
      id: 'sample-prompt',
      category: 'prompt',
      location: 'PNG tEXt',
      key: 'parameters',
      preview: 'cinematic portrait at dusk, soft amber rim light · Steps: 28, Sampler: DPM++ 2M, CFG scale: 6.5',
      byteSize: 642,
      isAiIndicator: true,
      removable: true,
      status: 'detected',
    },
    {
      id: 'sample-xmp',
      category: 'metadata',
      location: 'PNG iTXt',
      key: 'XML:com.adobe.xmp',
      preview: 'xmp:CreatorTool="ComfyUI" · iptc:DigitalSourceType="trainedAlgorithmicMedia"',
      byteSize: 1184,
      isAiIndicator: true,
      removable: true,
      status: 'detected',
    },
    {
      id: 'sample-exif',
      category: 'metadata',
      location: 'PNG eXIf',
      key: 'Software',
      preview: 'Generated with Stable Diffusion XL pipeline',
      byteSize: 214,
      isAiIndicator: true,
      removable: true,
      status: 'detected',
    },
  ];
  return {
    fileName: 'example-ai-render.png',
    mediaType: 'image',
    container: 'PNG',
    mime: 'image/png',
    originalBytes: 2485120,
    items,
    aiIndicatorCount: 4,
    removableCount: 4,
    removableBytes: 20460,
    c2paPresent: true,
    promptMetadataPresent: true,
    aiLabelPresent: true,
    synthidHeaderPresent: true,
    synthidHeaderCount: 1,
    iccProfilePresent: true,
    supportedForLosslessStrip: true,
    untouchedNotices: [...DEFAULT_UNTOUCHED_NOTICES],
    scannedAt: new Date().toISOString(),
  };
}
