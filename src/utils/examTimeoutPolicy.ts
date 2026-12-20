export type ExamTimeoutStage =
  | 'normal'
  | 'warning_2m'
  | 'critical_1m'
  | 'expired_submitting'
  | 'expired_offline'
  | 'expired_locked';

export interface ExamTimeoutInput {
  limitSec: number;
  elapsedSec: number;
  submitting: boolean;
  offlineQueued: boolean;
}

export interface ExamTimeoutState {
  stage: ExamTimeoutStage;
  remainingSec: number;
  isLocked: boolean;
}

export function resolveExamTimeoutStage({
  limitSec,
  elapsedSec,
  submitting,
  offlineQueued,
}: ExamTimeoutInput): ExamTimeoutState {
  const safeLimit = Math.max(0, Number.isFinite(limitSec) ? limitSec : 0);
  const safeElapsed = Math.max(0, Number.isFinite(elapsedSec) ? elapsedSec : 0);

  if (safeLimit <= 0) {
    return {
      stage: 'normal',
      remainingSec: 0,
      isLocked: false,
    };
  }

  const remainingSec = Math.max(0, safeLimit - safeElapsed);

  if (safeElapsed >= safeLimit) {
    if (offlineQueued) {
      return { stage: 'expired_offline', remainingSec: 0, isLocked: true };
    }
    if (submitting) {
      return { stage: 'expired_submitting', remainingSec: 0, isLocked: true };
    }
    return { stage: 'expired_locked', remainingSec: 0, isLocked: true };
  }

  if (remainingSec <= 60) {
    return { stage: 'critical_1m', remainingSec, isLocked: false };
  }

  if (remainingSec <= 120) {
    return { stage: 'warning_2m', remainingSec, isLocked: false };
  }

  return { stage: 'normal', remainingSec, isLocked: false };
}

export interface ExamTimeoutBannerCopy {
  tone: 'caution' | 'danger';
  title: string;
  detail: string;
}

export function getExamTimeoutBannerCopy(
  stage: ExamTimeoutStage
): ExamTimeoutBannerCopy | null {
  switch (stage) {
    case 'critical_1m':
      return {
        tone: 'caution',
        title: 'Còn dưới 1 phút làm bài',
        detail: 'Hệ thống sẽ tự khóa đáp án và nộp bài đã lưu khi đồng hồ về 00:00.',
      };
    case 'expired_submitting':
      return {
        tone: 'danger',
        title: 'Đã hết giờ · Đang tự động nộp bài',
        detail: 'Đáp án đã được khóa an toàn. Vui lòng giữ trang mở cho tới khi có xác nhận.',
      };
    case 'expired_offline':
      return {
        tone: 'danger',
        title: 'Đã hết giờ · Bài đã khóa và chờ gửi lại khi có mạng',
        detail: 'Toàn bộ lựa chọn đã lưu trên máy. Hệ thống sẽ tự gửi ngay khi kết nối khôi phục.',
      };
    case 'expired_locked':
      return {
        tone: 'danger',
        title: 'Đã hết giờ làm bài · Đáp án đã được khóa',
        detail: 'Các câu đã chọn vẫn được bảo toàn. Bấm “Nộp bài” nếu kết quả chưa gửi thành công.',
      };
    default:
      return null;
  }
}
