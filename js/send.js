// Gửi kết quả cho giáo viên bằng tin nhắn văn bản (Zalo / Messenger...), thay cho gửi file
import { getPendingRows, getLocalResults, markRowsSent } from './api.js';
import { buildResultMessage, shareText, copyText } from './share.js';
import { normalizeStudentId } from './util.js';

export const MAX_PER_MESSAGE = 5;

// Chọn các bài sẽ gửi: ưu tiên bài chưa gửi; nếu không còn bài nào chưa gửi và cho phép gửi lại thì lấy vài bài gần nhất
export function selectRowsToSend(studentId, { resendIfNone = false } = {}) {
  const sid = normalizeStudentId(studentId);
  const pending = getPendingRows(sid);
  if (pending.length) {
    return { rows: pending.slice(0, MAX_PER_MESSAGE), remaining: Math.max(0, pending.length - MAX_PER_MESSAGE), resend: false };
  }
  if (!resendIfNone) return { rows: [], remaining: 0, resend: false };
  const latest = getLocalResults()
    .filter((r) => r.studentId === sid)
    .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
    .slice(0, MAX_PER_MESSAGE)
    .reverse();
  return { rows: latest, remaining: 0, resend: true };
}

// mode: 'share' (mở khung chia sẻ của điện thoại) | 'copy' (chỉ sao chép)
export async function sendResultsText(rows, mode = 'share') {
  if (!rows.length) return { ok: false, reason: 'empty' };
  const text = await buildResultMessage(rows);
  let res;
  if (mode === 'copy') {
    res = (await copyText(text)) ? { ok: true, method: 'copy' } : { ok: false, reason: 'failed' };
  } else {
    res = await shareText(text, 'Kết quả SAMEE Quiz');
  }
  if (res.ok) markRowsSent(rows);
  return { ...res, text, count: rows.length };
}

export function describeSendResult(res, remaining = 0) {
  if (!res.ok) {
    if (res.reason === 'cancelled') return 'Bạn đã hủy gửi. Bài vẫn được lưu, bấm gửi lại bất cứ lúc nào.';
    if (res.reason === 'empty') return 'Bạn đã gửi hết các bài rồi.';
    return 'Chưa gửi được. Hãy thử nút "Sao chép tin nhắn" rồi dán vào Zalo/Messenger.';
  }
  const base =
    res.method === 'copy'
      ? `Đã sao chép tin nhắn (${res.count} bài). Hãy mở Zalo/Messenger, dán vào cuộc trò chuyện với giáo viên rồi bấm gửi.`
      : `Đã mở khung chia sẻ (${res.count} bài). Chọn cuộc trò chuyện với giáo viên rồi bấm gửi.`;
  return remaining > 0 ? `${base} Còn ${remaining} bài chưa gửi, bấm gửi tiếp sau khi xong.` : base;
}
