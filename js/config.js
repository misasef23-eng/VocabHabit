export const CONFIG = {
  APP_NAME: 'SAMEE Quiz',
  VERSION: 'v4.10.0',
  STORAGE_MODE: 'local', // 'local' | 'sheets' (sau này đổi thành 'sheets' là chạy Google Sheets)
  API_URL: 'YOUR_GOOGLE_APPS_SCRIPT_WEB_APP_URL',
  PUBLIC_URL: '', // Địa chỉ web lớp học (vd: https://ten-ban.github.io/samee-quiz/). Có thể để trống và nhập trong trang Soạn đề.
  DEFAULT_GRADE: '12',
  DEFAULT_SUBJECT: 'Sinh',
  GRADES: [
    { id: '12', label: 'Lớp 12' },
    { id: '11', label: 'Lớp 11' }
  ],
  SUBJECTS: ['Toán', 'Hóa', 'Sinh'],
  CONTACT: {
    teacher: 'Giáo viên phụ trách SAMEE',
    email: 'contact@samee-quiz.local',
    channel: 'Zalo / Messenger lớp học',
    location: 'Hà Nội, Việt Nam'
  }
};
