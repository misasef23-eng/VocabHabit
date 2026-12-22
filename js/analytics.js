// Các hàm thuần (không đụng giao diện) phục vụ thống kê tuần/tháng và theo chuyên đề

export const UNTAGGED = 'Chưa gắn chuyên đề';
const DAY_MS = 86400000;

export function startOfDay(d) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

// Tuần theo lịch Việt Nam: Thứ Hai là ngày đầu tuần
export function startOfWeek(d) {
  const x = startOfDay(d);
  const dow = (x.getDay() + 6) % 7;
  x.setDate(x.getDate() - dow);
  return x;
}

export function addDays(d, n) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

const pad = (n) => String(n).padStart(2, '0');
export const fmtDM = (d) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
export const fmtDMY = (d) => `${fmtDM(d)}/${d.getFullYear()}`;

export function dayKey(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function dayKeyToDM(key) {
  const [, m, d] = String(key).split('-');
  return `${d}/${m}`;
}

function parseDateInput(value) {
  const m = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}

function monthLabel(d) {
  return `Tháng ${d.getMonth() + 1}/${d.getFullYear()}`;
}

// Trả về { start, end (loại trừ), label, prev: { start, end, label } | null }
export function resolvePeriod(period, now = new Date(), customFrom = '', customTo = '') {
  const n = new Date(now);
  const ms = n.getTime();

  const make = (start, end, label, prev) => ({ start, end, label, prev: prev || null });
  const weekLabel = (s, e, prefix) => `${prefix}Tuần ${fmtDM(s)} – ${fmtDMY(addDays(e, -1))}`;

  switch (period) {
    case 'thisweek': {
      const s = startOfWeek(n);
      const e = addDays(s, 7);
      const ps = addDays(s, -7);
      return make(s, e, weekLabel(s, e, 'Tuần này • '), { start: ps, end: s, label: weekLabel(ps, s, '') });
    }
    case 'lastweek': {
      const e = startOfWeek(n);
      const s = addDays(e, -7);
      const ps = addDays(s, -7);
      return make(s, e, weekLabel(s, e, 'Tuần trước • '), { start: ps, end: s, label: weekLabel(ps, s, '') });
    }
    case 'thismonth': {
      const s = new Date(n.getFullYear(), n.getMonth(), 1);
      const e = new Date(n.getFullYear(), n.getMonth() + 1, 1);
      const ps = new Date(n.getFullYear(), n.getMonth() - 1, 1);
      return make(s, e, `${monthLabel(s)} (tháng này)`, { start: ps, end: s, label: monthLabel(ps) });
    }
    case 'lastmonth': {
      const s = new Date(n.getFullYear(), n.getMonth() - 1, 1);
      const e = new Date(n.getFullYear(), n.getMonth(), 1);
      const ps = new Date(n.getFullYear(), n.getMonth() - 2, 1);
      return make(s, e, `${monthLabel(s)} (tháng trước)`, { start: ps, end: s, label: monthLabel(ps) });
    }
    case 'last7':
    case 'last30': {
      const days = period === 'last7' ? 7 : 30;
      const s = new Date(ms - days * DAY_MS);
      const e = new Date(ms + 1);
      const ps = new Date(ms - 2 * days * DAY_MS);
      return make(s, e, `${days} ngày gần nhất`, { start: ps, end: s, label: `${days} ngày trước đó` });
    }
    case 'custom': {
      const from = parseDateInput(customFrom);
      const to = parseDateInput(customTo);
      if (!from && !to) return make(null, null, 'Chọn khoảng ngày');
      const s = from;
      const e = to ? addDays(to, 1) : null;
      const label = `${from ? fmtDMY(from) : '…'} – ${to ? fmtDMY(to) : '…'}`;
      let prev = null;
      if (s && e && e > s) {
        const len = e.getTime() - s.getTime();
        prev = { start: new Date(s.getTime() - len), end: s, label: 'kỳ liền trước' };
      }
      return make(s, e, label, prev);
    }
    default:
      return make(null, null, 'Toàn bộ thời gian');
  }
}

export function inRange(ts, range) {
  if (!range) return true;
  const t = new Date(ts).getTime();
  if (Number.isNaN(t)) return false;
  if (range.start && t < range.start.getTime()) return false;
  if (range.end && t >= range.end.getTime()) return false;
  return true;
}

export function parseAnswers(row) {
  try {
    if (typeof row.answersJson === 'string') return JSON.parse(row.answersJson) || {};
    return row.answers && typeof row.answers === 'object' ? row.answers : {};
  } catch {
    return {};
  }
}

// Đối chiếu bài làm với đề để biết từng chuyên đề đúng/sai bao nhiêu câu.
// Trả về null nếu không đối chiếu được (đề bị xóa hoặc đã sửa số câu) để khỏi tính sai.
export function scoreTags(row, testData) {
  if (!testData || !Array.isArray(testData.questions) || !testData.questions.length) return null;
  const answers = parseAnswers(row);
  if (Object.keys(answers).length !== testData.questions.length) return null;
  return testData.questions.map((q) => {
    const picked = answers[q.id];
    return {
      tag: (q.tag || '').trim() || UNTAGGED,
      correct: picked !== null && picked !== undefined && picked === q.answer
    };
  });
}

export function addTagStat(map, tag, correct) {
  const cur = map.get(tag) || { c: 0, t: 0 };
  cur.t += 1;
  if (correct) cur.c += 1;
  map.set(tag, cur);
}

export function avg(list) {
  return list.length ? list.reduce((a, b) => a + b, 0) / list.length : null;
}
