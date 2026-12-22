// Tiện ích dùng chung: chống lỗi hiển thị HTML và chuẩn hóa mã học sinh

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// "hs 01 " -> "HS01": bỏ mọi khoảng trắng và đổi sang chữ hoa để không bị tách thành nhiều học sinh
export function normalizeStudentId(value) {
  return String(value ?? '')
    .replace(/\s+/g, '')
    .toUpperCase();
}
