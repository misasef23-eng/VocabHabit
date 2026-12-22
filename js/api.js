import { CONFIG } from './config.js';
import { normalizeStudentId } from './util.js';

const LOCAL_KEY = 'samee_quiz_submissions_v1';
const PROFILE_KEY = 'samee_quiz_student_profile_v1';
const ROLE_KEY = 'samee_quiz_role_v1';
const CUSTOM_TESTS_KEY = 'samee_quiz_custom_tests_v1';
const SENT_KEY = 'samee_quiz_sent_v2';
const DRAFTS_KEY = 'samee_quiz_drafts_v1';

// ===== VAI TRÒ (HỌC SINH / GIÁO VIÊN) =====
export function getUserRole() {
  const role = localStorage.getItem(ROLE_KEY);
  return role === 'teacher' ? 'teacher' : 'student';
}

export function setUserRole(role) {
  if (role !== 'teacher' && role !== 'student') return;
  localStorage.setItem(ROLE_KEY, role);
  window.dispatchEvent(new CustomEvent('samee:role-change', { detail: { role } }));
}

// ===== HỒ SƠ HỌC SINH =====
export function getSavedProfile() {
  try {
    return JSON.parse(localStorage.getItem(PROFILE_KEY) || '{}');
  } catch {
    return {};
  }
}

export function saveProfile(studentId, studentName) {
  localStorage.setItem(
    PROFILE_KEY,
    JSON.stringify({ studentId: normalizeStudentId(studentId), studentName })
  );
}

// ===== TIỆN ÍCH CHIA SẺ & TẢI FILE JSON (ZALO / MESSENGER / IPHONE) =====
export function downloadJsonFile(filename, dataObj) {
  const jsonText = JSON.stringify(dataObj, null, 2);
  const blob = new Blob([jsonText], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

export async function shareJsonFile(filename, dataObj) {
  const jsonText = JSON.stringify(dataObj, null, 2);

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function' && typeof File === 'function') {
    const candidates = [
      new File([jsonText], filename, { type: 'application/json' }),
      new File([jsonText], filename, { type: 'text/plain' })
    ];

    for (const file of candidates) {
      const canShareFile =
        typeof navigator.canShare === 'function' ? navigator.canShare({ files: [file] }) : true;
      if (!canShareFile) continue;

      try {
        await navigator.share({
          files: [file],
          title: filename
        });
        return { ok: true, method: 'share' };
      } catch (err) {
        if (err && err.name === 'AbortError') {
          return { ok: false, reason: 'cancelled' };
        }
      }
    }
  }

  downloadJsonFile(filename, dataObj);
  return { ok: true, method: 'download' };
}

// ===== QUẢN LÝ FILE ĐỀ THI (LƯU TRÊN THIẾT BỊ, CHIA SẺ & NHẬP TỪ ZALO/MESS) =====
export function getCustomTests() {
  try {
    const list = JSON.parse(localStorage.getItem(CUSTOM_TESTS_KEY) || '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function saveCustomTests(list) {
  localStorage.setItem(CUSTOM_TESTS_KEY, JSON.stringify(list));
}

function normalizeCustomTest(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.questions)) return null;
  const nowDate = new Date().toISOString().slice(0, 10);
  const testId = String(raw.testId || `DE-${Date.now()}`).trim();
  return {
    testId,
    grade: String(raw.grade || '12'),
    subject: String(raw.subject || 'Toán'),
    chapter: String(raw.chapter || 'Chủ đề chung').trim(),
    title: String(raw.title || 'Đề kiểm tra').trim(),
    date: String(raw.date || nowDate),
    timeLimitMinutes: Math.max(1, Number(raw.timeLimitMinutes) || 15),
    questionsCount: raw.questions.length,
    questions: raw.questions.map((q, idx) => ({
      id: q.id || `q${idx + 1}`,
      type: q.type || 'mcq',
      tag: String(q.tag || '').trim(),
      question: String(q.question || '').trim(),
      options: Array.isArray(q.options) ? q.options.map((o) => String(o ?? '').trim()) : [],
      answer: Number(q.answer) || 0,
      explanation: String(q.explanation || '').trim()
    })),
    updatedAt: new Date().toISOString(),
    source: 'local'
  };
}

export function upsertCustomTest(rawTest) {
  const normalized = normalizeCustomTest(rawTest);
  if (!normalized) return null;
  const current = getCustomTests();
  const idx = current.findIndex((t) => t.testId === normalized.testId);
  if (idx >= 0) {
    current[idx] = normalized;
  } else {
    current.push(normalized);
  }
  saveCustomTests(current);
  return normalized;
}

export function deleteCustomTest(testId) {
  const next = getCustomTests().filter((t) => t.testId !== testId);
  saveCustomTests(next);
  return next;
}

export function importCustomTestsFromJson(parsed) {
  let rawList = [];
  if (Array.isArray(parsed)) {
    rawList = parsed;
  } else if (parsed && Array.isArray(parsed.tests)) {
    rawList = parsed.tests;
  } else if (parsed && Array.isArray(parsed.questions)) {
    rawList = [parsed];
  } else {
    return { added: 0, updated: 0, imported: [] };
  }

  const current = getCustomTests();
  let added = 0;
  let updated = 0;
  const imported = [];

  rawList.forEach((raw) => {
    const normalized = normalizeCustomTest(raw);
    if (!normalized) return;
    const idx = current.findIndex((t) => t.testId === normalized.testId);
    if (idx >= 0) {
      current[idx] = normalized;
      updated += 1;
    } else {
      current.push(normalized);
      added += 1;
    }
    imported.push(normalized);
  });

  saveCustomTests(current);
  return { added, updated, imported };
}

function buildTestFilename(testObj) {
  const slug = String(testObj.testId || testObj.title || 'de-thi')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `samee-de-${slug || 'kiem-tra'}.json`;
}

export async function shareTestFile(testObj) {
  const clean = normalizeCustomTest(testObj);
  if (!clean) return { ok: false };
  const { source, updatedAt, ...exportPayload } = clean;
  return shareJsonFile(buildTestFilename(clean), exportPayload);
}

export function downloadTestFile(testObj) {
  const clean = normalizeCustomTest(testObj);
  if (!clean) return false;
  const { source, updatedAt, ...exportPayload } = clean;
  return downloadJsonFile(buildTestFilename(clean), exportPayload);
}

export async function shareAllCustomTests() {
  const list = getCustomTests().map(({ source, updatedAt, ...rest }) => rest);
  if (!list.length) {
    alert('Kho đề của bạn chưa có đề nào để chia sẻ.');
    return { ok: false };
  }
  const dateTag = new Date().toISOString().slice(0, 10);
  return shareJsonFile(`samee-bo-de-${dateTag}.json`, {
    app: 'SAMEE Quiz',
    exportedAt: new Date().toISOString(),
    tests: list
  });
}

// ===== KẾT QUẢ BÀI LÀM =====
export function getLocalResults() {
  let list = [];
  try {
    list = JSON.parse(localStorage.getItem(LOCAL_KEY) || '[]');
  } catch {
    list = [];
  }
  if (!Array.isArray(list)) return [];
  // Chuẩn hóa mã HS (HS01 / hs01 / "HS 01" là cùng một em)
  return list.map((r) => ({ ...r, studentId: normalizeStudentId(r.studentId) }));
}

function saveLocal(list) {
  localStorage.setItem(LOCAL_KEY, JSON.stringify(list));
}

export function getRowKey(r) {
  return `${r.timestamp}_${r.studentId}_${r.testId}`;
}

export async function submitResult(rawPayload) {
  const payload = { ...rawPayload, studentId: normalizeStudentId(rawPayload.studentId) };
  if (CONFIG.STORAGE_MODE === 'local') {
    const current = getLocalResults();
    current.push({
      ...payload,
      wrongTags: (payload.wrongTags || []).join(', '),
      answersJson: JSON.stringify(payload.answers || {})
    });
    saveLocal(current);
    return { ok: true, mode: 'local' };
  }

  // Trạng thái chờ cho Google Sheets
  const res = await fetch(CONFIG.API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload)
  });
  return res.json();
}

export async function fetchAllResults() {
  if (CONFIG.STORAGE_MODE === 'local') {
    return getLocalResults();
  }

  const res = await fetch(`${CONFIG.API_URL}?action=getAll`);
  const json = await res.json();
  return json.ok ? json.data : [];
}

// ===== THEO DÕI BÀI NÀO ĐÃ GỬI CHO GIÁO VIÊN (để nhắc & để gửi đúng phần chưa gửi) =====
function readSent() {
  try {
    const m = JSON.parse(localStorage.getItem(SENT_KEY) || '{}');
    return m && typeof m === 'object' ? m : {};
  } catch {
    return {};
  }
}

export function markRowsSent(rows) {
  const map = readSent();
  const now = new Date().toISOString();
  rows.forEach((r) => {
    map[getRowKey(r)] = now;
  });
  try {
    localStorage.setItem(SENT_KEY, JSON.stringify(map));
  } catch {
    // Bỏ qua lỗi dung lượng
  }
}

// Các bài chưa gửi, cũ nhất xếp trước
export function getPendingRows(studentId = '') {
  const sid = normalizeStudentId(studentId);
  const sent = readSent();
  return getLocalResults()
    .filter((r) => (!sid || r.studentId === sid) && !sent[getRowKey(r)])
    .sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
}

export function getExportStatus(studentId = '') {
  const sid = normalizeStudentId(studentId);
  const total = getLocalResults().filter((r) => !sid || r.studentId === sid).length;
  const pendingRows = getPendingRows(sid);
  const oldest = pendingRows.length ? new Date(pendingRows[0].timestamp).getTime() : null;
  const oldestPendingDays = oldest === null ? null : Math.floor((Date.now() - oldest) / 86400000);
  return { total, pending: pendingRows.length, oldestPendingDays };
}

// Xin trình duyệt giữ dữ liệu bền (hạn chế bị xóa khi đầy bộ nhớ / dọn dẹp). Không đảm bảo 100%.
export async function requestPersistentStorage() {
  try {
    if (navigator.storage && typeof navigator.storage.persist === 'function') {
      if (await navigator.storage.persisted()) return true;
      return await navigator.storage.persist();
    }
  } catch {
    // Trình duyệt không hỗ trợ
  }
  return false;
}

function buildExportBundle(studentId = '', isBackup = false) {
  studentId = normalizeStudentId(studentId);
  const all = getLocalResults();
  const data = studentId ? all.filter((r) => r.studentId === studentId) : all;
  if (!data.length) return null;

  const dateTag = new Date().toISOString().slice(0, 10);
  const safeId = studentId ? studentId.replace(/[^a-zA-Z0-9_-]/g, '') : 'hoc-sinh';
  const prefix = isBackup ? 'samee-quiz-backup' : `samee-quiz-${safeId || 'hoc-sinh'}`;
  const filename = `${prefix}-${dateTag}.json`;
  return { data, filename };
}

export function downloadLocalResults(studentId = '', isBackup = false) {
  const bundle = buildExportBundle(studentId, isBackup);
  if (!bundle) {
    alert('Chưa có dữ liệu bài làm nào được lưu trên thiết bị này.');
    return false;
  }
  const ok = downloadJsonFile(bundle.filename, bundle.data);
  if (ok) markRowsSent(bundle.data);
  return ok;
}

export async function shareLocalResults(studentId = '', isBackup = false) {
  const bundle = buildExportBundle(studentId, isBackup);
  if (!bundle) {
    alert('Chưa có dữ liệu bài làm nào được lưu trên thiết bị này.');
    return { ok: false, reason: 'empty' };
  }
  const res = await shareJsonFile(bundle.filename, bundle.data);
  if (res && res.ok) markRowsSent(bundle.data);
  return res;
}

export function mergeImportedResults(incomingList) {
  const current = getLocalResults();
  const seen = new Set(current.map(getRowKey));

  let added = 0;
  incomingList.forEach((raw) => {
    if (!raw || !raw.timestamp || !raw.studentId || !raw.testId) return;
    const item = { ...raw, studentId: normalizeStudentId(raw.studentId) };
    if (!item.studentId) return;
    const key = getRowKey(item);
    if (!seen.has(key)) {
      seen.add(key);
      current.push(item);
      added += 1;
    }
  });

  saveLocal(current);
  return { added, total: current.length };
}

export function deleteLocalResult(rowKey) {
  const current = getLocalResults();
  const next = current.filter((r) => getRowKey(r) !== rowKey);
  saveLocal(next);
  return next;
}

export function clearAllLocalResults() {
  localStorage.removeItem(LOCAL_KEY);
}

// ===== LƯU TIẾN TRÌNH LÀM BÀI DỞ (LOCALSTORAGE) =====
function readAllDrafts() {
  try {
    const obj = JSON.parse(localStorage.getItem(DRAFTS_KEY) || '{}');
    return obj && typeof obj === 'object' ? obj : {};
  } catch {
    return {};
  }
}

function writeAllDrafts(map) {
  try {
    localStorage.setItem(DRAFTS_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

function draftStorageKey(studentId, testId) {
  return `${normalizeStudentId(studentId)}::${testId}`;
}

export function getQuizDrafts(studentId) {
  const sid = normalizeStudentId(studentId);
  if (!sid) return {};
  const prefix = `${sid}::`;
  const all = readAllDrafts();
  const out = {};
  Object.keys(all).forEach((k) => {
    if (k.startsWith(prefix)) {
      out[k.slice(prefix.length)] = all[k];
    }
  });
  return out;
}

export function getQuizDraft(studentId, testId) {
  const sid = normalizeStudentId(studentId);
  if (!sid || !testId) return null;
  const all = readAllDrafts();
  return all[draftStorageKey(sid, testId)] || null;
}

export function saveQuizDraft(studentId, testId, draft) {
  const sid = normalizeStudentId(studentId);
  if (!sid || !testId) return;
  const all = readAllDrafts();
  all[draftStorageKey(sid, testId)] = {
    answers: draft.answers || {},
    remainingSeconds: draft.remainingSeconds ?? null,
    overtime: Boolean(draft.overtime),
    updatedAt: new Date().toISOString()
  };
  writeAllDrafts(all);
}

export function clearQuizDraft(studentId, testId) {
  const sid = normalizeStudentId(studentId);
  if (!sid || !testId) return;
  const all = readAllDrafts();
  const key = draftStorageKey(sid, testId);
  if (key in all) {
    delete all[key];
    writeAllDrafts(all);
  }
}
