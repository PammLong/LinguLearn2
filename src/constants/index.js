import { colors } from "../theme/tokens";

export const CEFR_LEVELS = [
  { id: 'A1', label: 'Cơ bản (A1)', description: 'Mới bắt đầu làm quen' },
  { id: 'A2', label: 'Sơ cấp (A2)', description: 'Giao tiếp tình huống đơn giản' },
  { id: 'B1', label: 'Trung cấp (B1)', description: 'Diễn đạt ý kiến và trải nghiệm' },
  { id: 'B2', label: 'Trung cao cấp (B2)', description: 'Thảo luận chủ đề phức tạp' },
  { id: 'C1', label: 'Cao cấp (C1)', description: 'Sử dụng ngôn ngữ lưu loát, tự nhiên' },
];

export const TOPICS = [
  { id: 'daily_routine', title: 'Đời sống thường nhật', icon: 'coffee' },
  { id: 'job_interview', title: 'Phỏng vấn xin việc', icon: 'briefcase' },
  { id: 'travel', title: 'Du lịch & Khám phá', icon: 'map' },
  { id: 'business', title: 'Tiếng Anh thương mại', icon: 'trending-up' },
  { id: 'technology', title: 'Công nghệ & Đổi mới', icon: 'cpu' },
];

export const THEME_COLORS = {
  primary: colors.primary,
  secondary: colors.accent,
  accent: colors.streak,
  danger: colors.danger,
  background: colors.background,
  card: colors.surface,
  text: colors.textPrimary,
  textMuted: colors.textMuted,
};

