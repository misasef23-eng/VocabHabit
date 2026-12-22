import {
  fetchAllResults,
  mergeImportedResults,
  downloadLocalResults,
  shareLocalResults,
  deleteLocalResult,
  clearAllLocalResults,
  getRowKey,
  getUserRole,
  getSavedProfile,
  getCustomTests
} from './api.js';
import { initLayout } from './layout.js';
import { escapeHtml } from './util.js';
import { parseResultsFromText } from './share.js';
import { selectRowsToSend, sendResultsText, describeSendResult } from './send.js';
import {
  resolvePeriod,
  inRange,
  dayKey,
  dayKeyToDM,
  parseAnswers,
  scoreTags,
  addTagStat,
  avg,
  UNTAGGED
} from './analytics.js';

initLayout('dashboard');

const filterGrade = document.getElementById('filter-grade');
const filterSubject = document.getElementById('filter-subject');
const filterStudent = document.getElementById('filter-student');
const filterTest = document.getElementById('filter-test');
const filterPeriod = document.getElementById('filter-period');
const filterFrom = document.getElementById('filter-from');
const filterTo = document.getElementById('filter-to');
const customRangeEl = document.getElementById('custom-range');
const printBtn = document.getElementById('print-btn');
const importBtn = document.getElementById('import-btn');
const importInput = document.getElementById('import-input');
const backupBtn = document.getElementById('backup-btn');
const clearBtn = document.getElementById('clear-btn');
const shareBtn = document.getElementById('share-btn');
const studentDownloadBtn = document.getElementById('student-download-btn');
const dashboardTitle = document.getElementById('dashboard-title');
const dashboardSubtitle = document.getElementById('dashboard-subtitle');
const trendTitle = document.getElementById('trend-title');
const trendNote = document.getElementById('trend-note');
const tagNote = document.getElementById('tag-note');
const summaryWrap = document.getElementById('student-summary');
const summaryBody = document.getElementById('summary-body');

function isTeacher() {
  return getUserRole() === 'teacher';
}

function applyRoleUI() {
  const teacher = isTeacher();
  if (dashboardTitle && dashboardSubtitle) {
    if (teacher) {
      dashboardTitle.textContent = 'Kết quả & Tổng kết';
      dashboardSubtitle.textContent = 'Nhập dữ liệu học sinh, thêm nhận xét và xuất báo cáo PDF A4';
    } else {
      dashboardTitle.textContent = 'Kết quả học tập';
      dashboardSubtitle.textContent = 'Xem lại lịch sử điểm số, chuyên đề cần ôn và chia sẻ kết quả cho giáo viên';
    }
  }
  if (shareBtn) {
    shareBtn.className = teacher ? 'secondary' : '';
    shareBtn.textContent = teacher ? 'Chia sẻ (.json)' : 'Gửi kết quả cho thầy/cô';
  }
}

const noteInput = document.getElementById('teacher-note-input');
const notePrint = document.getElementById('teacher-note-print');
const noteBox = document.getElementById('note-box');

const detailModal = document.getElementById('detail-modal');
const modalClose = document.getElementById('modal-close');
const modalTitle = document.getElementById('modal-title');
const modalSubtitle = document.getElementById('modal-subtitle');
const modalBody = document.getElementById('modal-body');

let allRows = [];
let testMetaMap = {};
let testCache = {};
let scoreChart = null;
let tagChart = null;
let renderSeq = 0;

const PALETTE = ['#a23c3e', '#2f6fa3', '#2e8b57', '#c98a1b', '#7a4fa3', '#1f9aa0', '#d2691e', '#5f6b7a'];
const MAX_STUDENT_LINES = 8;

function toScale10(r) {
  const total = Number(r.total);
  return total > 0 ? (Number(r.score) / total) * 10 : 0;
}

function getScoreClass(s) {
  if (s >= 8) return 'score-high';
  if (s >= 6.5) return 'score-mid';
  if (s >= 5) return 'score-low';
  return 'score-bad';
}

function getSubjectClass(subject) {
  if (subject === 'Toán') return 'subj-toan';
  if (subject === 'Hóa') return 'subj-hoa';
  if (subject === 'Sinh') return 'subj-sinh';
  return '';
}

function accColor(pct) {
  if (pct < 50) return '#c0392b';
  if (pct < 70) return '#d98e04';
  return '#2e8b57';
}

function enrichRow(r) {
  const meta = testMetaMap[r.testId] || {};
  return {
    ...r,
    grade: String(r.grade || meta.grade || ''),
    subject: r.subject || meta.subject || '',
    chapter: r.chapter || meta.chapter || ''
  };
}

function renderMath(el) {
  if (window.renderMathInElement) {
    window.renderMathInElement(el, {
      delimiters: [
        { left: '$$', right: '$$', display: true },
        { left: '$', right: '$', display: false }
      ],
      throwOnError: false
    });
  }
}

async function loadTestIndex() {
  testMetaMap = {};
  testCache = {};
  try {
    const res = await fetch(`./tests/index.json?t=${Date.now()}`, { cache: 'no-store' });
    if (res.ok) {
      const list = await res.json();
      list.forEach((t) => {
        testMetaMap[t.testId] = t;
      });
    }
  } catch {
    // Fallback to custom tests only
  }
  getCustomTests().forEach((t) => {
    testMetaMap[t.testId] = t;
    testCache[t.testId] = t;
  });
}

async function getTestData(testId) {
  if (testId in testCache) return testCache[testId];
  const meta = testMetaMap[testId];
  if (!meta || !meta.file) {
    testCache[testId] = null;
    return null;
  }
  try {
    const res = await fetch(`${meta.file}?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    testCache[testId] = data;
    return data;
  } catch {
    testCache[testId] = null;
    return null;
  }
}

function populateFilters() {
  const prevSid = filterStudent.value;
  const prevTid = filterTest.value;

  const studentMap = new Map();
  const testMap = new Map();
  allRows.forEach((r) => {
    if (r.studentId) {
      const existing = studentMap.get(r.studentId);
      if (!existing || r.studentName) studentMap.set(r.studentId, r.studentName || existing || '');
    }
    if (r.testId) {
      testMap.set(r.testId, r.testTitle || r.testId);
    }
  });

  filterStudent.innerHTML = '<option value="">Tất cả học sinh</option>';
  [...studentMap.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .forEach(([id, name]) => {
      const opt = document.createElement('option');
      opt.value = id;
      opt.textContent = name ? `${id} — ${name}` : id;
      filterStudent.appendChild(opt);
    });

  filterTest.innerHTML = '<option value="">Tất cả bài kiểm tra</option>';
  [...testMap.entries()].forEach(([id, title]) => {
    const opt = document.createElement('option');
    opt.value = id;
    opt.textContent = `${title} (${id})`;
    filterTest.appendChild(opt);
  });

  filterStudent.value = studentMap.has(prevSid) ? prevSid : '';
  filterTest.value = testMap.has(prevTid) ? prevTid : '';
}

function currentFilters() {
  return {
    grade: filterGrade.value,
    subject: filterSubject.value,
    sid: filterStudent.value,
    tid: filterTest.value
  };
}

function rowPass(r, f) {
  if (f.grade && r.grade !== f.grade) return false;
  if (f.subject && r.subject !== f.subject) return false;
  if (f.sid && r.studentId !== f.sid) return false;
  if (f.tid && r.testId !== f.tid) return false;
  return true;
}

function showChartUnavailable(canvasId) {
  const canvas = document.getElementById(canvasId);
  if (!canvas || !canvas.parentElement) return;
  canvas.parentElement.innerHTML =
    '<div class="muted" style="padding:24px 8px; text-align:center;">Chưa tải được thư viện biểu đồ (cần mạng ở lần mở đầu tiên).</div>';
}

// ===== Biểu đồ xu hướng: 1 học sinh (kèm trung bình các bạn) hoặc nhiều đường cho cả nhóm =====
function renderTrend(filtered, f, range) {
  if (typeof Chart === 'undefined') {
    showChartUnavailable('score-chart');
    return;
  }

  let labelKeys = [];
  const datasets = [];
  const infoByDataset = []; // dataset -> dayKey -> danh sách tên bài
  let note = '';

  const groupByDay = (rows) => {
    const m = new Map();
    rows.forEach((r) => {
      const k = dayKey(r.timestamp);
      const cur = m.get(k) || { sum: 0, n: 0, titles: [] };
      cur.sum += toScale10(r);
      cur.n += 1;
      if (r.testTitle && !cur.titles.includes(r.testTitle)) cur.titles.push(r.testTitle);
      m.set(k, cur);
    });
    return m;
  };

  if (f.sid) {
    const mine = groupByDay(filtered);
    labelKeys = [...mine.keys()].sort();
    const label = filterStudent.options[filterStudent.selectedIndex]?.text || f.sid;
    trendTitle.textContent = `Xu hướng điểm số — ${label}`;

    datasets.push({
      label: 'Học sinh này',
      data: labelKeys.map((k) => Number((mine.get(k).sum / mine.get(k).n).toFixed(2))),
      borderColor: '#a23c3e',
      backgroundColor: 'rgba(162, 60, 62, 0.12)',
      fill: true,
      tension: 0.3,
      pointRadius: 4,
      pointBackgroundColor: '#a23c3e'
    });
    infoByDataset.push(Object.fromEntries(labelKeys.map((k) => [k, mine.get(k).titles])));

    const others = allRows.filter(
      (r) => rowPass(r, { ...f, sid: '' }) && inRange(r.timestamp, range) && r.studentId !== f.sid
    );
    if (others.length) {
      const og = groupByDay(others);
      datasets.push({
        label: 'Trung bình các bạn khác',
        data: labelKeys.map((k) => (og.has(k) ? Number((og.get(k).sum / og.get(k).n).toFixed(2)) : null)),
        borderColor: '#8a8480',
        borderDash: [6, 4],
        backgroundColor: 'transparent',
        fill: false,
        tension: 0.3,
        pointRadius: 3,
        pointBackgroundColor: '#8a8480',
        spanGaps: true
      });
      infoByDataset.push({});
    }
    note = 'Mỗi điểm là điểm trung bình trong ngày. Đường nét đứt là trung bình các bạn khác làm cùng ngày.';
  } else {
    trendTitle.textContent = 'Xu hướng điểm số theo từng học sinh';
    const byStudent = new Map();
    filtered.forEach((r) => {
      if (!byStudent.has(r.studentId)) byStudent.set(r.studentId, []);
      byStudent.get(r.studentId).push(r);
    });
    const ranked = [...byStudent.entries()].sort((a, b) => b[1].length - a[1].length);
    const shown = ranked.slice(0, MAX_STUDENT_LINES);
    const daySet = new Set();
    const grouped = shown.map(([sid, rows]) => {
      const g = groupByDay(rows);
      g.forEach((_, k) => daySet.add(k));
      return [sid, g];
    });
    labelKeys = [...daySet].sort();

    grouped.forEach(([sid, g], i) => {
      const color = PALETTE[i % PALETTE.length];
      datasets.push({
        label: sid,
        data: labelKeys.map((k) => (g.has(k) ? Number((g.get(k).sum / g.get(k).n).toFixed(2)) : null)),
        borderColor: color,
        backgroundColor: color,
        fill: false,
        tension: 0.25,
        pointRadius: 3,
        spanGaps: true
      });
      infoByDataset.push(Object.fromEntries([...g.entries()].map(([k, v]) => [k, v.titles])));
    });
    if (ranked.length > MAX_STUDENT_LINES) {
      note = `Đang hiển thị ${MAX_STUDENT_LINES}/${ranked.length} học sinh làm nhiều bài nhất. Chọn một Mã HS để xem riêng từng em.`;
    }
  }

  trendNote.textContent = note;
  if (scoreChart) scoreChart.destroy();
  const ctx = document.getElementById('score-chart').getContext('2d');
  scoreChart = new Chart(ctx, {
    type: 'line',
    data: { labels: labelKeys.map(dayKeyToDM), datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      interaction: { mode: 'nearest', intersect: false },
      plugins: {
        legend: { display: datasets.length > 1, labels: { boxWidth: 12, font: { size: 11 } } },
        tooltip: {
          callbacks: {
            label: (item) => `${item.dataset.label}: ${item.formattedValue}/10`,
            afterBody: (items) => {
              const it = items[0];
              if (!it) return '';
              const titles = (infoByDataset[it.datasetIndex] || {})[labelKeys[it.dataIndex]] || [];
              return titles.length ? titles.map((t) => `• ${t}`) : '';
            }
          }
        }
      },
      scales: {
        y: { min: 0, max: 10, ticks: { stepSize: 2 }, grid: { color: '#f2efec' } },
        x: { grid: { display: false } }
      }
    }
  });
}

// ===== Biểu đồ tỷ lệ đúng theo chuyên đề =====
function renderTagChart(tagStats, skipped) {
  const rows = [...tagStats.entries()]
    .map(([tag, v]) => ({ tag, c: v.c, t: v.t, pct: Math.round((v.c / v.t) * 100) }))
    .sort((a, b) => a.pct - b.pct || b.t - a.t)
    .slice(0, 8);

  const notes = [];
  if (rows.some((r) => r.t < 3)) notes.push('* ít hơn 3 câu nên chỉ mang tính tham khảo.');
  if (skipped) {
    notes.push(`${skipped} bài làm chưa đối chiếu được với đề (đề đã bị xóa hoặc sửa số câu) nên không tính vào biểu đồ này.`);
  }
  tagNote.textContent = notes.join(' ');

  if (typeof Chart === 'undefined') {
    showChartUnavailable('tag-chart');
    return;
  }

  if (tagChart) tagChart.destroy();
  const ctx = document.getElementById('tag-chart').getContext('2d');
  tagChart = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: rows.length ? rows.map((r) => (r.t < 3 ? `${r.tag} *` : r.tag)) : ['Chưa có dữ liệu'],
      datasets: [
        {
          label: 'Tỷ lệ đúng',
          data: rows.length ? rows.map((r) => r.pct) : [0],
          backgroundColor: rows.length ? rows.map((r) => accColor(r.pct)) : '#d6d0ca',
          borderRadius: 6
        }
      ]
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (item) => {
              const r = rows[item.dataIndex];
              return r ? `Đúng ${r.pct}% (${r.c}/${r.t} câu)` : '';
            }
          }
        }
      },
      scales: {
        x: { min: 0, max: 100, ticks: { callback: (v) => `${v}%`, stepSize: 25 }, grid: { color: '#f2efec' } },
        y: { grid: { display: false } }
      }
    }
  });
}

function renderStudentSummary(filtered, f, range, perStudentTags) {
  if (f.sid || !filtered.length) {
    summaryWrap.classList.add('hidden');
    return;
  }

  const groups = new Map();
  filtered.forEach((r) => {
    if (!groups.has(r.studentId)) groups.set(r.studentId, []);
    groups.get(r.studentId).push(r);
  });

  const prevRows = range && range.prev ? allRows.filter((r) => rowPass(r, f) && inRange(r.timestamp, range.prev)) : [];

  const list = [...groups.entries()].map(([sid, rows]) => {
    const average = avg(rows.map(toScale10));
    const prevAvg = avg(prevRows.filter((r) => r.studentId === sid).map(toScale10));
    const name = rows.find((r) => r.studentName)?.studentName || '';
    const lastTs = Math.max(...rows.map((r) => new Date(r.timestamp).getTime()));

    let weak = null;
    const tags = perStudentTags.get(sid);
    if (tags && tags.size) {
      const arr = [...tags.entries()].map(([tag, v]) => ({ tag, t: v.t, pct: Math.round((v.c / v.t) * 100) }));
      const reliable = arr.filter((x) => x.t >= 2);
      const pool = reliable.length ? reliable : arr;
      weak = pool.sort((a, b) => a.pct - b.pct || b.t - a.t)[0];
    }
    return { sid, name, count: rows.length, average, prevAvg, weak, lastTs };
  });

  list.sort((a, b) => a.average - b.average);

  summaryBody.innerHTML = list
    .map((s) => {
      let deltaHtml = '<span class="muted">—</span>';
      if (s.prevAvg !== null) {
        const diff = s.average - s.prevAvg;
        deltaHtml = `<span class="delta ${diff >= 0 ? 'up' : 'down'}" style="margin:0;">${diff >= 0 ? '▲ +' : '▼ '}${diff.toFixed(1)}</span>`;
      }
      const weakHtml = s.weak
        ? `${escapeHtml(s.weak.tag)} <span class="acc-pill" style="background:${accColor(s.weak.pct)}22; color:${accColor(s.weak.pct)};">${s.weak.pct}%</span>`
        : '<span class="muted">—</span>';
      return `
      <tr class="clickable" data-sid="${escapeHtml(s.sid)}">
        <td><strong>${escapeHtml(s.sid)}</strong>${s.name ? `<div class="muted" style="font-size:12px;">${escapeHtml(s.name)}</div>` : ''}</td>
        <td>${s.count}</td>
        <td><span class="score-pill ${getScoreClass(s.average)}">${s.average.toFixed(1)}</span></td>
        <td>${deltaHtml}</td>
        <td class="weak-cell">${weakHtml}</td>
        <td>${new Date(s.lastTs).toLocaleDateString('vi-VN')}</td>
      </tr>`;
    })
    .join('');

  summaryBody.querySelectorAll('tr.clickable').forEach((tr) => {
    tr.addEventListener('click', () => {
      filterStudent.value = tr.dataset.sid;
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });
  summaryWrap.classList.remove('hidden');
}

// Lịch chuyên cần 13 tuần: ô càng đậm, ngày đó làm càng nhiều câu
function renderHeatmap(rows) {
  const perDay = new Map();
  rows.forEach((r) => {
    const key = new Date(r.timestamp).toDateString();
    perDay.set(key, (perDay.get(key) || 0) + Number(r.total || 0));
  });
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const day = new Date(today);
  day.setDate(day.getDate() - ((day.getDay() + 6) % 7) - 12 * 7); // thứ Hai, 12 tuần trước
  let cells = '';
  for (; day <= today; day.setDate(day.getDate() + 1)) {
    const n = perDay.get(day.toDateString()) || 0;
    const level = n === 0 ? 0 : n <= 10 ? 1 : n <= 20 ? 2 : n <= 40 ? 3 : 4;
    cells += `<i class="hm${level}" title="${day.toLocaleDateString('vi-VN')}: ${n} câu"></i>`;
  }
  document.getElementById('heatmap').innerHTML = cells;
}

async function renderAnalytics(filtered, f, range, seq) {
  await Promise.all([...new Set(filtered.map((r) => r.testId))].map(getTestData));
  if (seq !== renderSeq) return;

  const tags = new Map();
  const perStudentTags = new Map();
  const wrong = new Map();
  let retryId = null;
  [...filtered]
    .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
    .forEach((r) => {
      const test = testCache[r.testId];
      const items = scoreTags(r, test);
      if (!items) return;
      if (!perStudentTags.has(r.studentId)) perStudentTags.set(r.studentId, new Map());
      items.forEach(({ tag, correct }, i) => {
        addTagStat(tags, tag, correct);
        addTagStat(perStudentTags.get(r.studentId), tag, correct);
        if (correct) return;
        const key = `${r.testId}|${test.questions[i].id}`;
        const cur = wrong.get(key) || { q: test.questions[i], title: r.testTitle, n: 0 };
        cur.n += 1;
        wrong.set(key, cur);
        retryId = retryId || r.testId;
      });
    });

  const weak = [...tags]
    .filter(([, v]) => v.c < v.t)
    .sort((a, b) => a[1].c / a[1].t - b[1].c / b[1].t)
    .slice(0, 3);
  document.getElementById('weak-topics-list').innerHTML =
    weak
      .map(([tag, v]) => `
        <div style="margin:8px 0;">
          <div>${escapeHtml(tag)}: <strong>sai ${v.t - v.c}/${v.t} câu</strong></div>
          <div style="height:8px;border-radius:4px;background:var(--bad-bg);">
            <div style="height:8px;border-radius:4px;background:var(--bad-border);width:${Math.round(((v.t - v.c) / v.t) * 100)}%;"></div>
          </div>
        </div>`)
      .join('') || '<div class="muted">Chưa có chuyên đề nào cần ôn.</div>';

  const list = document.getElementById('wrong-questions-list');
  const top = [...wrong.values()].sort((a, b) => b.n - a.n).slice(0, 5);
  list.innerHTML =
    top
      .map(({ q, title, n }) => `
        <details style="margin:8px 0;">
          <summary class="rich-text">${escapeHtml(q.question)} <span class="muted">(sai ${n} lần)</span></summary>
          <div class="rich-text" style="padding:6px 14px;">
            <div><strong>Đáp án đúng: ${'ABCDEF'[q.answer]}. ${escapeHtml(q.options[q.answer])}</strong></div>
            ${q.explanation ? `<div class="muted">${escapeHtml(q.explanation)}</div>` : ''}
            <div class="muted">${escapeHtml(title)}</div>
          </div>
        </details>`)
      .join('') || '<div class="muted">Chưa có câu sai.</div>';
  renderMath(list);

  const retry = document.getElementById('retry-wrong-btn');
  retry.textContent = 'Làm lại đề sai gần nhất';
  retry.classList.toggle('hidden', isTeacher() || !retryId);
  retry.onclick = () => {
    localStorage.setItem('samee_quiz_retry_wrong_v1', retryId);
    location.href = './index.html';
  };

  renderStudentSummary(filtered, f, range, perStudentTags);
}

async function openDetailModal(row) {
  const dateStr = new Date(row.timestamp).toLocaleString('vi-VN');
  const scope = [row.subject, row.grade ? `Lớp ${row.grade}` : ''].filter(Boolean).join(' ');
  modalTitle.textContent = `${row.testTitle} — ${row.score}/${row.total}`;
  modalSubtitle.textContent =
    `Mã HS: ${row.studentId}${row.studentName ? ' (' + row.studentName + ')' : ''}${scope ? ' • ' + scope : ''} • Nộp lúc ${dateStr}`;

  const parsedAnswers = parseAnswers(row);
  const testData = await getTestData(row.testId);
  const labels = ['A', 'B', 'C', 'D', 'E', 'F'];

  if (testData && Array.isArray(testData.questions)) {
    modalBody.innerHTML = testData.questions
      .map((q, idx) => {
        const picked = parsedAnswers[q.id];
        const isCorrect = q.type === 'mcq' ? picked === q.answer : false;
        const pickedText =
          q.type === 'mcq' && picked !== null && picked !== undefined && q.options[picked] !== undefined
            ? `<strong>${labels[picked]}.</strong> ${escapeHtml(q.options[picked])}`
            : '<em>Chưa chọn</em>';
        const correctText =
          q.type === 'mcq' && q.options[q.answer] !== undefined
            ? `<strong>${labels[q.answer]}.</strong> ${escapeHtml(q.options[q.answer])}`
            : escapeHtml(String(q.answer ?? ''));

        return `
        <div class="card ${isCorrect ? 'result-ok' : 'result-bad'}" style="padding: 14px; box-shadow:none;">
          <div><strong>Câu ${idx + 1} (${isCorrect ? 'Đúng' : 'Sai'}):</strong> ${q.tag ? `<span class="badge">${escapeHtml(q.tag)}</span>` : ''}</div>
          <div class="rich-text" style="margin: 6px 0;">${escapeHtml(q.question)}</div>
          <div class="rich-text" style="font-size: 13px;">HS chọn: ${pickedText}</div>
          ${!isCorrect ? `<div class="rich-text" style="font-size: 13px; margin-top: 2px;">Đáp án đúng: ${correctText}</div>` : ''}
          ${q.explanation ? `<div class="muted rich-text" style="font-size: 13px; margin-top: 4px;"><em>Giải thích:</em> ${escapeHtml(q.explanation)}</div>` : ''}
        </div>`;
      })
      .join('');
    renderMath(modalBody);
  } else {
    const entries = Object.entries(parsedAnswers);
    modalBody.innerHTML = entries.length
      ? `<table><thead><tr><th>Câu hỏi</th><th>Đáp án HS chọn</th></tr></thead><tbody>${entries
          .map(([k, v]) => `<tr><td>${escapeHtml(k)}</td><td>${v === null ? 'Bỏ trống' : escapeHtml(v)}</td></tr>`)
          .join('')}</tbody></table>`
      : '<p class="muted">Không có dữ liệu chi tiết từng câu cho bài làm này.</p>';
  }

  detailModal.classList.remove('hidden');
}

function render() {
  const seq = ++renderSeq;
  const f = currentFilters();
  const period = filterPeriod.value;
  customRangeEl.classList.toggle('hidden', period !== 'custom');
  const range = resolvePeriod(period, new Date(), filterFrom.value, filterTo.value);

  const filtered = allRows.filter((row) => rowPass(row, f) && inRange(row.timestamp, range));

  const profile = getSavedProfile();
  const nowStr = new Date().toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });

  if (isTeacher()) {
    const studentLabel = f.sid ? filterStudent.options[filterStudent.selectedIndex].text : 'Tất cả học sinh';
    const scopeLabel = [
      f.grade ? `Lớp ${f.grade}` : 'Tất cả khối',
      f.subject ? `Môn ${f.subject}` : 'Tất cả môn'
    ].join(' • ');
    document.getElementById('report-meta').innerHTML = `
      <div><strong>Học sinh:</strong> ${escapeHtml(studentLabel)}</div>
      <div><strong>Phạm vi:</strong> ${escapeHtml(scopeLabel)}</div>
      <div><strong>Thời điểm:</strong> ${escapeHtml(nowStr)}</div>
    `;
  } else {
    const sid = (f.sid || profile.studentId || '').trim();
    const sname = (profile.studentName || '').trim();
    const lines = [];
    if (sid || sname) {
      const parts = [];
      if (sid) parts.push(`<strong>Mã HS:</strong> ${escapeHtml(sid)}`);
      if (sname) parts.push(`<strong>Họ tên:</strong> ${escapeHtml(sname)}`);
      lines.push(`<div>${parts.join(' • ')}</div>`);
    } else {
      lines.push(`<div><strong>Mã HS:</strong> Chưa nhập</div>`);
    }
    lines.push(`<div><strong>Thời điểm:</strong> ${escapeHtml(nowStr)}</div>`);
    document.getElementById('report-meta').innerHTML = lines.join('');
  }

  const has = filtered.length > 0;
  document.getElementById('report-meta').insertAdjacentHTML(
    'beforeend',
    `<div><strong>Thời gian:</strong> ${escapeHtml(range.label || 'Tất cả thời gian')}</div>`
  );
  document.getElementById('empty-report-state').classList.toggle('hidden', has);
  document.getElementById('report-content').classList.toggle('hidden', !has);
  const right = filtered.reduce((n, r) => n + Number(r.score || 0), 0);
  const total = filtered.reduce((n, r) => n + Number(r.total || 0), 0);
  const studyDays = new Set(filtered.map((r) => new Date(r.timestamp).toDateString())).size;
  document.getElementById('summary-strip').innerHTML = [
    [filtered.length, 'Bài đã làm'],
    [`${total ? Math.round((right / total) * 100) : 0}%`, 'Tỷ lệ đúng'],
    [Math.max(total - right, 0), 'Câu sai'],
    [studyDays, 'Ngày có học']
  ].map(([v, label]) => `<div class="rp-tile"><b>${v}</b><span>${label}</span></div>`).join('');
  renderHeatmap(allRows.filter((r) => rowPass(r, f)));
  document.getElementById('history-thead-row').innerHTML =
    `<th>Ngày</th>${isTeacher() ? '<th>Học sinh</th>' : ''}<th>Bài</th><th>Số câu đúng</th>${isTeacher() ? '<th class="no-print"></th>' : ''}`;
  renderAnalytics(filtered, f, range, seq);

  const tbody = document.getElementById('table-body');
  const colCount = isTeacher() ? 5 : 3;
  if (!filtered.length) {
    tbody.innerHTML = `<tr><td colspan="${colCount}" class="muted">Chưa có dữ liệu phù hợp bộ lọc.</td></tr>`;
    return;
  }

  const sortedDesc = [...filtered].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
  tbody.innerHTML = sortedDesc
    .map((r, idx) => {
      const dateStr = new Date(r.timestamp).toLocaleDateString('vi-VN');
      const key = getRowKey(r);
      return `
      <tr class="clickable" data-idx="${idx}">
        <td>${dateStr}</td>
        ${isTeacher() ? `<td><strong>${escapeHtml(r.studentId)}</strong> ${escapeHtml(r.studentName || '')}</td>` : ''}
        <td>${escapeHtml(r.testTitle)}</td>
        <td>${escapeHtml(r.score)}/${escapeHtml(r.total)}</td>
        ${isTeacher() ? `<td class="no-print"><button type="button" class="danger btn-sm delete-row-btn" data-key="${encodeURIComponent(key)}">Xóa</button></td>` : ''}
      </tr>`;
    })
    .join('');

  tbody.querySelectorAll('tr.clickable').forEach((tr) => {
    tr.addEventListener('click', (e) => {
      if (e.target.closest('.delete-row-btn')) return;
      const idx = Number(tr.dataset.idx);
      openDetailModal(sortedDesc[idx]);
    });
  });

  tbody.querySelectorAll('.delete-row-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!isTeacher()) return;
      if (!confirm('Xóa bài làm này khỏi máy?')) return;
      const key = decodeURIComponent(btn.dataset.key);
      allRows = deleteLocalResult(key).map(enrichRow);
      populateFilters();
      render();
    });
  });
}

noteInput.addEventListener('input', () => {
  const val = noteInput.value.trim();
  notePrint.textContent = val;
  noteBox.classList.toggle('empty-note', !val);
});

filterGrade.addEventListener('change', render);
filterSubject.addEventListener('change', render);
filterStudent.addEventListener('change', render);
filterTest.addEventListener('change', render);
filterPeriod.addEventListener('change', render);
filterFrom.addEventListener('change', render);
filterTo.addEventListener('change', render);
printBtn.addEventListener('click', () => {
  if (!isTeacher()) return;
  window.print();
});

shareBtn.addEventListener('click', async () => {
  const sid = filterStudent.value;
  if (isTeacher()) {
    shareLocalResults(sid, !sid);
    return;
  }
  // Học sinh: gửi bằng tin nhắn văn bản (các bài chưa gửi)
  if (!sid) {
    alert('Hãy chọn Mã HS của bạn ở bộ lọc trước khi gửi.');
    return;
  }
  const sel = selectRowsToSend(sid, { resendIfNone: true });
  const res = await sendResultsText(sel.rows, 'share');
  alert(describeSendResult(res, sel.remaining));
});

if (studentDownloadBtn) studentDownloadBtn.addEventListener('click', () => {
  const sid = filterStudent.value;
  downloadLocalResults(sid, false);
});
backupBtn.addEventListener('click', () => downloadLocalResults('', true));

clearBtn.addEventListener('click', () => {
  if (!isTeacher() || !allRows.length) return;
  if (!confirm('Xóa toàn bộ dữ liệu bài làm đang lưu trên trình duyệt này? (Nên bấm Backup trước)')) return;
  clearAllLocalResults();
  allRows = [];
  populateFilters();
  render();
});

importBtn.addEventListener('click', () => {
  if (!isTeacher()) return;
  importInput.click();
});

importInput.addEventListener('change', async (e) => {
  const files = Array.from(e.target.files || []);
  if (!files.length) return;

  let totalAdded = 0;
  for (const file of files) {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const list = Array.isArray(parsed) ? parsed : [parsed];
      const { added } = mergeImportedResults(list);
      totalAdded += added;
    } catch {
      alert(`File "${file.name}" không đúng định dạng JSON.`);
    }
  }

  importInput.value = '';
  alert(`Đã nhập thêm ${totalAdded} bài làm mới (tự động bỏ qua bài trùng).`);

  allRows = (await fetchAllResults()).map(enrichRow);
  populateFilters();
  render();
});

// ===== DÁN KẾT QUẢ TỪ TIN NHẮN =====
const pasteBtn = document.getElementById('paste-btn');
const pasteModal = document.getElementById('paste-modal');
const pasteText = document.getElementById('paste-text');
const pasteResult = document.getElementById('paste-result');

function showPasteResult(msg) {
  pasteResult.textContent = msg;
  pasteResult.classList.remove('hidden');
}

async function importFromPastedText() {
  const text = pasteText.value;
  if (!text.trim()) {
    showPasteResult('Ô đang trống. Hãy dán tin nhắn học sinh gửi vào đây.');
    return;
  }
  const { rows, bad, found } = await parseResultsFromText(text);
  if (!found) {
    showPasteResult('Không tìm thấy "Mã kết quả" nào trong nội dung vừa dán. Hãy chắc là bạn đã sao chép cả dòng bắt đầu bằng SQR1.');
    return;
  }
  const { added } = mergeImportedResults(rows);
  const dup = rows.length - added;
  const parts = [`Đã nhập ${added} bài mới`];
  if (dup > 0) parts.push(`bỏ qua ${dup} bài trùng`);
  if (bad > 0) parts.push(`${bad} mã bị lỗi hoặc thiếu ký tự (nhờ học sinh gửi lại)`);
  showPasteResult(`${parts.join(', ')}.`);
  pasteText.value = '';
  allRows = (await fetchAllResults()).map(enrichRow);
  populateFilters();
  render();
}

if (pasteBtn) {
  pasteBtn.addEventListener('click', () => {
    if (!isTeacher()) return;
    pasteResult.classList.add('hidden');
    pasteModal.classList.remove('hidden');
    pasteText.focus();
  });
  document.getElementById('paste-close').addEventListener('click', () => pasteModal.classList.add('hidden'));
  pasteModal.addEventListener('click', (e) => {
    if (e.target === pasteModal) pasteModal.classList.add('hidden');
  });
  document.getElementById('paste-go').addEventListener('click', importFromPastedText);
  document.getElementById('paste-clipboard').addEventListener('click', async () => {
    try {
      pasteText.value = await navigator.clipboard.readText();
      await importFromPastedText();
    } catch {
      showPasteResult('Trình duyệt không cho đọc bộ nhớ tạm. Hãy bấm giữ vào ô trống, chọn Dán, rồi bấm "Nhập kết quả".');
    }
  });
}

modalClose.addEventListener('click', () => detailModal.classList.add('hidden'));
detailModal.addEventListener('click', (e) => {
  if (e.target === detailModal) detailModal.classList.add('hidden');
});

window.addEventListener('samee:role-change', () => {
  applyRoleUI();
  render();
});

async function init() {
  applyRoleUI();
  await loadTestIndex();
  allRows = (await fetchAllResults()).map(enrichRow);
  populateFilters();
  render();
}

init();
