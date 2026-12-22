import { CONFIG } from './config.js';
import { packJson, unpackJson, crc32Hex } from './codec.js';
import { normalizeStudentId } from './util.js';

const PUBLIC_URL_KEY = 'samee_quiz_public_url_v1';
const RESULT_PREFIX = 'SQR1';

// ===== ĐỊA CHỈ WEB CỦA LỚP (để tạo link gửi học sinh) =====
function normalizeBaseUrl(url) {
  let u = String(url || '').trim();
  if (!u) return '';
  if (!/^https?:\/\//i.test(u)) u = `https://${u}`;
  u = u.split('#')[0].split('?')[0];
  u = u.replace(/\/(index|dashboard|editor)\.html$/i, '/');
  if (!u.endsWith('/')) u += '/';
  return u;
}

export function isLocalAddress() {
  const h = location.hostname;
  return location.protocol === 'file:' || h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || /^192\.168\./.test(h) || /^10\./.test(h);
}

export function getSavedPublicUrl() {
  return localStorage.getItem(PUBLIC_URL_KEY) || '';
}

export function savePublicUrl(url) {
  const norm = normalizeBaseUrl(url);
  if (norm) localStorage.setItem(PUBLIC_URL_KEY, norm);
  else localStorage.removeItem(PUBLIC_URL_KEY);
  return norm;
}

// Trả về { url, reliable }: reliable=false nghĩa là đang chạy trên máy cá nhân nên học sinh không mở được
export function getPublicBaseUrl() {
  const saved = getSavedPublicUrl();
  if (saved) return { url: saved, reliable: true };
  const cfg = normalizeBaseUrl(CONFIG.PUBLIC_URL);
  if (cfg) return { url: cfg, reliable: true };
  const here = normalizeBaseUrl(`${location.origin}${location.pathname}`);
  return { url: here, reliable: !isLocalAddress() };
}

// ===== LINK ĐỀ =====
export function compactTest(t) {
  return {
    v: 1,
    i: t.testId,
    g: String(t.grade || ''),
    s: t.subject || '',
    c: t.chapter || '',
    t: t.title || '',
    d: t.date || '',
    m: Number(t.timeLimitMinutes) || 15,
    q: (t.questions || []).map((q) => [
      q.tag || '',
      q.question || '',
      Array.isArray(q.options) ? q.options : [],
      Number(q.answer) || 0,
      q.explanation || ''
    ])
  };
}

export function expandTest(o) {
  if (!o || typeof o !== 'object' || !Array.isArray(o.q)) throw new Error('Link đề không hợp lệ.');
  return {
    testId: o.i,
    grade: o.g,
    subject: o.s,
    chapter: o.c,
    title: o.t,
    date: o.d,
    timeLimitMinutes: o.m,
    questions: o.q.map((row, idx) => ({
      id: `q${idx + 1}`,
      type: 'mcq',
      tag: row[0] || '',
      question: row[1] || '',
      options: Array.isArray(row[2]) ? row[2] : [],
      answer: Number(row[3]) || 0,
      explanation: row[4] || ''
    }))
  };
}

export async function buildTestLink(test) {
  const packed = await packJson(compactTest(test));
  const base = getPublicBaseUrl();
  return { link: `${base.url}index.html#t=${packed}`, reliable: base.reliable, length: base.url.length + 12 + packed.length };
}

export function buildTestMessage(test, link) {
  const mins = Number(test.timeLimitMinutes) || 15;
  return [
    `📝 Bài kiểm tra: ${test.title}`,
    `${test.subject} ${test.grade} • ${test.questions.length} câu • ${mins} phút`,
    '',
    'Bấm vào link để làm bài (nên mở bằng Safari/Chrome):',
    link
  ].join('\n');
}

// Nhận link đầy đủ, phần sau #t=, hoặc chỉ đoạn mã
export async function parseTestFromText(text) {
  const m = String(text || '').match(/[#&]t=([A-Za-z0-9_-]+)/) || String(text || '').trim().match(/^([zp][A-Za-z0-9_-]{20,})$/);
  if (!m) throw new Error('Không tìm thấy mã đề trong nội dung này.');
  return expandTest(await unpackJson(m[1]));
}

export async function parseTestFromHash(hash) {
  const m = String(hash || '').match(/^#t=([A-Za-z0-9_-]+)$/);
  if (!m) return null;
  return expandTest(await unpackJson(m[1]));
}

// ===== TIN NHẮN KẾT QUẢ =====
export async function encodeResultToken(row) {
  const packed = await packJson({
    v: 1,
    i: normalizeStudentId(row.studentId),
    n: row.studentName || '',
    ts: row.timestamp,
    T: row.testId,
    ti: row.testTitle || '',
    g: String(row.grade || ''),
    s: row.subject || '',
    c: row.chapter || '',
    sc: Number(row.score) || 0,
    to: Number(row.total) || 0,
    w: row.wrongTags || '',
    a: row.answersJson || '{}'
  });
  return `${RESULT_PREFIX}.${packed}.${crc32Hex(packed)}`;
}

function decodedToRow(o) {
  return {
    timestamp: o.ts,
    studentId: normalizeStudentId(o.i),
    studentName: o.n || '',
    grade: String(o.g || ''),
    subject: o.s || '',
    chapter: o.c || '',
    testId: o.T,
    testTitle: o.ti || '',
    score: Number(o.sc) || 0,
    total: Number(o.to) || 0,
    wrongTags: o.w || '',
    answersJson: typeof o.a === 'string' ? o.a : JSON.stringify(o.a || {})
  };
}

// Tìm mọi mã kết quả trong một đoạn tin nhắn dán vào. Trả về { rows, bad, found }
export async function parseResultsFromText(text) {
  const rows = [];
  let bad = 0;
  const candidates = String(text || '').match(/SQR\d\.[A-Za-z0-9_.-]+/g) || [];
  for (const cand of candidates) {
    const parts = cand.split('.');
    if (parts.length !== 3 || parts[0] !== RESULT_PREFIX || crc32Hex(parts[1]) !== parts[2]) {
      bad += 1;
      continue;
    }
    try {
      const row = decodedToRow(await unpackJson(parts[1]));
      if (!row.timestamp || !row.studentId || !row.testId) throw new Error('thiếu dữ liệu');
      rows.push(row);
    } catch {
      bad += 1;
    }
  }
  return { rows, bad, found: candidates.length };
}

function fmtScore10(r) {
  return Number(r.total) ? ((Number(r.score) / Number(r.total)) * 10).toFixed(1) : '0.0';
}

export async function buildResultMessage(rows) {
  const first = rows[0] || {};
  const lines = ['📊 KẾT QUẢ SAMEE QUIZ', `${normalizeStudentId(first.studentId)}${first.studentName ? ' — ' + first.studentName : ''}`];
  rows.forEach((r) => {
    const d = new Date(r.timestamp);
    const dd = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
    lines.push(`• ${r.testTitle}: ${fmtScore10(r)}/10 (${r.score}/${r.total} câu) — ${dd}`);
  });
  lines.push('', 'Mã kết quả (giữ nguyên, thầy/cô dán vào app để nhập):');
  for (const r of rows) lines.push(await encodeResultToken(r));
  return lines.join('\n');
}

// ===== GỬI VĂN BẢN: mở khung chia sẻ của điện thoại, hoặc sao chép nếu không hỗ trợ =====
export async function copyText(text) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // thử cách dự phòng bên dưới
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

// Trả về { ok, method: 'share' | 'copy', reason? }
export async function shareText(text, title = '') {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ text, title });
      return { ok: true, method: 'share' };
    } catch (err) {
      if (err && err.name === 'AbortError') return { ok: false, reason: 'cancelled' };
    }
  }
  const copied = await copyText(text);
  return copied ? { ok: true, method: 'copy' } : { ok: false, reason: 'failed' };
}

// Trình duyệt tích hợp của Zalo / Messenger / Facebook... lưu dữ liệu tách riêng khỏi Safari/Chrome
export function detectInAppBrowser() {
  const ua = navigator.userAgent || '';
  if (/Zalo/i.test(ua)) return 'Zalo';
  if (/FBAN|FBAV|FB_IAB|Messenger/i.test(ua)) return 'Messenger/Facebook';
  if (/Instagram/i.test(ua)) return 'Instagram';
  if (/Line\//i.test(ua)) return 'Line';
  if (/TikTok|musical_ly|BytedanceWebview/i.test(ua)) return 'TikTok';
  return '';
}
