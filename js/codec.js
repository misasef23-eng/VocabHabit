// Mã hóa dữ liệu thành chuỗi ngắn để gửi qua tin nhắn / link (không cần máy chủ)
// Dữ liệu: JSON -> nén deflate -> base64url. Có chữ cái đầu cho biết kiểu nén:
//   "z" = đã nén (deflate-raw), "p" = không nén (trình duyệt cũ không hỗ trợ CompressionStream)

const enc = new TextEncoder();
const dec = new TextDecoder();

export function bytesToB64Url(bytes) {
  let bin = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function b64UrlToBytes(str) {
  const b64 = String(str).replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

async function streamTransform(bytes, transform) {
  const stream = new Blob([bytes]).stream().pipeThrough(transform);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export function canCompress() {
  return typeof CompressionStream === 'function' && typeof DecompressionStream === 'function';
}

export async function packJson(obj) {
  const raw = enc.encode(JSON.stringify(obj));
  if (canCompress()) {
    try {
      const zipped = await streamTransform(raw, new CompressionStream('deflate-raw'));
      return `z${bytesToB64Url(zipped)}`;
    } catch {
      // rơi xuống dạng không nén
    }
  }
  return `p${bytesToB64Url(raw)}`;
}

export async function unpackJson(packed) {
  const kind = packed[0];
  const bytes = b64UrlToBytes(packed.slice(1));
  if (kind === 'p') return JSON.parse(dec.decode(bytes));
  if (kind === 'z') {
    if (!canCompress()) throw new Error('Trình duyệt quá cũ để giải nén đề. Hãy cập nhật Safari/Chrome.');
    const raw = await streamTransform(bytes, new DecompressionStream('deflate-raw'));
    return JSON.parse(dec.decode(raw));
  }
  throw new Error('Mã không đúng định dạng.');
}

// CRC32 để phát hiện mã bị cắt/thiếu ký tự khi sao chép từ tin nhắn
export function crc32Hex(str) {
  let crc = 0xffffffff;
  for (let i = 0; i < str.length; i += 1) {
    crc ^= str.charCodeAt(i);
    for (let k = 0; k < 8; k += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return ((crc ^ 0xffffffff) >>> 0).toString(16).padStart(8, '0');
}
