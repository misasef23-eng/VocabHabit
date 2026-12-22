import {
  submitResult,
  downloadLocalResults,
  shareLocalResults,
  getLocalResults,
  getSavedProfile,
  saveProfile,
  getCustomTests,
  importCustomTestsFromJson,
  getExportStatus,
  requestPersistentStorage,
  getUserRole,
  getQuizDrafts,
  getQuizDraft,
  saveQuizDraft,
  clearQuizDraft
} from './api.js';
import { escapeHtml, normalizeStudentId } from './util.js';
import { parseTestFromHash, parseTestFromText, detectInAppBrowser, copyText } from './share.js';
import { selectRowsToSend, sendResultsText, describeSendResult } from './send.js';

const INITIAL_HREF = location.href;
import { CONFIG } from './config.js';
import { initLayout } from './layout.js';

initLayout('quiz');

const studentIdInput = document.getElementById('student-id');
const studentNameInput = document.getElementById('student-name');
const coursePickerEl = document.getElementById('course-picker');
const courseTriggerEl = document.getElementById('course-trigger');
const courseTriggerLabelEl = document.getElementById('course-trigger-label');
const courseDotEl = document.getElementById('course-dot');
const courseMenuEl = document.getElementById('course-menu');
const importQuizBtn = document.getElementById('import-quiz-btn');
const studentCompactRow = document.getElementById('student-compact-row');
const studentCompactText = document.getElementById('student-compact-text');
const studentEditBtn = document.getElementById('student-edit-btn');
const studentFormWrap = document.getElementById('student-form-wrap');
const studentSaveBtn = document.getElementById('student-save-btn');
const shareBtnEl = document.getElementById('share-btn');
const addTestWrap = document.getElementById('add-test-wrap');
const addTestBtn = document.getElementById('add-test-btn');
const addTestMenu = document.getElementById('add-test-menu');
const importQuizInput = document.getElementById('import-quiz-input');
const catalogContainer = document.getElementById('catalog-container');
const localCountText = document.getElementById('local-count-text');
const exportReminderEl = document.getElementById('export-reminder');
const sendStatusEl = document.getElementById('send-status');
const incomingEl = document.getElementById('incoming-card');
const inappWarnEl = document.getElementById('inapp-warning');
const pasteLinkBtn = document.getElementById('paste-link-btn');
const pasteLinkRow = document.getElementById('paste-link-row');
const pasteLinkInput = document.getElementById('paste-link-input');
const pasteLinkGo = document.getElementById('paste-link-go');

const setupWrapper = document.getElementById('setup-wrapper');
const quizSection = document.getElementById('quiz-section');
const quizForm = document.getElementById('quiz-form');
const submitBtn = document.getElementById('submit-btn');
const cancelBtn = document.getElementById('cancel-btn');
const resetDraftBtn = document.getElementById('reset-draft-btn');
const jumpUnansweredBtn = document.getElementById('jump-unanswered-btn');
const resultSection = document.getElementById('result-section');

const COURSE_PREF_KEY = 'samee_quiz_course_v1';

let builtinTestList = [];
let customIdSet = new Set();
let testList = [];
let selectedGrade = CONFIG.DEFAULT_GRADE || '12';
let selectedSubject = CONFIG.DEFAULT_SUBJECT || 'Sinh';
let currentTest = null;

function getStudentId() {
  return normalizeStudentId(studentIdInput.value);
}

function renderMath(el) {
  if (window.renderMathInElement) {
    window.renderMathInElement(el, {
      delimiters: [
        { left: '$$', right: '$$', display: true },
        { left: '$', right: '$', display: false }
      ]
    });
  }
}

function getSubjectClass(subject) {
  if (subject === 'Toán') return 'subj-toan';
  if (subject === 'Hóa') return 'subj-hoa';
  if (subject === 'Sinh') return 'subj-sinh';
  return '';
}

function updateLocalCounter() {
  const sid = getStudentId();
  const all = getLocalResults();
  const mine = sid ? all.filter((r) => r.studentId === sid) : all;
  if (!all.length) {
    localCountText.textContent = 'Chưa có bài làm nào được lưu trên thiết bị này.';
  } else if (sid) {
    localCountText.textContent = `Mã HS ${sid}: đã lưu ${mine.length} lượt làm bài (tổng trên máy: ${all.length}).`;
  } else {
    localCountText.textContent = `Đã lưu ${all.length} bài làm trên thiết bị này.`;
  }
  updateExportReminder();
}

// Nhắc học sinh gửi kết quả cho giáo viên (đồng thời là bản sao lưu phòng khi dữ liệu trên máy bị xóa)
function updateExportReminder() {
  if (!exportReminderEl) return;
  const sid = getStudentId();
  if (!sid || getUserRole() === 'teacher') {
    exportReminderEl.classList.add('hidden');
    return;
  }
  const st = getExportStatus(sid);
  const shouldRemind = st.pending >= 3 || (st.pending >= 1 && st.oldestPendingDays >= 1);
  if (!shouldRemind) {
    exportReminderEl.classList.add('hidden');
    return;
  }
  exportReminderEl.textContent =
    `Bạn có ${st.pending} bài chưa gửi cho giáo viên. Bấm "Gửi kết quả cho thầy/cô" để gửi — cũng là bản sao lưu phòng khi dữ liệu trên máy bị xóa.`;
  exportReminderEl.classList.remove('hidden');
}

function getLatestAttemptMap(studentId) {
  const map = new Map();
  if (!studentId) return map;
  const rows = getLocalResults()
    .filter((r) => r.studentId === studentId)
    .sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
  rows.forEach((r) => map.set(r.testId, r));
  return map;
}

function formatDateVN(dateStr) {
  if (!dateStr) return '';
  const parts = String(dateStr).split('-');
  if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
  return dateStr;
}

function loadSavedCourse() {
  try {
    const raw = JSON.parse(localStorage.getItem(COURSE_PREF_KEY) || 'null');
    if (raw && raw.grade && raw.subject) {
      selectedGrade = String(raw.grade);
      selectedSubject = String(raw.subject);
    }
  } catch {
    // ignore storage errors
  }
}

function saveCoursePref() {
  try {
    localStorage.setItem(
      COURSE_PREF_KEY,
      JSON.stringify({ grade: String(selectedGrade), subject: String(selectedSubject) })
    );
  } catch {
    // ignore storage errors
  }
}

function getCourseOptions() {
  const seen = new Set();
  const options = [];
  const grades = CONFIG.GRADES || [{ id: '12' }, { id: '11' }];
  const subjects = CONFIG.SUBJECTS || ['Sinh', 'Toán', 'Hóa'];
  // Đưa môn mặc định lên trước để thuận tiện chọn
  const orderedSubjects = [
    ...subjects.filter((s) => s === CONFIG.DEFAULT_SUBJECT),
    ...subjects.filter((s) => s !== CONFIG.DEFAULT_SUBJECT)
  ];
  grades.forEach((g) => {
    orderedSubjects.forEach((subj) => {
      const key = `${subj}::${g.id}`;
      if (!seen.has(key)) {
        seen.add(key);
        options.push({ subject: subj, grade: String(g.id), label: `${subj} ${g.id}` });
      }
    });
  });
  // Bổ sung nếu có đề thuộc môn/khối ngoài CONFIG
  testList.forEach((t) => {
    const key = `${t.subject}::${t.grade}`;
    if (!seen.has(key)) {
      seen.add(key);
      options.push({ subject: t.subject, grade: String(t.grade), label: `${t.subject} ${t.grade}` });
    }
  });
  return options;
}

// Bảng màu theo môn học (dễ mở rộng khi thêm môn mới: Vật lí, Anh, Văn, Sử, Địa, Tin...)
const SUBJECT_THEME_MAP = {
  'Toán':    { key: 'toan', color: '#c0392b', soft: '#fdf2f2', border: '#e7c2c3', emoji: '🔴' },
  'Hóa':     { key: 'hoa',  color: '#b7791f', soft: '#fff9e6', border: '#f0d79e', emoji: '🟡' },
  'Sinh':    { key: 'sinh', color: '#1f7a53', soft: '#eef8f2', border: '#b6dec7', emoji: '🟢' },
  'Vật lí':  { key: 'ly',   color: '#2563eb', soft: '#eff6ff', border: '#bfdbfe', emoji: '🔵' },
  'Lí':      { key: 'ly',   color: '#2563eb', soft: '#eff6ff', border: '#bfdbfe', emoji: '🔵' },
  'Anh':     { key: 'anh',  color: '#7c3aed', soft: '#f5f3ff', border: '#ddd6fe', emoji: '🟣' },
  'Văn':     { key: 'van',  color: '#c2410c', soft: '#fff7ed', border: '#fed7aa', emoji: '🟠' },
  'Sử':      { key: 'su',   color: '#92400e', soft: '#fef3c7', border: '#fcd34d', emoji: '🟤' },
  'Địa':     { key: 'dia',  color: '#0f766e', soft: '#f0fdfa', border: '#99f6e4', emoji: '🩵' },
  'Tin':     { key: 'tin',  color: '#0284c7', soft: '#f0f9ff', border: '#bae6fd', emoji: '💠' }
};

function getSubjectTheme(subject) {
  return SUBJECT_THEME_MAP[subject] || {
    key: 'default',
    color: '#6f6865',
    soft: '#faf9f7',
    border: '#d6d0ca',
    emoji: '⚪'
  };
}

const SUBJECT_ICONS = {
  // Toán học: dấu tích phân + đường cong
  toan: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 4c-2.5 0-3.5 1.5-4 8s-1.5 8-4 8"/><line x1="9" y1="12" x2="15" y2="12"/></svg>`,
  // Hóa học: bình tam giác (Erlenmeyer flask)
  hoa: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 3h6"/><path d="M10 3v6.5L4.5 19a1.5 1.5 0 0 0 1.3 2.2h12.4a1.5 1.5 0 0 0 1.3-2.2L14 9.5V3"/><path d="M6.8 15h10.4"/></svg>`,
  // Sinh học: chuỗi xoắn kép DNA
  sinh: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m10 16 1.5 1.5"/><path d="m14 8-1.5-1.5"/><path d="M15 2c-1.798 1.998-2.518 3.995-2.807 5.993"/><path d="m16.5 10.5 1 1"/><path d="m17 6-2.891-2.891"/><path d="M2 15c6.667-6 13.333 0 20-6"/><path d="m20 9 .891.891"/><path d="M3.109 14.109 4 15"/><path d="m6.5 12.5 1 1"/><path d="m7 18 2.891 2.891"/><path d="M9 22c1.798-1.998 2.518-3.995 2.807-5.993"/></svg>`,
  // Vật lí: mô hình nguyên tử / quỹ đạo
  ly: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="2"/><ellipse cx="12" cy="12" rx="9" ry="4" transform="rotate(35 12 12)"/><ellipse cx="12" cy="12" rx="9" ry="4" transform="rotate(-35 12 12)"/></svg>`,
  // Tiếng Anh: quả địa cầu ngôn ngữ
  anh: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a14 14 0 0 1 0 18"/><path d="M12 3a14 14 0 0 0 0 18"/></svg>`,
  // Ngữ văn: ngòi bút
  van: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>`,
  // Lịch sử: đồng hồ cát
  su: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 3h14"/><path d="M5 21h14"/><path d="M7 3v4l5 5-5 5v4"/><path d="M17 3v4l-5 5 5 5v4"/></svg>`,
  // Địa lí: la bàn
  dia: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><polygon points="15.5 8.5 13.5 13.5 8.5 15.5 10.5 10.5 15.5 8.5"/></svg>`,
  // Tin học: dấu ngoặc code
  tin: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>`,
  // Mặc định: quyển sách
  default: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>`
};

function getSubjectIcon(subject) {
  const theme = getSubjectTheme(subject);
  return SUBJECT_ICONS[theme.key] || SUBJECT_ICONS.default;
}

function applyCourseTheme() {
  const theme = getSubjectTheme(selectedSubject);
  if (courseDotEl) {
    courseDotEl.style.color = theme.color;
    courseDotEl.innerHTML = getSubjectIcon(selectedSubject);
  }
  if (courseTriggerLabelEl) courseTriggerLabelEl.textContent = `${selectedSubject} ${selectedGrade}`;
  if (coursePickerEl) {
    coursePickerEl.style.setProperty('--course-accent', theme.color);
    coursePickerEl.style.setProperty('--course-soft', theme.soft);
    coursePickerEl.style.setProperty('--course-border', theme.border);
  }
}

function closeCourseMenu() {
  if (!courseMenuEl || !courseTriggerEl) return;
  courseMenuEl.classList.add('hidden');
  courseTriggerEl.setAttribute('aria-expanded', 'false');
}

function renderCourseSelect() {
  if (!courseMenuEl) return;
  const options = getCourseOptions();
  const currentKey = `${selectedSubject}::${selectedGrade}`;
  if (!options.some((o) => `${o.subject}::${o.grade}` === currentKey) && options.length) {
    selectedSubject = options[0].subject;
    selectedGrade = options[0].grade;
  }

  const byGrade = new Map();
  options.forEach((o) => {
    if (!byGrade.has(o.grade)) byGrade.set(o.grade, []);
    byGrade.get(o.grade).push(o);
  });

  courseMenuEl.innerHTML = [...byGrade.entries()]
    .map(([grade, items]) => {
      const itemsHtml = items
        .map((o) => {
          const isActive = o.subject === selectedSubject && String(o.grade) === String(selectedGrade);
          const theme = getSubjectTheme(o.subject);
          return `
            <button
              type="button"
              class="course-option ${isActive ? 'active' : ''}"
              role="option"
              aria-selected="${isActive ? 'true' : 'false'}"
              data-subject="${escapeHtml(o.subject)}"
              data-grade="${escapeHtml(o.grade)}"
              style="--opt-color:${theme.color}; --opt-soft:${theme.soft};"
            >
              <span class="course-option-icon" aria-hidden="true">${getSubjectIcon(o.subject)}</span>
              <span class="course-option-label">${escapeHtml(o.label)}</span>
              ${isActive ? '<svg class="course-option-check" width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M2.8 7.4L5.6 10.2L11.2 4.2" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>' : ''}
            </button>`;
        })
        .join('');
      return `
        <div class="course-group">
          <div class="course-group-label">Lớp ${escapeHtml(grade)}</div>
          ${itemsHtml}
        </div>`;
    })
    .join('');

  courseMenuEl.querySelectorAll('.course-option').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedSubject = btn.dataset.subject;
      selectedGrade = btn.dataset.grade;
      saveCoursePref();
      renderCourseSelect();
      renderCatalog();
      closeCourseMenu();
    });
  });

  applyCourseTheme();
}

if (courseTriggerEl && courseMenuEl) {
  courseTriggerEl.addEventListener('click', (e) => {
    e.stopPropagation();
    const isOpen = !courseMenuEl.classList.contains('hidden');
    if (isOpen) {
      closeCourseMenu();
    } else {
      courseMenuEl.classList.remove('hidden');
      courseTriggerEl.setAttribute('aria-expanded', 'true');
    }
  });
  document.addEventListener('click', (e) => {
    if (coursePickerEl && !coursePickerEl.contains(e.target)) closeCourseMenu();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeCourseMenu();
  });
}



function formatShortDateVN(isoDate) {
  if (!isoDate) return '';
  const m = String(isoDate).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}` : formatDateVN(isoDate);
}

function renderCatalog() {
  const sid = getStudentId();
  const attemptMap = getLatestAttemptMap(sid);
  const draftsMap = getQuizDrafts(sid);
  const localRows = getLocalResults();

  // Cập nhật nút Gửi kết quả (chỉ hiện khi đã có bài làm)
  const myRowsCount = localRows.filter((r) => !sid || r.studentId === sid).length;
  if (shareBtnEl) shareBtnEl.classList.toggle('hidden', myRowsCount === 0);

  const courseTests = testList.filter(
    (t) => String(t.grade) === String(selectedGrade) && t.subject === selectedSubject
  );

  // 1. Tiến độ khóa học
  const totalCourse = courseTests.length;
  const doneCourse = courseTests.filter((t) => attemptMap.has(t.testId)).length;
  const coursePct = totalCourse ? Math.round((doneCourse / totalCourse) * 100) : 0;

  const progressHtml = totalCourse
    ? `
      <div class="course-progress">
        <div class="course-progress-head">
          <span>Tiến độ khóa học</span>
          <span class="course-progress-count">Đã làm ${doneCourse} / ${totalCourse} đề</span>
        </div>
        <div class="course-progress-track">
          <div class="course-progress-fill" style="width:${coursePct}%; background:${getSubjectTheme(selectedSubject).color};"></div>
        </div>
      </div>`
    : '';

  // 2. Xác định Bài tiếp theo (ưu tiên: Đang làm dở -> Mới giao/chưa làm đầu tiên -> Ôn tập đề gần nhất)
  const sortedCourseTests = [...courseTests].sort((a, b) =>
    String(a.testId || a.title).localeCompare(String(b.testId || b.title), 'vi', { numeric: true })
  );

  const completedRows = localRows
    .filter((r) => String(r.grade || '') === String(selectedGrade) && r.subject === selectedSubject && (!sid || r.studentId === sid))
    .sort((a, b) => String(b.timestamp || '').localeCompare(String(a.timestamp || '')));
  const lastCompletedRow = completedRows[0] || null;
  const lastCompletedTest = lastCompletedRow
    ? courseTests.find((t) => t.testId === lastCompletedRow.testId) || null
    : null;

  const draftCandidates = courseTests
    .map((t) => {
      const draft = draftsMap[t.testId];
      const draftAnswered = draft && draft.answers ? Object.keys(draft.answers).length : 0;
      return draft && draftAnswered > 0 ? { test: t, draft, draftAnswered } : null;
    })
    .filter(Boolean)
    .sort((a, b) => String(b.draft.updatedAt || '').localeCompare(String(a.draft.updatedAt || '')));
  const activeDraft = draftCandidates[0] || null;

  const unstartedTests = sortedCourseTests.filter(
    (t) => !attemptMap.has(t.testId) && !(draftsMap[t.testId] && Object.keys(draftsMap[t.testId].answers || {}).length > 0)
  );
  const newAssignedFirst = unstartedTests.find((t) => customIdSet.has(t.testId) || t.isNew) || null;
  const nextNewTest = newAssignedFirst || unstartedTests[0] || null;

  // Sắp xếp cố định từ trên xuống: Ôn tập -> Làm tiếp -> Đề mới (ngắn gọn, trang trọng)
  const orderedTasks = [];

  if (lastCompletedTest && lastCompletedRow) {
    const s10 = Number(lastCompletedRow.total)
      ? ((Number(lastCompletedRow.score) / Number(lastCompletedRow.total)) * 10).toFixed(1)
      : '0.0';
    orderedTasks.push({
      eyebrow: 'Ôn tập',
      title: lastCompletedTest.title,
      meta: `Gần nhất: ${s10}/10`,
      btn: 'Ôn tập',
      testId: lastCompletedTest.testId,
      chapter: lastCompletedTest.chapter,
      cardClass: 'todo-review'
    });
  }

  if (activeDraft) {
    const t = activeDraft.test;
    const totalLabel = t.questionsCount != null ? `/${t.questionsCount}` : '';
    orderedTasks.push({
      eyebrow: 'Làm tiếp',
      title: t.title,
      meta: `Đã làm ${activeDraft.draftAnswered}${totalLabel} câu`,
      btn: 'Làm tiếp',
      testId: t.testId,
      chapter: t.chapter,
      cardClass: 'todo-draft'
    });
  }

  if (nextNewTest) {
    const metaParts = [
      nextNewTest.questionsCount != null ? `${nextNewTest.questionsCount} câu` : null
    ].filter(Boolean);
    orderedTasks.push({
      eyebrow: 'Đề mới',
      title: nextNewTest.title,
      meta: metaParts.join(' · '),
      btn: 'Bắt đầu',
      testId: nextNewTest.testId,
      chapter: nextNewTest.chapter,
      cardClass: 'todo-new'
    });
  }

  let heroCardHtml = '';
  let activeChapterName = null;
  const secondaryCards = [];

  if (orderedTasks.length) {
    const first = orderedTasks[0];
    activeChapterName = first.chapter;
    heroCardHtml = `
      <div class="next-hero-card">
        <div class="next-hero-info">
          <div class="next-hero-eyebrow">${escapeHtml(first.eyebrow)}</div>
          <div class="next-hero-title">${escapeHtml(first.title)}</div>
          <div class="next-hero-meta">${escapeHtml(first.meta)}</div>
        </div>
        <button type="button" class="next-hero-btn start-test-btn" data-testid="${escapeHtml(first.testId)}">${escapeHtml(first.btn)}</button>
      </div>`;

    orderedTasks.slice(1, 3).forEach((item) => {
      secondaryCards.push(`
        <div class="todo-card ${item.cardClass}">
          <div class="todo-info">
            <div class="todo-title">${escapeHtml(item.eyebrow)}: ${escapeHtml(item.title)}</div>
            <div class="todo-sub">${escapeHtml(item.meta)}</div>
          </div>
          <button type="button" class="todo-btn start-test-btn" data-testid="${escapeHtml(item.testId)}">${escapeHtml(item.btn)}</button>
        </div>`);
    });
  }

  const secondaryHtml = secondaryCards.length
    ? `<div class="todo-list" style="margin-top:10px;">${secondaryCards.join('')}</div>`
    : '';

  if (!courseTests.length) {
    catalogContainer.innerHTML = `
      ${progressHtml}
      <div style="text-align:center; padding:32px 12px;" class="muted">
        Chưa có đề kiểm tra nào cho môn này.
      </div>`;
    return;
  }

  // 3. Nhóm theo Chương: mặc định đóng hết, chỉ mở chương đang học
  const groups = new Map();
  courseTests.forEach((t) => {
    const groupKey = t.chapter;
    if (!groups.has(groupKey)) groups.set(groupKey, { chapter: t.chapter, items: [] });
    groups.get(groupKey).items.push(t);
  });

  const chaptersHtml = [...groups.values()]
    .map((g, idx) => {
      g.items.sort((a, b) =>
        String(a.testId || a.title).localeCompare(String(b.testId || b.title), 'vi', { numeric: true })
      );
      const doneInChap = g.items.filter((t) => attemptMap.has(t.testId)).length;
      const isOpen = activeChapterName ? g.chapter === activeChapterName : idx === 0;

      // 5. Bỏ chữ "Chưa làm" lặp ở mọi dòng; chỉ đánh dấu bài đã làm (✓ 8/10), làm dở hoặc cần ôn
      const rowsHtml = g.items
        .map((t) => {
          const prev = attemptMap.get(t.testId);
          const draft = draftsMap[t.testId];
          const draftAnswered = draft && draft.answers ? Object.keys(draft.answers).length : 0;

          let statusHtml = '';
          if (draft && draftAnswered > 0) {
            statusHtml = `<span class="status-pill status-draft">Làm dở</span>`;
          } else if (prev) {
            const s10 = Number(prev.total) ? ((Number(prev.score) / Number(prev.total)) * 10).toFixed(1) : '0.0';
            const needReview = Number(prev.total) > 0 && Number(prev.score) / Number(prev.total) < 0.7;
            statusHtml = needReview
              ? `<span class="status-pill status-review">Cần ôn · ${prev.score}/${prev.total}</span>`
              : `<span class="status-pill status-done">✓ ${prev.score}/${prev.total}</span>`;
          }

          return `
            <button type="button" class="lesson-row start-test-btn" data-testid="${escapeHtml(t.testId)}">
              <span class="lesson-row-title">${escapeHtml(t.title)}</span>
              ${statusHtml ? `<span class="lesson-row-status">${statusHtml}</span>` : ''}
            </button>`;
        })
        .join('');

      return `
        <details class="chapter-group" ${isOpen ? 'open' : ''}>
          <summary>
            <div class="chapter-title-wrap">
              <span class="chapter-chevron">›</span>
              <span>${escapeHtml(g.chapter)}</span>
            </div>
            <span class="chapter-count">${doneInChap}/${g.items.length} đề</span>
          </summary>
          <div class="tests-list">${rowsHtml}</div>
        </details>`;
    })
    .join('');

  catalogContainer.innerHTML = `
    ${heroCardHtml}
    ${secondaryHtml}
    ${progressHtml}
    <div class="catalog-section">
      <div class="catalog-section-label">Theo chương</div>
      <div class="chapters-box">${chaptersHtml}</div>
    </div>`;

  catalogContainer.querySelectorAll('.start-test-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const testMeta = testList.find((t) => t.testId === btn.dataset.testid);
      if (testMeta) startQuiz(testMeta);
    });
  });
}

// Tách hàm render theo type để sau này thêm 'true_false' và 'short_answer'
function renderQuestionInput(q) {
  if (q.type === 'mcq') {
    const labels = ['A', 'B', 'C', 'D', 'E', 'F'];
    return q.options
      .map(
        (opt, i) => `
      <label class="option">
        <input type="radio" name="q_${escapeHtml(q.id)}" value="${i}" />
        <span class="rich-text"><strong>${labels[i]}.</strong> ${escapeHtml(opt)}</span>
      </label>`
      )
      .join('');
  }
  return `<p class="muted">Loại câu hỏi "${escapeHtml(q.type)}" sẽ được hỗ trợ ở bản cập nhật sau.</p>`;
}

function gradeQuestion(q, formData) {
  if (q.type === 'mcq') {
    const raw = formData.get(`q_${q.id}`);
    const picked = raw === null ? null : Number(raw);
    return { isCorrect: picked === q.answer, value: picked };
  }
  return { isCorrect: false, value: null };
}

function collectCurrentAnswers() {
  if (!currentTest) return {};
  const formData = new FormData(quizForm);
  const out = {};
  currentTest.questions.forEach((q) => {
    const raw = formData.get(`q_${q.id}`);
    if (raw !== null) out[q.id] = Number(raw);
  });
  return out;
}

function isQuizActive() {
  return Boolean(currentTest) && !quizSection.classList.contains('hidden');
}

function persistCurrentDraft() {
  if (!isQuizActive()) return;
  const studentId = getStudentId();
  if (!studentId) return;
  const answers = collectCurrentAnswers();
  if (Object.keys(answers).length === 0) return;
  saveQuizDraft(studentId, currentTest.testId, { answers });
}

function updateProgress() {
  if (!currentTest) return;
  const total = currentTest.questions.length;
  const answers = collectCurrentAnswers();
  const answered = Object.keys(answers).length;
  document.getElementById('progress-text').textContent = `${answered}/${total} câu`;
  document.getElementById('progress-fill').style.width = `${total ? (answered / total) * 100 : 0}%`;
  if (jumpUnansweredBtn) {
    const allDone = total > 0 && answered >= total;
    jumpUnansweredBtn.disabled = allDone;
    jumpUnansweredBtn.textContent = allDone ? 'Đã chọn hết ✓' : 'Tới câu chưa làm ↓';
  }
}

async function startQuiz(testMeta) {
  const studentId = getStudentId();
  const studentName = studentNameInput.value.trim();
  if (!studentId) {
    studentIdInput.classList.add('input-alert');
    studentIdInput.focus();
    alert('Vui lòng nhập Mã số học sinh ở khung phía trên trước khi làm bài.');
    return;
  }

  studentIdInput.classList.remove('input-alert');
  saveProfile(studentId, studentName);

  if (Array.isArray(testMeta.questions) && testMeta.questions.length) {
    currentTest = { ...testMeta };
  } else {
    let loaded;
    try {
      const res = await fetch(`${testMeta.file}?t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      loaded = await res.json();
    } catch (err) {
      alert(`Không tải được nội dung đề "${testMeta.title}". Lỗi: ${err.message}`);
      return;
    }
    currentTest = { ...testMeta, ...loaded };
  }

  document.getElementById('quiz-title').textContent =
    `[${currentTest.subject} ${currentTest.grade}] ${currentTest.title}`;
  document.getElementById('student-badge').textContent =
    `Mã HS: ${studentId}${studentName ? ' — ' + studentName : ''} • ${currentTest.chapter}`;

  quizForm.innerHTML = currentTest.questions
    .map(
      (q, idx) => `
    <div class="card question-card" data-qid="${escapeHtml(q.id)}">
      <div>
        <strong>Câu ${idx + 1}:</strong>
        ${q.tag ? `<span class="badge">${escapeHtml(q.tag)}</span>` : ''}
      </div>
      <div class="rich-text" style="margin: 10px 0 4px;">${escapeHtml(q.question)}</div>
      ${renderQuestionInput(q)}
    </div>`
    )
    .join('');

  const draft = getQuizDraft(studentId, currentTest.testId);
  if (draft && draft.answers) {
    Object.entries(draft.answers).forEach(([qid, val]) => {
      const radio = quizForm.querySelector(`input[name="q_${CSS.escape(qid)}"][value="${val}"]`);
      if (radio) radio.checked = true;
      const q = currentTest.questions.find((item) => item.id === qid);
      if (q) applyInstantFeedbackForQuestion(q, val, { lockAfter: true });
    });
  }

  submitBtn.disabled = false;
  document.getElementById('submit-status').textContent =
    draft && draft.answers && Object.keys(draft.answers).length
      ? 'Đã khôi phục tiến trình làm bài trước đó — bạn làm tiếp nhé.'
      : 'Tiến trình tự động lưu trên máy — có thể làm tiếp bất cứ lúc nào.';
  setupWrapper.classList.add('hidden');
  resultSection.classList.add('hidden');
  quizSection.classList.remove('hidden');

  updateProgress();
  renderMath(quizForm);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

async function handleSubmit() {
  submitBtn.disabled = true;
  document.getElementById('submit-status').textContent = 'Đang lưu kết quả...';

  const studentId = getStudentId();
  const studentName = studentNameInput.value.trim();
  const formData = new FormData(quizForm);

  let score = 0;
  const wrongTags = [];
  const answers = {};
  const detailsHtml = [];

  currentTest.questions.forEach((q, idx) => {
    const { isCorrect, value } = gradeQuestion(q, formData);
    answers[q.id] = value;
    if (isCorrect) {
      score += 1;
    } else if (q.tag) {
      wrongTags.push(q.tag);
    }
    const optLabels = ['A', 'B', 'C', 'D', 'E', 'F'];
    const pickedText = (value !== null && value !== undefined && Number.isInteger(Number(value)) && q.options && q.options[Number(value)] !== undefined)
      ? `${optLabels[Number(value)]}. ${escapeHtml(q.options[Number(value)])}`
      : (value !== null && value !== undefined && value !== '' ? escapeHtml(String(value)) : 'Chưa chọn');
    const correctText = (q.options && q.options[Number(q.answer)] !== undefined)
      ? `${optLabels[Number(q.answer)]}. ${escapeHtml(q.options[Number(q.answer)])}`
      : escapeHtml(String(q.answer ?? ''));

    detailsHtml.push(`
      <div class="card ${isCorrect ? 'result-ok' : 'result-bad'}" style="box-shadow:none; padding:16px;">
        <strong>Câu ${idx + 1} (${isCorrect ? 'Đúng' : 'Sai'}):</strong> <span class="rich-text">${escapeHtml(q.question)}</span>
        <div class="muted" style="font-size:13.5px; margin-top:6px;">
          Bạn chọn: <strong>${pickedText}</strong>${isCorrect ? '' : ` · Đáp án đúng: <strong>${correctText}</strong>`}
        </div>
        ${q.explanation ? `<div class="muted rich-text" style="margin-top:6px;"><em>Giải thích:</em> ${escapeHtml(q.explanation)}</div>` : ''}
      </div>`);
  });

  const total = currentTest.questions.length;
  const scale10 = total ? ((score / total) * 10).toFixed(1) : '0.0';
  const pct = total ? Math.round((score / total) * 100) : 0;

  const payload = {
    timestamp: new Date().toISOString(),
    studentId,
    studentName,
    grade: String(currentTest.grade || ''),
    subject: currentTest.subject || '',
    chapter: currentTest.chapter || '',
    testId: currentTest.testId,
    testTitle: currentTest.title,
    score,
    total,
    wrongTags: [...new Set(wrongTags)],
    answers
  };

  try {
    await submitResult(payload);
    clearQuizDraft(studentId, currentTest.testId);
    requestPersistentStorage();
    quizSection.classList.add('hidden');
    resultSection.classList.remove('hidden');
    resultSection.innerHTML = `
      <div class="result-hero">
        <div>
          <div style="font-size:12.5px; color:#fce4e4; font-weight:600;">${escapeHtml(currentTest.subject)} ${escapeHtml(currentTest.grade)} • HOÀN THÀNH</div>
          <h2 style="margin:4px 0 4px; font-size:20px;">${escapeHtml(currentTest.title)}</h2>
          <div style="font-size:13.5px; color:rgba(255,255,255,0.85);">Đã lưu kết quả cho Mã HS <strong>${escapeHtml(studentId)}</strong></div>
        </div>
        <div style="text-align:right;">
          <div class="result-score-big">${scale10} <span style="font-size:16px; font-weight:500; color:rgba(255,255,255,0.85);">/ 10</span></div>
          <div style="font-size:13px; color:#fce4e4;">Đúng ${score}/${total} câu (${pct}%)</div>
        </div>
      </div>

      ${detailsHtml.join('')}

      ${getUserRole() === 'teacher' ? '' : `<div class="export-reminder" style="margin-top:16px;">Bấm <strong>"Gửi cho thầy/cô"</strong> để gửi kết quả qua Zalo / Messenger${getExportStatus(studentId).pending > 1 ? ` (đang có ${getExportStatus(studentId).pending} bài chưa gửi)` : ''}.</div>`}
      <div class="row" style="margin-top: 12px;">
        <button id="result-share-btn" type="button">Gửi cho thầy/cô</button>
        <button id="result-copy-btn" type="button" class="outline-primary">Sao chép tin nhắn</button>
        <button id="back-catalog-btn" type="button" class="secondary">Quay lại kho đề</button>
      </div>
      <div id="result-send-status" class="send-status hidden" role="status"></div>
      <div style="margin-top:10px;"><button id="result-export-btn" type="button" class="link-btn">Hoặc tải file kết quả (.json)</button></div>
    `;
    const resultStatusEl = document.getElementById('result-send-status');
    const doSend = async (mode) => {
      const sel = selectRowsToSend(studentId, { resendIfNone: true });
      const res = await sendResultsText(sel.rows, mode);
      resultStatusEl.textContent = describeSendResult(res, sel.remaining);
      resultStatusEl.classList.remove('hidden');
      updateLocalCounter();
    };
    document.getElementById('result-share-btn').addEventListener('click', () => doSend('share'));
    document.getElementById('result-copy-btn').addEventListener('click', () => doSend('copy'));
    document.getElementById('result-export-btn').addEventListener('click', () => {
      downloadLocalResults(studentId);
      updateLocalCounter();
    });
    document.getElementById('back-catalog-btn').addEventListener('click', () => {
      resultSection.classList.add('hidden');
      setupWrapper.classList.remove('hidden');
      updateLocalCounter();
      renderCatalog();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
    renderMath(resultSection);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } catch (err) {
    submitBtn.disabled = false;
    document.getElementById('submit-status').textContent = 'Lỗi lưu kết quả, thử lại nhé.';
  }
}

function applyInstantFeedbackForQuestion(q, pickedValue, opts = {}) {
  const { lockAfter = true } = opts;
  if (!q || q.type !== 'mcq') return;
  const card = quizForm.querySelector(`.question-card[data-qid="${CSS.escape(q.id)}"]`);
  if (!card) return;

  const inputs = Array.from(card.querySelectorAll(`input[type="radio"][name="q_${CSS.escape(q.id)}"]`));
  const labels = Array.from(card.querySelectorAll('label.option'));
  const hasPicked = pickedValue !== null && pickedValue !== undefined && pickedValue !== '';
  const pickedNum = hasPicked ? Number(pickedValue) : null;
  const correctNum = Number(q.answer);

  labels.forEach((lbl) => {
    lbl.classList.remove('option-correct', 'option-wrong', 'option-locked');
  });

  if (!hasPicked) {
    inputs.forEach((inp) => {
      inp.disabled = false;
      inp.dataset.locked = '0';
    });
    card.classList.remove('q-graded', 'q-is-correct', 'q-is-wrong');
    const expEl = card.querySelector('.q-instant-explain');
    if (expEl) {
      expEl.classList.add('hidden');
      expEl.innerHTML = '';
    }
    return;
  }

  const isCorrect = pickedNum === correctNum;

  labels.forEach((lbl, idx) => {
    if (idx === correctNum) lbl.classList.add('option-correct');
    if (!isCorrect && idx === pickedNum) lbl.classList.add('option-wrong');
    if (lockAfter) lbl.classList.add('option-locked');
  });

  // Giữ ô đang được chọn không bị disabled để FormData vẫn đọc được đáp án
  if (lockAfter) {
    inputs.forEach((inp) => {
      const idx = Number(inp.value);
      const isSelected = idx === pickedNum;
      inp.disabled = !isSelected;
      inp.dataset.locked = '1';
    });
  }

  card.classList.add('q-graded', isCorrect ? 'q-is-correct' : 'q-is-wrong');

  let expEl = card.querySelector('.q-instant-explain');
  if (!expEl) {
    expEl = document.createElement('div');
    expEl.className = 'q-instant-explain rich-text';
    card.appendChild(expEl);
  }
  const optLabels = ['A', 'B', 'C', 'D', 'E', 'F'];
  const correctLabel = optLabels[correctNum] ?? String(correctNum);
  const verdict = isCorrect
    ? `<strong>Chính xác</strong> · Đáp án ${correctLabel}`
    : `<strong>Chưa đúng</strong> · Đáp án đúng: ${correctLabel}`;
  const explainHtml = q.explanation
    ? `<div class="q-instant-explain-body"><em>Lời giải:</em> ${escapeHtml(q.explanation)}</div>`
    : '';
  expEl.innerHTML = `<div class="q-instant-verdict">${verdict}</div>${explainHtml}`;
  expEl.classList.remove('hidden');
  if (window.renderMathInElement) {
    window.renderMathInElement(expEl, {
      delimiters: [
        { left: '$$', right: '$$', display: true },
        { left: '$', right: '$', display: false }
      ],
      throwOnError: false
    });
  }
}

function clearInstantFeedbackAll() {
  if (!currentTest) return;
  currentTest.questions.forEach((q) => {
    applyInstantFeedbackForQuestion(q, null, { lockAfter: false });
  });
}

quizForm.addEventListener('change', (e) => {
  const target = e.target;
  if (target && target.matches && target.matches('input[type="radio"]')) {
    const qid = target.name.replace(/^q_/, '');
    const q = currentTest && currentTest.questions ? currentTest.questions.find((item) => item.id === qid) : null;
    if (q) {
      if (target.dataset.locked === '1') {
        const card = quizForm.querySelector(`.question-card[data-qid="${CSS.escape(q.id)}"]`);
        const draft = getQuizDraft(getStudentId(), currentTest.testId);
        const lockedVal = draft && draft.answers && draft.answers[q.id] !== undefined ? draft.answers[q.id] : Number(target.value);
        if (card) {
          card.querySelectorAll(`input[type="radio"][name="q_${CSS.escape(q.id)}"]`).forEach((inp) => {
            inp.checked = Number(inp.value) === Number(lockedVal);
          });
        }
        return;
      }
      applyInstantFeedbackForQuestion(q, Number(target.value), { lockAfter: true });
    }
  }
  updateProgress();
  persistCurrentDraft();
});
submitBtn.addEventListener('click', handleSubmit);

cancelBtn.addEventListener('click', () => {
  persistCurrentDraft();
  quizSection.classList.add('hidden');
  setupWrapper.classList.remove('hidden');
  renderCatalog();
  window.scrollTo({ top: 0, behavior: 'smooth' });
});

if (resetDraftBtn) {
  resetDraftBtn.addEventListener('click', () => {
    if (!currentTest) return;
    if (!confirm('Xóa các đáp án đang làm dở của đề này để làm lại từ đầu?')) return;
    clearQuizDraft(getStudentId(), currentTest.testId);
    quizForm.reset();
    clearInstantFeedbackAll();
    updateProgress();
    document.getElementById('submit-status').textContent = 'Đã đặt lại bài làm từ đầu.';
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
}

if (jumpUnansweredBtn) {
  jumpUnansweredBtn.addEventListener('click', () => {
    if (!currentTest) return;
    const answers = collectCurrentAnswers();
    const firstMissing = currentTest.questions.find((q) => !(q.id in answers));
    if (!firstMissing) return;
    const card = quizForm.querySelector(`.question-card[data-qid="${CSS.escape(firstMissing.id)}"]`);
    if (!card) return;
    card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    card.classList.remove('q-highlight');
    void card.offsetWidth;
    card.classList.add('q-highlight');
  });
}

document.addEventListener('visibilitychange', () => {
  if (isQuizActive() && document.hidden) {
    persistCurrentDraft();
  }
});

window.addEventListener('pagehide', () => {
  if (isQuizActive()) {
    persistCurrentDraft();
  }
});

document.getElementById('share-btn').addEventListener('click', async () => {
  const sid = getStudentId();
  if (!sid) {
    studentIdInput.classList.add('input-alert');
    studentIdInput.focus();
    alert('Vui lòng nhập Mã số học sinh trước khi gửi kết quả.');
    return;
  }
  let sel = selectRowsToSend(sid);
  if (!sel.rows.length) {
    if (!getLocalResults().some((r) => r.studentId === sid)) {
      alert('Bạn chưa có bài làm nào để gửi.');
      return;
    }
    if (!confirm('Bạn đã gửi hết các bài rồi. Gửi lại vài bài gần nhất cho chắc?')) return;
    sel = selectRowsToSend(sid, { resendIfNone: true });
  }
  const res = await sendResultsText(sel.rows, 'share');
  sendStatusEl.textContent = describeSendResult(res, sel.remaining);
  sendStatusEl.classList.remove('hidden');
  updateLocalCounter();
});

const exportBtnEl = document.getElementById('export-btn');
if (exportBtnEl) {
  exportBtnEl.addEventListener('click', () => {
    const sid = getStudentId();
    downloadLocalResults(sid);
    updateLocalCounter();
  });
}

studentIdInput.addEventListener('input', () => {
  studentIdInput.classList.remove('input-alert');
  saveProfile(getStudentId(), studentNameInput.value.trim());
  updateLocalCounter();
  renderCatalog();
});

studentIdInput.addEventListener('blur', () => {
  const normalized = getStudentId();
  if (studentIdInput.value !== normalized) {
    studentIdInput.value = normalized;
    saveProfile(normalized, studentNameInput.value.trim());
    updateLocalCounter();
    renderCatalog();
  }
});

studentNameInput.addEventListener('input', () => {
  saveProfile(getStudentId(), studentNameInput.value.trim());
});

function normalizeTestMeta(t) {
  return {
    ...t,
    grade: String(t.grade || '12'),
    subject: t.subject || 'Toán',
    chapter: t.chapter || 'Chủ đề chung'
  };
}

function rebuildCombinedTestList() {
  const custom = getCustomTests().map(normalizeTestMeta);
  customIdSet = new Set(custom.map((t) => t.testId));
  const byId = new Map();
  // Đề tự tạo / đề nhập từ GV luôn được ưu tiên hiển thị trước
  custom.forEach((t) => byId.set(t.testId, t));
  builtinTestList.forEach((t) => {
    if (!byId.has(t.testId)) byId.set(t.testId, t);
  });
  testList = [...byId.values()];
}

if (importQuizBtn && importQuizInput) {
  importQuizBtn.addEventListener('click', () => importQuizInput.click());
  importQuizInput.addEventListener('change', async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;

    let totalAdded = 0;
    let totalUpdated = 0;
    let firstImported = null;

    for (const file of files) {
      try {
        const parsed = JSON.parse(await file.text());
        const { added, updated, imported } = importCustomTestsFromJson(parsed);
        totalAdded += added;
        totalUpdated += updated;
        if (!firstImported && imported.length) firstImported = imported[0];
      } catch {
        alert(`File "${file.name}" không đúng định dạng đề thi SAMEE Quiz.`);
      }
    }

    importQuizInput.value = '';
    if (totalAdded + totalUpdated === 0) {
      alert('Không tìm thấy đề thi hợp lệ trong file vừa chọn.');
      return;
    }

    rebuildCombinedTestList();
    // Tự động chuyển sang đúng Khối và Môn của đề vừa nhập để học sinh thấy ngay
    if (firstImported) {
      selectedGrade = String(firstImported.grade || '12');
      selectedSubject = firstImported.subject || 'Sinh';
      saveCoursePref();
    }
    renderCourseSelect();
    renderCatalog();

    const parts = [];
    if (totalAdded) parts.push(`thêm mới ${totalAdded} đề`);
    if (totalUpdated) parts.push(`cập nhật ${totalUpdated} đề`);
    alert(`Đã nhập thành công (${parts.join(', ')}). Bạn có thể bấm "Làm bài →" ngay!`);
  });
}

function showIncomingCard(test, isNew) {
  const sid = getStudentId();
  const prev = getLatestAttemptMap(sid).get(test.testId);
  const meta = [`${escapeHtml(test.subject)} ${escapeHtml(test.grade)}`, `${test.questions.length} câu`].join(' · ');
  const prevHtml = prev
    ? `<div class="muted" style="margin-top:4px;">Bạn đã làm đề này: ${Number(prev.total) ? ((Number(prev.score) / Number(prev.total)) * 10).toFixed(1) : '0.0'}/10. Có thể làm lại.</div>`
    : '';
  incomingEl.innerHTML = `
    <div class="incoming-title">📩 ${isNew ? 'Đã nhận đề từ giáo viên' : 'Đề đã có sẵn trong máy'}</div>
    <div style="font-size:17px; font-weight:700; margin-top:4px;">${escapeHtml(test.title)}</div>
    <div class="muted">${meta}</div>
    ${prevHtml}
    ${sid ? '' : '<div class="muted" style="margin-top:6px;">Hãy nhập <strong>Mã số học sinh</strong> ở khung bên dưới trước khi bắt đầu.</div>'}
    <div class="row" style="margin-top:12px;">
      <button id="incoming-start" type="button">Làm bài ngay →</button>
      <button id="incoming-later" type="button" class="secondary">Để sau</button>
    </div>`;
  incomingEl.classList.remove('hidden');
  document.getElementById('incoming-start').addEventListener('click', () => {
    if (!getStudentId()) {
      studentIdInput.classList.add('input-alert');
      studentIdInput.focus();
      studentIdInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    incomingEl.classList.add('hidden');
    startQuiz(test);
  });
  document.getElementById('incoming-later').addEventListener('click', () => incomingEl.classList.add('hidden'));
  incomingEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function receiveTest(rawTest) {
  const { added, imported } = importCustomTestsFromJson(rawTest);
  if (!imported.length) throw new Error('Đề không hợp lệ.');
  rebuildCombinedTestList();
  const t = imported[0];
  selectedGrade = String(t.grade || '12');
  selectedSubject = t.subject || 'Sinh';
  saveCoursePref();
  renderCourseSelect();
  renderCatalog();
  showIncomingCard(t, added > 0);
}

async function handleIncomingLink() {
  if (!/^#t=/.test(location.hash)) return;
  try {
    const test = await parseTestFromHash(location.hash);
    history.replaceState(null, '', location.pathname + location.search);
    receiveTest(test);
  } catch (err) {
    history.replaceState(null, '', location.pathname + location.search);
    incomingEl.innerHTML = `<div class="incoming-title">Không mở được đề</div><div class="muted" style="margin-top:4px;">${escapeHtml(err.message || 'Link bị thiếu hoặc sai. Hãy nhờ thầy/cô gửi lại link.')}</div>`;
    incomingEl.classList.remove('hidden');
  }
}

function initInAppWarning() {
  const app = detectInAppBrowser();
  if (!app || sessionStorage.getItem('samee_inapp_dismissed') === '1') return;
  inappWarnEl.innerHTML = `
    <strong>Bạn đang mở bằng trình duyệt của ${escapeHtml(app)}.</strong>
    Dữ liệu bài làm có thể không giữ lại khi bạn mở lại bằng cách khác. Để ổn định hơn, hãy mở bằng
    <strong>Safari / Chrome</strong> (bấm dấu ⋯ → "Mở bằng trình duyệt"), hoặc sao chép link rồi dán vào Safari / Chrome.
    Dù dùng cách nào, hãy bấm <strong>Gửi cho thầy/cô</strong> ngay sau khi làm xong.
    <div class="row" style="margin-top:8px;">
      <button id="inapp-copy" type="button" class="btn-sm outline-primary">Sao chép link</button>
      <button id="inapp-ok" type="button" class="btn-sm secondary">Tôi hiểu, tiếp tục</button>
    </div>`;
  inappWarnEl.classList.remove('hidden');
  document.getElementById('inapp-copy').addEventListener('click', async (e) => {
    const ok = await copyText(INITIAL_HREF);
    e.target.textContent = ok ? 'Đã sao chép link' : 'Không sao chép được';
  });
  document.getElementById('inapp-ok').addEventListener('click', () => {
    sessionStorage.setItem('samee_inapp_dismissed', '1');
    inappWarnEl.classList.add('hidden');
  });
}

if (pasteLinkBtn) {
  pasteLinkBtn.addEventListener('click', () => {
    pasteLinkRow.classList.toggle('hidden');
    if (!pasteLinkRow.classList.contains('hidden')) pasteLinkInput.focus();
  });
  pasteLinkGo.addEventListener('click', async () => {
    try {
      const test = await parseTestFromText(pasteLinkInput.value);
      receiveTest(test);
      pasteLinkInput.value = '';
      pasteLinkRow.classList.add('hidden');
    } catch (err) {
      alert(err.message || 'Không đọc được link/mã đề này.');
    }
  });
}


function syncStudentCompactUI() {
  const sid = getStudentId();
  const sname = studentNameInput ? studentNameInput.value.trim() : '';
  if (!studentCompactRow || !studentFormWrap) return;
  if (sid) {
    const label = sname ? `${sname} (${sid})` : `ID: ${sid}`;
    if (studentCompactText) studentCompactText.textContent = label;
    studentCompactRow.classList.remove('hidden');
    studentFormWrap.classList.add('hidden');
  } else {
    studentCompactRow.classList.add('hidden');
    studentFormWrap.classList.remove('hidden');
  }
}

if (studentEditBtn) {
  studentEditBtn.addEventListener('click', () => {
    studentCompactRow.classList.add('hidden');
    studentFormWrap.classList.remove('hidden');
    studentIdInput.focus();
  });
}
if (studentSaveBtn) {
  studentSaveBtn.addEventListener('click', () => {
    saveProfile(getStudentId(), studentNameInput.value.trim());
    syncStudentCompactUI();
    updateLocalCounter();
    renderCatalog();
  });
}

if (addTestBtn && addTestMenu) {
  addTestBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const isOpen = !addTestMenu.classList.contains('hidden');
    addTestMenu.classList.toggle('hidden', isOpen);
    addTestBtn.setAttribute('aria-expanded', isOpen ? 'false' : 'true');
  });
  document.addEventListener('click', (e) => {
    if (addTestWrap && !addTestWrap.contains(e.target)) {
      addTestMenu.classList.add('hidden');
      addTestBtn.setAttribute('aria-expanded', 'false');
    }
  });
  addTestMenu.querySelectorAll('.add-test-option').forEach((btn) => {
    btn.addEventListener('click', () => {
      addTestMenu.classList.add('hidden');
      addTestBtn.setAttribute('aria-expanded', 'false');
    });
  });
}

async function init() {
  const saved = getSavedProfile();
  if (saved.studentId) studentIdInput.value = normalizeStudentId(saved.studentId);
  requestPersistentStorage();
  if (saved.studentName) studentNameInput.value = saved.studentName;
  syncStudentCompactUI();
  updateLocalCounter();

  try {
    const res = await fetch(`./tests/index.json?t=${Date.now()}`, { cache: 'no-store' });
    if (res.ok) {
      const raw = await res.json();
      if (Array.isArray(raw)) {
        builtinTestList = raw.map(normalizeTestMeta);
      }
    }
  } catch (err) {
    console.warn('[SAMEE Quiz] Built-in tests index unavailable:', err);
  }

  loadSavedCourse();
  rebuildCombinedTestList();
  renderCourseSelect();
  renderCatalog();
  initInAppWarning();
  await handleIncomingLink();

  const pendingRetryId = localStorage.getItem('samee_quiz_retry_wrong_v1');
  if (pendingRetryId) {
    localStorage.removeItem('samee_quiz_retry_wrong_v1');
    const retryTest = testList.find((t) => t.testId === pendingRetryId);
    if (retryTest) startQuiz(retryTest);
  }
}

init();
