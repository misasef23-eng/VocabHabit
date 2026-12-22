import {
  setUserRole,
  getCustomTests,
  upsertCustomTest,
  deleteCustomTest,
  importCustomTestsFromJson,
  downloadTestFile,
  shareAllCustomTests
} from './api.js';
import {
  buildTestLink,
  buildTestMessage,
  shareText,
  copyText,
  getPublicBaseUrl,
  getSavedPublicUrl,
  savePublicUrl,
  isLocalAddress
} from './share.js';
import { initLayout } from './layout.js';

initLayout('editor');

const DRAFT_KEY = 'samee_quiz_editor_draft_v2';
const LABELS = ['A', 'B', 'C', 'D', 'E', 'F'];

const SUBJECT_META = {
  'Toán': { code: 'TOAN' },
  'Hóa': { code: 'HOA' },
  'Sinh': { code: 'SINH' }
};

const savedTestsListEl = document.getElementById('saved-tests-list');
const importBankBtn = document.getElementById('import-bank-btn');
const importBankFile = document.getElementById('import-bank-file');
const shareAllBtn = document.getElementById('share-all-btn');
const newTestBtn = document.getElementById('new-test-btn');
const editorFormCard = document.getElementById('editor-form-card');
const editorModeTitle = document.getElementById('editor-mode-title');

const metaGrade = document.getElementById('meta-grade');
const metaSubject = document.getElementById('meta-subject');
const metaDate = document.getElementById('meta-date');
const metaChapter = document.getElementById('meta-chapter');
const metaTitle = document.getElementById('meta-title');
const metaTestId = document.getElementById('meta-testid');
const metaTime = document.getElementById('meta-time');
const chapterSuggestions = document.getElementById('chapter-suggestions');

const quickPasteInput = document.getElementById('quick-paste-input');
const parseReplaceBtn = document.getElementById('parse-replace-btn');
const parseAppendBtn = document.getElementById('parse-append-btn');
const fillSampleBtn = document.getElementById('fill-sample-btn');
const parseStatus = document.getElementById('parse-status');

const questionsListEl = document.getElementById('questions-editor-list');
const qCountBadge = document.getElementById('q-count-badge');
const addQuestionBtn = document.getElementById('add-question-btn');
const addQuestionBottomBtn = document.getElementById('add-question-bottom-btn');

const saveTestBtn = document.getElementById('save-test-btn');
const saveShareBtn = document.getElementById('save-share-btn');
const saveTestTopBtn = document.getElementById('save-test-top-btn');
const saveShareTopBtn = document.getElementById('save-share-top-btn');
const switchToTeacherBtn = document.getElementById('switch-to-teacher-btn');

let builtinIndex = [];
let manualTestId = false;
let editingTestId = null;

let state = {
  grade: '12',
  subject: 'Toán',
  date: new Date().toISOString().slice(0, 10),
  chapter: '',
  title: '',
  testId: '',
  timeLimitMinutes: 15,
  questions: []
};

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Câu hỏi chưa được giáo viên chọn đáp án đúng (vd. dán đề thiếu dấu *) thì phải cảnh báo, không được mặc định là A
function isAnswerSet(q) {
  return q.answerSet !== false;
}

function formatDateVN(dateStr) {
  if (!dateStr) return '';
  const parts = String(dateStr).split('-');
  if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
  return dateStr;
}

function getSubjectClass(subject) {
  if (subject === 'Toán') return 'subj-toan';
  if (subject === 'Hóa') return 'subj-hoa';
  if (subject === 'Sinh') return 'subj-sinh';
  return '';
}

function renderMath(el) {
  if (!el || !window.renderMathInElement) return;
  window.renderMathInElement(el, {
    delimiters: [
      { left: '$$', right: '$$', display: true },
      { left: '$', right: '$', display: false }
    ],
    throwOnError: false
  });
}

function extractNumber(text, keywordRegex) {
  const m = String(text || '').match(keywordRegex);
  return m ? Number(m[1]) : null;
}

function getExistingTestIds(excludeId = null) {
  const ids = new Set();
  builtinIndex.forEach((t) => {
    if (t && t.testId) ids.add(t.testId);
  });
  getCustomTests().forEach((t) => {
    if (t && t.testId) ids.add(t.testId);
  });
  if (excludeId) ids.delete(excludeId);
  return ids;
}

function makeUniqueTestId(baseId, excludeId = null) {
  const taken = getExistingTestIds(excludeId);
  if (!taken.has(baseId)) return baseId;
  let n = 2;
  while (taken.has(`${baseId}-${n}`)) n += 1;
  return `${baseId}-${n}`;
}

function autoSuggestTestId() {
  if (manualTestId) return;
  const subj = SUBJECT_META[state.subject] || { code: 'DE' };
  const chapNum = extractNumber(state.chapter, /(?:chương|chuong|chủ đề|chu de)\s*(\d+)/i);
  const lessonNum = extractNumber(state.title, /(?:buổi|buoi|bài|bai|đề|de)\s*(\d+)/i);
  const cCode = chapNum !== null ? `C${chapNum}` : 'C1';
  const bCode = lessonNum !== null
    ? `B${String(lessonNum).padStart(2, '0')}`
    : `B${(state.date || '').slice(5).replace('-', '') || '01'}`;

  const baseId = `${subj.code}${state.grade}-${cCode}-${bCode}`;
  state.testId = makeUniqueTestId(baseId, editingTestId);
  metaTestId.value = state.testId;
}

function createEmptyQuestion() {
  return {
    type: 'mcq',
    tag: '',
    question: '',
    options: ['', '', '', ''],
    answer: 0,
    answerSet: false,
    explanation: ''
  };
}

function saveDraft() {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ state, manualTestId, editingTestId }));
  } catch {
    // Ignore quota errors
  }
}

function loadDraft() {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.state) {
      state = { ...state, ...parsed.state };
      manualTestId = Boolean(parsed.manualTestId);
      editingTestId = parsed.editingTestId || null;
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

function syncMetaInputsFromState() {
  metaGrade.value = state.grade || '12';
  metaSubject.value = state.subject || 'Toán';
  metaDate.value = state.date || new Date().toISOString().slice(0, 10);
  metaChapter.value = state.chapter || '';
  metaTitle.value = state.title || '';
  metaTestId.value = state.testId || '';
  metaTime.value = state.timeLimitMinutes || 15;
  editorModeTitle.textContent = editingTestId
    ? `Đang chỉnh sửa: ${state.title || editingTestId}`
    : 'Soạn đề kiểm tra mới';
}

function updateChapterSuggestions() {
  const all = [...getCustomTests(), ...builtinIndex];
  const chapters = [...new Set(
    all
      .filter((t) => String(t.grade) === String(state.grade) && t.subject === state.subject)
      .map((t) => t.chapter)
      .filter(Boolean)
  )];
  chapterSuggestions.innerHTML = chapters.map((c) => `<option value="${escapeHtml(c)}"></option>`).join('');
}

// ===== PHẦN 1: DANH SÁCH QUẢN LÝ FILE ĐỀ ĐÃ LƯU =====
function renderSavedTestsList() {
  const list = getCustomTests();
  if (!list.length) {
    savedTestsListEl.innerHTML = `
      <div class="muted" style="text-align:center; padding: 20px 12px; border: 1px dashed var(--border-strong); border-radius: 10px;">
        Chưa có đề nào trong kho của bạn. Hãy soạn đề bên dưới rồi bấm <strong>Lưu vào kho đề</strong> hoặc <strong>Nhập file đề (.json)</strong>.
      </div>`;
    return;
  }

  savedTestsListEl.innerHTML = `
    <div class="saved-tests-wrap">
      ${list
        .map((t) => {
          const isEditing = editingTestId === t.testId;
          const metaParts = [
            t.chapter,
            `${t.questions.length} câu`,
            `${t.timeLimitMinutes} phút`,
            formatDateVN(t.date)
          ].filter(Boolean);
          return `
            <div class="saved-test-row ${isEditing ? 'is-editing' : ''}">
              <div class="test-row-info">
                <div class="row" style="gap: 8px;">
                  <span class="subj-tag ${getSubjectClass(t.subject)}">${escapeHtml(t.subject)} ${escapeHtml(t.grade)}</span>
                  <span class="test-row-title">${escapeHtml(t.title)}</span>
                </div>
                <div class="test-row-meta">${escapeHtml(metaParts.join(' · '))}</div>
              </div>
              <div class="saved-test-actions">
                <button type="button" class="btn-sm share-saved-btn" data-id="${escapeHtml(t.testId)}">Gửi link</button>
                <button type="button" class="outline-primary btn-sm dl-saved-btn" data-id="${escapeHtml(t.testId)}">Tải file</button>
                <button type="button" class="secondary btn-sm edit-saved-btn" data-id="${escapeHtml(t.testId)}">Sửa</button>
                <button type="button" class="danger btn-sm del-saved-btn" data-id="${escapeHtml(t.testId)}">Xóa</button>
              </div>
            </div>`;
        })
        .join('')}
    </div>`;

  savedTestsListEl.querySelectorAll('.share-saved-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = getCustomTests().find((t) => t.testId === btn.dataset.id);
      if (target) openLinkPanel(target);
    });
  });

  savedTestsListEl.querySelectorAll('.dl-saved-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = getCustomTests().find((t) => t.testId === btn.dataset.id);
      if (target) downloadTestFile(target);
    });
  });

  savedTestsListEl.querySelectorAll('.edit-saved-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = getCustomTests().find((t) => t.testId === btn.dataset.id);
      if (!target) return;
      loadTestIntoEditor(target, true);
      editorFormCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });

  savedTestsListEl.querySelectorAll('.del-saved-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = getCustomTests().find((t) => t.testId === btn.dataset.id);
      if (!target) return;
      if (!confirm(`Xóa đề "${target.title}" khỏi kho đề?`)) return;
      deleteCustomTest(target.testId);
      if (editingTestId === target.testId) editingTestId = null;
      syncMetaInputsFromState();
      renderSavedTestsList();
    });
  });
}

// ===== QUICK PASTE PARSER =====
function parseQuickPaste(rawText) {
  const lines = String(rawText || '').replace(/\r\n?/g, '\n').split('\n');
  const parsed = [];
  let current = null;
  let section = 'question';
  let lastOptIdx = -1;

  const flush = () => {
    if (!current) return;
    current.question = current.question.trim();
    current.tag = current.tag.trim();
    current.explanation = current.explanation.trim();
    current.options = current.options.map((o) => o.trim());
    while (current.options.length < 4) current.options.push('');
    if (current.answer < 0 || current.answer >= current.options.length) current.answer = 0;
    if (current.question || current.options.some(Boolean)) {
      parsed.push(current);
    }
    current = null;
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    // Dòng kiểu "2) ..." chỉ được coi là câu mới khi câu trước đã có đáp án (tránh nhận nhầm số thứ tự nằm trong đề bài)
    const headMatch = line.match(/^(?:Câu|Bài)\s*\d+\s*(?:\[([^\]]+)\])?\s*[:.)\-]?\s*(.*)$/i);
    const numMatch = line.match(/^\d+\s*[.)]\s+(?:\[([^\]]+)\])?\s*(.*)$/);
    const numStartsQuestion =
      numMatch && (!current || current.options.some(Boolean) || section === 'explanation');
    const qMatch = headMatch || (numStartsQuestion ? numMatch : null);

    if (qMatch) {
      flush();
      current = {
        type: 'mcq',
        tag: qMatch[1] || '',
        question: qMatch[2] || '',
        options: [],
        answer: 0,
        answerSet: false,
        explanation: ''
      };
      section = 'question';
      lastOptIdx = -1;
      continue;
    }

    if (!current) {
      current = {
        type: 'mcq',
        tag: '',
        question: line,
        options: [],
        answer: 0,
        answerSet: false,
        explanation: ''
      };
      section = 'question';
      continue;
    }

    const tagMatch = line.match(/^(?:Tag|Chuyên đề|Chủ đề)\s*:\s*(.+)$/i);
    if (tagMatch) {
      current.tag = tagMatch[1].trim();
      continue;
    }

    const ansMatch = line.match(/^(?:Đáp án|ĐA|Answer)\s*:\s*([A-F])\b/i);
    if (ansMatch) {
      const idx = LABELS.indexOf(ansMatch[1].toUpperCase());
      if (idx !== -1) {
        current.answer = idx;
        current.answerSet = true;
      }
      continue;
    }

    const expMatch =
      line.match(/^(?:Giải thích|Lời giải|Hướng dẫn|HD|GT)\s*:\s*(.*)$/i) ||
      line.match(/^>\s*(.*)$/);
    if (expMatch) {
      current.explanation = current.explanation
        ? `${current.explanation}\n${expMatch[1]}`
        : expMatch[1];
      section = 'explanation';
      continue;
    }

    const optMatch = line.match(/^(\*)?\s*([A-F])\s*[.)]\s*(.+)$/i);
    if (optMatch) {
      const isCorrect = Boolean(optMatch[1]);
      const letterIdx = LABELS.indexOf(optMatch[2].toUpperCase());
      const optText = optMatch[3].trim();
      if (letterIdx !== -1) {
        while (current.options.length <= letterIdx) current.options.push('');
        current.options[letterIdx] = optText;
        if (isCorrect) {
          current.answer = letterIdx;
          current.answerSet = true;
        }
        lastOptIdx = letterIdx;
        section = 'option';
        continue;
      }
    }

    if (section === 'question') {
      current.question = current.question ? `${current.question}\n${line}` : line;
    } else if (section === 'option' && lastOptIdx >= 0) {
      current.options[lastOptIdx] = `${current.options[lastOptIdx]} ${line}`.trim();
    } else if (section === 'explanation') {
      current.explanation = current.explanation ? `${current.explanation}\n${line}` : line;
    }
  }

  flush();
  return parsed;
}

// ===== LIVE KATEX PREVIEW =====
function updateQuestionPreview(cardEl, q, idx) {
  const previewEl = cardEl.querySelector('.q-live-preview');
  if (!previewEl) return;

  const optsHtml = q.options
    .map((opt, oi) => {
      const isAns = isAnswerSet(q) && oi === Number(q.answer);
      return `
        <div class="preview-opt ${isAns ? 'is-answer' : ''}">
          <strong>${LABELS[oi]}.</strong>
          <span>${opt ? escapeHtml(opt).replace(/\n/g, '<br>') : '<em class="muted">Trống</em>'}</span>
        </div>`;
    })
    .join('');

  previewEl.innerHTML = `
    <div class="preview-header">
      <strong>Câu ${idx + 1}</strong>
      ${q.tag ? `<span class="badge">${escapeHtml(q.tag)}</span>` : ''}
    </div>
    <div class="preview-question">${q.question ? escapeHtml(q.question).replace(/\n/g, '<br>') : '<em class="muted">Nhập nội dung câu hỏi để xem trước công thức...</em>'}</div>
    <div class="preview-options">${optsHtml}</div>
    ${q.explanation ? `<div class="preview-exp"><strong>Giải thích:</strong> ${escapeHtml(q.explanation).replace(/\n/g, '<br>')}</div>` : ''}
  `;

  renderMath(previewEl);
}

function renderQuestionsList() {
  qCountBadge.textContent = `${state.questions.length} câu`;

  if (!state.questions.length) {
    questionsListEl.innerHTML = `
      <div class="muted" style="text-align:center; padding: 24px 12px; border: 1px dashed var(--border-strong); border-radius: 12px;">
        Chưa có câu hỏi nào. Hãy dán đề ở trên hoặc bấm <strong>+ Thêm câu hỏi</strong> để bắt đầu.
      </div>`;
    saveDraft();
    return;
  }

  questionsListEl.innerHTML = state.questions
    .map((q, idx) => {
      const optionsInputs = q.options
        .map(
          (opt, oi) => `
          <div class="editor-opt-row">
            <label class="editor-ans-radio" title="Đánh dấu đáp án đúng">
              <input type="radio" name="ans_${idx}" value="${oi}" ${isAnswerSet(q) && Number(q.answer) === oi ? 'checked' : ''} />
              <span>${LABELS[oi]}</span>
            </label>
            <input type="text" class="opt-input" data-oi="${oi}" value="${escapeHtml(opt)}" placeholder="Nội dung đáp án ${LABELS[oi]} (hỗ trợ $LaTeX$)" />
          </div>`
        )
        .join('');

      return `
        <div class="editor-q-card" data-qidx="${idx}">
          <div class="editor-q-toolbar">
            <div class="row">
              <strong>Câu ${idx + 1}</strong>
              <input type="text" class="tag-input" value="${escapeHtml(q.tag)}" placeholder="Chuyên đề (vd: Đạo hàm, Ester...)" style="width: 220px; padding: 6px 10px; font-size: 13px;" />
              ${isAnswerSet(q) ? '' : '<span class="badge warn-badge">Chưa chọn đáp án đúng</span>'}
            </div>
            <div class="row">
              <button type="button" class="secondary btn-sm move-up-btn" ${idx === 0 ? 'disabled' : ''} title="Đưa lên">↑</button>
              <button type="button" class="secondary btn-sm move-down-btn" ${idx === state.questions.length - 1 ? 'disabled' : ''} title="Đưa xuống">↓</button>
              <button type="button" class="danger btn-sm del-q-btn">Xóa</button>
            </div>
          </div>

          <div class="editor-split">
            <div class="editor-form-col">
              <label>Nội dung câu hỏi (gõ công thức 1 dấu <code>\</code>, vd <code>$\frac{1}{2}$</code>)</label>
              <textarea class="q-text-input" rows="3" placeholder="Nhập đề bài câu ${idx + 1}...">${escapeHtml(q.question)}</textarea>

              <label style="margin-top: 10px;">Các đáp án (chọn nút tròn trước đáp án đúng)</label>
              <div class="editor-opts-wrap">${optionsInputs}</div>

              <label style="margin-top: 10px;">Giải thích (hiển thị sau khi học sinh nộp bài)</label>
              <textarea class="exp-input" rows="2" placeholder="Nhập lời giải ngắn gọn...">${escapeHtml(q.explanation)}</textarea>
            </div>

            <div class="editor-preview-col">
              <div class="preview-label">Xem trước (KaTeX)</div>
              <div class="q-live-preview"></div>
            </div>
          </div>
        </div>`;
    })
    .join('');

  questionsListEl.querySelectorAll('.editor-q-card').forEach((cardEl) => {
    const idx = Number(cardEl.dataset.qidx);
    const q = state.questions[idx];

    updateQuestionPreview(cardEl, q, idx);

    cardEl.querySelector('.tag-input').addEventListener('input', (e) => {
      q.tag = e.target.value;
      updateQuestionPreview(cardEl, q, idx);
      saveDraft();
    });

    cardEl.querySelector('.q-text-input').addEventListener('input', (e) => {
      q.question = e.target.value;
      updateQuestionPreview(cardEl, q, idx);
      saveDraft();
    });

    cardEl.querySelector('.exp-input').addEventListener('input', (e) => {
      q.explanation = e.target.value;
      updateQuestionPreview(cardEl, q, idx);
      saveDraft();
    });

    cardEl.querySelectorAll('.opt-input').forEach((inp) => {
      inp.addEventListener('input', (e) => {
        q.options[Number(inp.dataset.oi)] = e.target.value;
        updateQuestionPreview(cardEl, q, idx);
        saveDraft();
      });
    });

    cardEl.querySelectorAll(`input[name="ans_${idx}"]`).forEach((rad) => {
      rad.addEventListener('change', (e) => {
        q.answer = Number(e.target.value);
        q.answerSet = true;
        const warn = cardEl.querySelector('.warn-badge');
        if (warn) warn.remove();
        updateQuestionPreview(cardEl, q, idx);
        saveDraft();
      });
    });

    cardEl.querySelector('.del-q-btn').addEventListener('click', () => {
      if (!confirm(`Xóa Câu ${idx + 1}?`)) return;
      state.questions.splice(idx, 1);
      renderQuestionsList();
    });

    cardEl.querySelector('.move-up-btn').addEventListener('click', () => {
      if (idx <= 0) return;
      [state.questions[idx - 1], state.questions[idx]] = [state.questions[idx], state.questions[idx - 1]];
      renderQuestionsList();
    });

    cardEl.querySelector('.move-down-btn').addEventListener('click', () => {
      if (idx >= state.questions.length - 1) return;
      [state.questions[idx + 1], state.questions[idx]] = [state.questions[idx], state.questions[idx + 1]];
      renderQuestionsList();
    });
  });

  saveDraft();
}

function buildCurrentTestObject() {
  return {
    testId: (state.testId || `DE-${Date.now()}`).trim(),
    grade: String(state.grade || '12'),
    subject: state.subject || 'Toán',
    chapter: (state.chapter || 'Chương 1').trim(),
    title: (state.title || 'Đề kiểm tra mới').trim(),
    date: state.date || new Date().toISOString().slice(0, 10),
    timeLimitMinutes: Math.max(1, Number(state.timeLimitMinutes) || 15),
    questions: state.questions.map((q, idx) => ({
      id: `q${idx + 1}`,
      type: 'mcq',
      tag: (q.tag || '').trim(),
      question: (q.question || '').trim(),
      options: q.options.map((o) => o.trim()),
      answer: Number(q.answer) || 0,
      explanation: (q.explanation || '').trim()
    }))
  };
}

function validateBeforeSave() {
  if (!state.chapter.trim() || !state.title.trim()) {
    alert('Vui lòng nhập đầy đủ Chương / Chủ đề và Tên buổi học.');
    return false;
  }
  if (!state.questions.length) {
    alert('Đề thi chưa có câu hỏi nào.');
    return false;
  }
  const emptyQ = state.questions.findIndex((q) => !q.question.trim());
  if (emptyQ >= 0) {
    alert(`Câu ${emptyQ + 1} đang bị trống nội dung câu hỏi.`);
    focusQuestionCard(emptyQ);
    return false;
  }

  for (let i = 0; i < state.questions.length; i += 1) {
    const q = state.questions[i];
    const filled = q.options.filter((o) => o.trim()).length;
    if (filled < 2) {
      alert(`Câu ${i + 1} cần ít nhất 2 đáp án có nội dung.`);
      focusQuestionCard(i);
      return false;
    }
    if (!isAnswerSet(q)) {
      alert(`Câu ${i + 1} chưa chọn đáp án đúng. Hãy bấm nút tròn trước đáp án đúng (hoặc thêm dấu * trước đáp án khi dán đề).`);
      focusQuestionCard(i);
      return false;
    }
    if (!String(q.options[Number(q.answer)] || '').trim()) {
      alert(`Câu ${i + 1}: đáp án đúng đang trỏ vào một ô trống. Kiểm tra lại nội dung các đáp án.`);
      focusQuestionCard(i);
      return false;
    }
  }
  return true;
}

function focusQuestionCard(idx) {
  const card = questionsListEl.querySelector(`.editor-q-card[data-qidx="${idx}"]`);
  if (card) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

// ===== BẢNG LINK GỬI HỌC SINH =====
const linkPanel = document.getElementById('link-panel');
const linkPanelTitle = document.getElementById('link-panel-title');
const linkPanelSize = document.getElementById('link-panel-size');
const linkPanelWarn = document.getElementById('link-panel-warn');
const linkPanelText = document.getElementById('link-panel-text');
const linkPanelStatus = document.getElementById('link-panel-status');
const classUrlBox = document.getElementById('class-url-box');
const classUrlInput = document.getElementById('class-url-input');
const classUrlSave = document.getElementById('class-url-save');
const classUrlStatus = document.getElementById('class-url-status');

const SAFE_LINK_LENGTH = 1800;

function setLinkStatus(msg) {
  linkPanelStatus.textContent = msg;
  linkPanelStatus.classList.toggle('hidden', !msg);
}

async function openLinkPanel(test) {
  setLinkStatus('');
  const { link, reliable } = await buildTestLink(test);
  const message = buildTestMessage(test, link);
  linkPanelTitle.textContent = `Link gửi học sinh: ${test.title}`;
  linkPanelText.value = message;

  const len = message.length;
  linkPanelSize.textContent = `${len.toLocaleString('vi-VN')} ký tự`;
  const warns = [];
  if (!reliable) {
    warns.push('Bạn đang mở web trên máy cá nhân nên học sinh sẽ KHÔNG mở được link này. Hãy cài "Địa chỉ web lớp học" ở dưới (bắt buộc) rồi bấm Gửi link lại.');
    classUrlBox.open = true;
  }
  if (len > SAFE_LINK_LENGTH) {
    warns.push(`Link khá dài (${len.toLocaleString('vi-VN')} ký tự). Messenger gửi được, nhưng một số app (như Zalo) có thể giới hạn độ dài tin nhắn. Hãy gửi thử cho chính bạn trước. Nếu lỗi: chia đề thành 2 buổi ngắn hơn, hoặc dùng nút "Tải file".`);
  }
  linkPanelWarn.innerHTML = warns.map((w) => `<div>${escapeHtml(w)}</div>`).join('');
  linkPanelWarn.classList.toggle('hidden', !warns.length);

  linkPanel.classList.remove('hidden');
  linkPanel.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

document.getElementById('link-share-btn').addEventListener('click', async () => {
  const res = await shareText(linkPanelText.value, 'Bài kiểm tra');
  if (res.ok) {
    setLinkStatus(res.method === 'copy'
      ? 'Đã sao chép tin nhắn. Mở Zalo/Messenger, dán vào nhóm lớp rồi bấm gửi.'
      : 'Đã mở khung chia sẻ. Chọn nhóm lớp rồi bấm gửi.');
  } else if (res.reason !== 'cancelled') {
    setLinkStatus('Chưa chia sẻ được. Hãy bấm "Sao chép tin nhắn" rồi dán vào Zalo/Messenger.');
  }
});

document.getElementById('link-copy-btn').addEventListener('click', async () => {
  const ok = await copyText(linkPanelText.value);
  setLinkStatus(ok ? 'Đã sao chép. Mở Zalo/Messenger và dán vào nhóm lớp.' : 'Không sao chép được. Hãy bôi đen ô tin nhắn rồi sao chép thủ công.');
});

document.getElementById('link-close-btn').addEventListener('click', () => linkPanel.classList.add('hidden'));

function refreshClassUrlUI() {
  const saved = getSavedPublicUrl();
  classUrlInput.value = saved;
  const base = getPublicBaseUrl();
  if (saved) {
    classUrlStatus.textContent = `Đang dùng: ${saved}`;
  } else if (isLocalAddress()) {
    classUrlStatus.textContent = 'Chưa cài địa chỉ web. Bạn đang mở trên máy cá nhân nên link sẽ chưa dùng được cho học sinh.';
    classUrlBox.open = true;
  } else {
    classUrlStatus.textContent = `Đang tự dùng địa chỉ hiện tại: ${base.url}`;
  }
}

classUrlSave.addEventListener('click', () => {
  const norm = savePublicUrl(classUrlInput.value);
  refreshClassUrlUI();
  if (norm) classUrlStatus.textContent = `Đã lưu. Link gửi học sinh sẽ bắt đầu bằng: ${norm}`;
});

refreshClassUrlUI();

function saveCurrentTest(alsoShare = false) {
  if (!validateBeforeSave()) return;
  const candidate = buildCurrentTestObject();
  const targetId = candidate.testId;

  const builtinDup = builtinIndex.find((t) => t.testId === targetId);
  if (builtinDup) {
    const suggested = makeUniqueTestId(targetId, editingTestId);
    const ok = confirm(
      `Mã đề "${targetId}" đã trùng với đề có sẵn trong hệ thống ("${builtinDup.title}").\n\n` +
      `Để tránh ghi đè và trộn dữ liệu kết quả, bấm OK để tự động đổi mã thành "${suggested}" rồi lưu, hoặc bấm Hủy để bạn tự sửa mã đề.`
    );
    if (!ok) {
      metaTestId.focus();
      return;
    }
    state.testId = suggested;
    candidate.testId = suggested;
    metaTestId.value = suggested;
  } else if (editingTestId !== targetId) {
    const customDup = getCustomTests().find((t) => t.testId === targetId);
    if (customDup) {
      const ok = confirm(
        `Mã đề "${targetId}" đã tồn tại trong danh sách đề tự tạo ("${customDup.title}").\n\n` +
        `Bấm OK để ghi đè lên đề cũ, hoặc bấm Hủy để đổi sang mã đề khác.`
      );
      if (!ok) {
        metaTestId.focus();
        return;
      }
    }
  }

  const saved = upsertCustomTest(candidate);
  if (!saved) return;

  editingTestId = saved.testId;
  manualTestId = true;
  syncMetaInputsFromState();
  updateChapterSuggestions();
  renderSavedTestsList();
  saveDraft();

  if (alsoShare) {
    openLinkPanel(saved);
  } else {
    alert(`Đã lưu "${saved.title}" vào kho đề! Bấm "Gửi link" ở danh sách phía trên để gửi cho học sinh qua Zalo / Messenger.`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}

function loadTestIntoEditor(data, isExisting = false) {
  state = {
    grade: String(data.grade || '12'),
    subject: data.subject || 'Toán',
    date: data.date || new Date().toISOString().slice(0, 10),
    chapter: data.chapter || '',
    title: data.title || '',
    testId: data.testId || '',
    timeLimitMinutes: Number(data.timeLimitMinutes) || 15,
    questions: Array.isArray(data.questions)
      ? data.questions.map((q) => {
          const opts = Array.isArray(q.options) ? [...q.options] : [];
          while (opts.length < 4) opts.push('');
          return {
            type: q.type || 'mcq',
            tag: q.tag || '',
            question: q.question || '',
            options: opts,
            answer: Number(q.answer) || 0,
            answerSet: true,
            explanation: q.explanation || ''
          };
        })
      : [createEmptyQuestion()]
  };
  editingTestId = isExisting ? state.testId : null;
  manualTestId = Boolean(state.testId);
  if (!state.testId) autoSuggestTestId();
  syncMetaInputsFromState();
  updateChapterSuggestions();
  renderSavedTestsList();
  renderQuestionsList();
}

function resetToNewTest() {
  localStorage.removeItem(DRAFT_KEY);
  editingTestId = null;
  manualTestId = false;
  state = {
    grade: '12',
    subject: 'Toán',
    date: new Date().toISOString().slice(0, 10),
    chapter: '',
    title: '',
    testId: '',
    timeLimitMinutes: 15,
    questions: [createEmptyQuestion()]
  };
  quickPasteInput.value = '';
  autoSuggestTestId();
  syncMetaInputsFromState();
  updateChapterSuggestions();
  renderSavedTestsList();
  renderQuestionsList();
}

// ===== EVENT LISTENERS =====
[metaGrade, metaSubject, metaDate, metaChapter, metaTitle, metaTime].forEach((el) => {
  el.addEventListener('input', () => {
    state.grade = metaGrade.value;
    state.subject = metaSubject.value;
    state.date = metaDate.value;
    state.chapter = metaChapter.value;
    state.title = metaTitle.value;
    state.timeLimitMinutes = Number(metaTime.value) || 15;
    autoSuggestTestId();
    updateChapterSuggestions();
    saveDraft();
  });
});

metaTestId.addEventListener('input', () => {
  manualTestId = Boolean(metaTestId.value.trim());
  state.testId = metaTestId.value.trim();
  saveDraft();
});

newTestBtn.addEventListener('click', () => {
  if (state.questions.some((q) => q.question.trim()) && !confirm('Bắt đầu soạn đề trắng mới?')) return;
  resetToNewTest();
  editorFormCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
});

shareAllBtn.addEventListener('click', () => shareAllCustomTests());

importBankBtn.addEventListener('click', () => importBankFile.click());
importBankFile.addEventListener('change', async (e) => {
  const files = Array.from(e.target.files || []);
  if (!files.length) return;

  let totalAdded = 0;
  let totalUpdated = 0;
  for (const file of files) {
    try {
      const parsed = JSON.parse(await file.text());
      const { added, updated } = importCustomTestsFromJson(parsed);
      totalAdded += added;
      totalUpdated += updated;
    } catch {
      alert(`File "${file.name}" không đúng định dạng đề thi.`);
    }
  }
  importBankFile.value = '';
  renderSavedTestsList();
  updateChapterSuggestions();
  if (totalAdded + totalUpdated > 0) {
    alert(`Đã nhập vào kho đề: ${totalAdded} đề mới, ${totalUpdated} đề cập nhật.`);
  } else {
    alert('Không tìm thấy đề thi hợp lệ trong file vừa chọn.');
  }
});

fillSampleBtn.addEventListener('click', () => {
  quickPasteInput.value = [
    'Câu 1 [GTLN - GTNN]: Giá trị lớn nhất của hàm số $y = x^3 - 3x$ trên đoạn $[-2; 2]$ là:',
    '*A. $2$',
    'B. $0$',
    'C. $-2$',
    'D. $4$',
    'Giải thích: Ta có $y\' = 3x^2 - 3 = 0 \\Leftrightarrow x = \\pm 1$. So sánh các giá trị suy ra $\\max = 2$.',
    '',
    'Câu 2 [Tiệm cận]: Đồ thị hàm số $y = \\frac{2x - 1}{x + 1}$ có đường tiệm cận ngang là:',
    'A. $y = 1$',
    'B. $y = 2$',
    'C. $x = -1$',
    'D. $y = -1$',
    'Đáp án: B',
    'Giải thích: $\\lim_{x \\to \\pm\\infty} \\frac{2x - 1}{x + 1} = 2$ nên tiệm cận ngang là $y = 2$.'
  ].join('\n');
  parseStatus.textContent = 'Đã điền mẫu thử — bấm "Tách thành câu hỏi" để xem kết quả.';
});

function handleParse(mode) {
  const raw = quickPasteInput.value.trim();
  if (!raw) {
    alert('Hãy dán nội dung đề vào ô trước nhé.');
    return;
  }
  const parsed = parseQuickPaste(raw);
  if (!parsed.length) {
    alert('Không nhận diện được câu hỏi nào. Kiểm tra lại định dạng "Câu 1: ... A. ... B. ...".');
    return;
  }
  state.questions = mode === 'replace' ? parsed : [...state.questions, ...parsed];
  parseStatus.textContent = `Đã tách thành công ${parsed.length} câu hỏi (tổng hiện có ${state.questions.length} câu).`;
  renderQuestionsList();
  questionsListEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

parseReplaceBtn.addEventListener('click', () => handleParse('replace'));
parseAppendBtn.addEventListener('click', () => handleParse('append'));

function addNewQuestion() {
  state.questions.push(createEmptyQuestion());
  renderQuestionsList();
  const lastCard = questionsListEl.lastElementChild;
  if (lastCard) lastCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
}
addQuestionBtn.addEventListener('click', addNewQuestion);
addQuestionBottomBtn.addEventListener('click', addNewQuestion);

saveTestBtn.addEventListener('click', () => saveCurrentTest(false));
saveTestTopBtn.addEventListener('click', () => saveCurrentTest(false));
saveShareBtn.addEventListener('click', () => saveCurrentTest(true));
saveShareTopBtn.addEventListener('click', () => saveCurrentTest(true));

if (switchToTeacherBtn) {
  switchToTeacherBtn.addEventListener('click', () => setUserRole('teacher'));
}

async function init() {
  try {
    const res = await fetch(`./tests/index.json?t=${Date.now()}`, { cache: 'no-store' });
    if (res.ok) {
      const raw = await res.json();
      if (Array.isArray(raw)) builtinIndex = raw;
    }
  } catch {
    builtinIndex = [];
  }

  const restored = loadDraft();
  if (!restored) {
    state.questions = [createEmptyQuestion()];
    autoSuggestTestId();
  }
  syncMetaInputsFromState();
  updateChapterSuggestions();
  renderSavedTestsList();
  renderQuestionsList();

  window.addEventListener('load', () => {
    questionsListEl.querySelectorAll('.editor-q-card').forEach((cardEl) => {
      const idx = Number(cardEl.dataset.qidx);
      if (state.questions[idx]) updateQuestionPreview(cardEl, state.questions[idx], idx);
    });
  });
}


// ===== BÀN PHÍM CÔNG THỨC (CHO NGƯỜI KHÔNG BIẾT LATEX) =====
const toggleKeypadBtn = document.getElementById('toggle-keypad-btn');
const keypadDock = document.getElementById('math-keypad-dock');
const keypadTabsEl = document.getElementById('math-keypad-tabs');
const keypadGridEl = document.getElementById('math-keypad-grid');
const keypadCloseBtn = document.getElementById('mk-close-btn');
const keypadHintEl = document.getElementById('mk-target-hint');

let activeMathTab = '123';
let activeMathField = null;

// Mỗi phím: label (hiển thị đẹp), tpl (LaTeX có ký tự | đánh dấu vị trí con trỏ), action (nếu là phím điều khiển)
const KEYPAD_LAYOUTS = {
  '123': {
    left: [
      { label: '<i>x</i>', tpl: 'x' },
      { label: '<i>y</i>', tpl: 'y' },
      { label: '<i>z</i>', tpl: 'z' },
      { label: 'π', tpl: '\\pi ' },

      { label: '□<sup>2</sup>', tpl: '^{2}|' },
      { label: '□<sup>□</sup>', tpl: '^{|}' },
      { label: '√□', tpl: '\\sqrt{|}' },
      { label: '<i>e</i>', tpl: 'e' },

      { label: '&lt;', tpl: '<' },
      { label: '&gt;', tpl: '>' },
      { label: '<span class="mk-frac"><span>□</span><span>□</span></span>', tpl: '\\frac{|}{}' },
      { label: '|□|', tpl: '| |' },

      { label: '(', tpl: '(' },
      { label: ')', tpl: ')' },
      { label: '□<sub>□</sub>', tpl: '_{|}' },
      { label: ',', tpl: ',' }
    ],
    right: [
      { label: '7', tpl: '7', raw: true },
      { label: '8', tpl: '8', raw: true },
      { label: '9', tpl: '9', raw: true },
      { label: '×', tpl: '\\cdot ' },
      { label: '÷', tpl: '\\div ' },

      { label: '4', tpl: '4', raw: true },
      { label: '5', tpl: '5', raw: true },
      { label: '6', tpl: '6', raw: true },
      { label: '+', tpl: '+' },
      { label: '−', tpl: '-' },

      { label: '1', tpl: '1', raw: true },
      { label: '2', tpl: '2', raw: true },
      { label: '3', tpl: '3', raw: true },
      { label: '=', tpl: '=' },
      { label: '⌫', action: 'backspace', cls: 'mk-ctrl' },

      { label: '0', tpl: '0', raw: true },
      { label: '.', tpl: '.', raw: true },
      { label: '‹', action: 'left', cls: 'mk-ctrl' },
      { label: '›', action: 'right', cls: 'mk-ctrl' },
      { label: '↵', action: 'enter', cls: 'mk-ctrl' }
    ]
  },
  'fx': {
    left: [
      { label: 'sin', tpl: '\\sin(|)' },
      { label: 'cos', tpl: '\\cos(|)' },
      { label: 'tan', tpl: '\\tan(|)' },

      { label: 'sin<sup>-1</sup>', tpl: '\\arcsin(|)' },
      { label: 'cos<sup>-1</sup>', tpl: '\\arccos(|)' },
      { label: 'tan<sup>-1</sup>', tpl: '\\arctan(|)' },

      { label: 'ln', tpl: '\\ln(|)' },
      { label: 'log<sub>10</sub>', tpl: '\\log_{10}(|)' },
      { label: 'log<sub>□</sub>', tpl: '\\log_{|}' },

      { label: '<i>e</i><sup>□</sup>', tpl: 'e^{|}' },
      { label: '10<sup>□</sup>', tpl: '10^{|}' },
      { label: '<sup>□</sup>√□', tpl: '\\sqrt[|]{}' }
    ],
    right: [
      { label: '%', tpl: '\\%' },
      { label: '!', tpl: '!' },
      { label: '$…$', action: 'wrapMath', cls: 'mk-accent' },
      { label: '°', tpl: '^\\circ ' },

      { label: '{', tpl: '\\{' },
      { label: '}', tpl: '\\}' },
      { label: '≤', tpl: '\\le ' },
      { label: '≥', tpl: '\\ge ' },

      { label: '<span class="mk-frac"><span>d</span><span>dx</span></span>', tpl: '\\frac{d}{dx}(|)' },
      { label: '∫', tpl: '\\int_{|}^{} ' },
      { label: 'lim', tpl: '\\lim_{x \\to |} ' },
      { label: '⌫', action: 'backspace', cls: 'mk-ctrl' },

      { label: '<i>i</i>', tpl: 'i' },
      { label: '‹', action: 'left', cls: 'mk-ctrl' },
      { label: '›', action: 'right', cls: 'mk-ctrl' },
      { label: '↵', action: 'enter', cls: 'mk-ctrl' }
    ]
  },
  'sym': {
    left: [
      { label: '∞', tpl: '\\infty ' },
      { label: '±', tpl: '\\pm ' },
      { label: '≠', tpl: '\\ne ' },
      { label: '≈', tpl: '\\approx ' },

      { label: '⇒', tpl: '\\Rightarrow ' },
      { label: '⇔', tpl: '\\Leftrightarrow ' },
      { label: '→', tpl: '\\rightarrow ' },
      { label: '⇌', tpl: '\\rightleftharpoons ' },

      { label: 't°→', tpl: '\\xrightarrow{t^\\circ} ' },
      { label: '↓', tpl: '\\downarrow ' },
      { label: '↑', tpl: '\\uparrow ' },
      { label: 'Δ', tpl: '\\Delta ' },

      { label: '∈', tpl: '\\in ' },
      { label: '∉', tpl: '\\notin ' },
      { label: 'α', tpl: '\\alpha ' },
      { label: 'β', tpl: '\\beta ' }
    ],
    right: [
      { label: 'H₂O', tpl: '\\text{H}_2\\text{O}' },
      { label: 'CO₂', tpl: '\\text{CO}_2' },
      { label: 'H⁺', tpl: '\\text{H}^+' },
      { label: 'OH⁻', tpl: '\\text{OH}^-' },

      { label: 'Chữ Hóa', tpl: '\\text{|}' },
      { label: '5\'→3\'', tpl: "5' \\rightarrow 3'" },
      { label: '°C', tpl: '^\\circ\\text{C}' },
      { label: '∀', tpl: '\\forall ' },

      { label: '∃', tpl: '\\exists ' },
      { label: '⊂', tpl: '\\subset ' },
      { label: '∪', tpl: '\\cup ' },
      { label: '⌫', action: 'backspace', cls: 'mk-ctrl' },

      { label: '∩', tpl: '\\cap ' },
      { label: '‹', action: 'left', cls: 'mk-ctrl' },
      { label: '›', action: 'right', cls: 'mk-ctrl' },
      { label: '↵', action: 'enter', cls: 'mk-ctrl' }
    ]
  }
};

function isInsideMath(text, pos) {
  let count = 0;
  for (let i = 0; i < pos; i++) {
    if (text[i] === '$' && text[i - 1] !== '\\') count++;
  }
  return count % 2 === 1;
}

function insertIntoActiveField(keyDef) {
  if (!activeMathField || !document.body.contains(activeMathField)) {
    const firstInput = questionsListEl.querySelector('.q-text-input');
    if (firstInput) {
      activeMathField = firstInput;
      activeMathField.focus();
    } else {
      return;
    }
  }

  const el = activeMathField;
  el.focus();
  const start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd ?? el.value.length;
  const val = el.value;

  if (keyDef.action === 'backspace') {
    if (start !== end) {
      el.value = val.slice(0, start) + val.slice(end);
      el.setSelectionRange(start, start);
    } else if (start > 0) {
      el.value = val.slice(0, start - 1) + val.slice(start);
      el.setSelectionRange(start - 1, start - 1);
    }
    el.dispatchEvent(new Event('input', { bubbles: true }));
    return;
  }

  if (keyDef.action === 'left') {
    const p = Math.max(0, start - 1);
    el.setSelectionRange(p, p);
    return;
  }

  if (keyDef.action === 'right') {
    const p = Math.min(val.length, end + 1);
    el.setSelectionRange(p, p);
    return;
  }

  if (keyDef.action === 'enter') {
    if (el.tagName === 'TEXTAREA') {
      el.value = val.slice(0, start) + '\n' + val.slice(end);
      el.setSelectionRange(start + 1, start + 1);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
    return;
  }

  if (keyDef.action === 'wrapMath') {
    const selected = val.slice(start, end);
    const wrapped = selected ? `$${selected}$` : '$$';
    el.value = val.slice(0, start) + wrapped + val.slice(end);
    const cursor = selected ? start + wrapped.length : start + 1;
    el.setSelectionRange(cursor, cursor);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    return;
  }

  let tpl = keyDef.tpl || '';
  const inMath = isInsideMath(val, start);
  const selected = val.slice(start, end);

  // Tự động bọc $...$ nếu đang gõ ngoài vùng công thức (trừ số thuần)
  const shouldWrap = !inMath && !keyDef.raw;
  if (tpl.includes('|')) {
    const parts = tpl.split('|');
    const inner = parts[0] + selected + parts[1];
    const finalStr = shouldWrap ? `$${inner}$` : inner;
    const cursorOffset = (shouldWrap ? 1 : 0) + parts[0].length + selected.length;
    el.value = val.slice(0, start) + finalStr + val.slice(end);
    el.setSelectionRange(start + cursorOffset, start + cursorOffset);
  } else {
    const finalStr = shouldWrap ? `$${tpl}$` : tpl;
    const cursorOffset = shouldWrap ? finalStr.length - 1 : finalStr.length;
    el.value = val.slice(0, start) + finalStr + val.slice(end);
    el.setSelectionRange(start + cursorOffset, start + cursorOffset);
  }

  el.dispatchEvent(new Event('input', { bubbles: true }));
}

function renderMathKeypad() {
  const layout = KEYPAD_LAYOUTS[activeMathTab];
  if (!layout) return;

  const leftCols = activeMathTab === 'fx' ? 3 : 4;
  const rightCols = activeMathTab === '123' ? 5 : 4;

  const renderGroup = (keys, cols, groupName) =>
    `<div class="mk-group" style="grid-template-columns: repeat(${cols}, minmax(0, 1fr));">
      ${keys
        .map(
          (k, i) =>
            `<button type="button" class="mk-key ${k.cls || ''}" data-group="${groupName}" data-idx="${i}">${k.label}</button>`
        )
        .join('')}
    </div>`;

  keypadGridEl.innerHTML =
    renderGroup(layout.left, leftCols, 'left') + renderGroup(layout.right, rightCols, 'right');

  keypadGridEl.querySelectorAll('.mk-key').forEach((btn) => {
    // Ngăn không cho nút cướp focus khỏi ô nhập câu hỏi/đáp án
    btn.addEventListener('mousedown', (e) => e.preventDefault());
    btn.addEventListener('click', () => {
      const grp = btn.dataset.group;
      const idx = Number(btn.dataset.idx);
      const keyDef = layout[grp][idx];
      if (keyDef) insertIntoActiveField(keyDef);
    });
  });
}

function setKeypadVisible(show) {
  if (!keypadDock) return;
  keypadDock.classList.toggle('hidden', !show);
  document.body.classList.toggle('keypad-open', show);
  if (toggleKeypadBtn) {
    toggleKeypadBtn.classList.toggle('active-toggle', show);
  }
  if (show) renderMathKeypad();
}

// Theo dõi ô đang được trỏ chuột trong danh sách câu hỏi
questionsListEl.addEventListener('focusin', (e) => {
  const target = e.target;
  if (target && (target.matches('.q-text-input') || target.matches('.opt-input') || target.matches('.exp-input'))) {
    activeMathField = target;
    if (keypadHintEl) {
      const card = target.closest('.editor-q-card');
      const qNum = card ? Number(card.dataset.qidx) + 1 : '';
      let fieldLabel = 'Nội dung câu hỏi';
      if (target.matches('.opt-input')) fieldLabel = `Đáp án ${LABELS[Number(target.dataset.oi)]}`;
      if (target.matches('.exp-input')) fieldLabel = 'Giải thích';
      keypadHintEl.textContent = `Đang chèn vào: Câu ${qNum} — ${fieldLabel}`;
    }
  }
});

if (toggleKeypadBtn) {
  toggleKeypadBtn.addEventListener('click', () => {
    setKeypadVisible(keypadDock.classList.contains('hidden'));
  });
}

if (keypadCloseBtn) {
  keypadCloseBtn.addEventListener('click', () => setKeypadVisible(false));
}

if (keypadTabsEl) {
  keypadTabsEl.querySelectorAll('.mk-tab').forEach((tabBtn) => {
    tabBtn.addEventListener('mousedown', (e) => e.preventDefault());
    tabBtn.addEventListener('click', () => {
      activeMathTab = tabBtn.dataset.mktab;
      keypadTabsEl.querySelectorAll('.mk-tab').forEach((b) => b.classList.toggle('active', b === tabBtn));
      renderMathKeypad();
    });
  });
}

init();
