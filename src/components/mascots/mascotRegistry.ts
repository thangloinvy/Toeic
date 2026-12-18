import art0 from '../student/student-welcome-mascots.webp';
import art1 from './mascot-empty-relaxed.webp';
import art2 from './firefly-not-found.webp';
import art3 from './mascot-loading-wait.webp';
import art4 from './mascot-sprout-study-progress.webp';
import art6 from './mascot-guide-tip.webp';
import art7 from './mascot-peek-top.webp';
import art8 from './mascot-focus-quiet.webp';
import art9 from './mascot-avatar-chat.webp';
import art10 from './mascot-success-cheer.webp';
import art11 from './mascot-sun-streak-greet.webp';
import art12 from './mascot-sun-encourage-retry.webp';
import art13 from './mascot-alert-notify.webp';
import art14 from './mascot-sprout-roadmap.webp';
import art15 from './mascot-hero-welcome.webp';

export interface MascotEntryMeta {
  readonly src: string;
  readonly fileName: string;
  readonly width: number;
  readonly height: number;
  readonly sizeClass: string;
  readonly alt: string;
  readonly backdropClass: string;
  readonly motionClass?: string;
  readonly eager?: boolean;
  readonly hideOnMobile?: boolean;
}

export const MASCOT_REGISTRY = {
  trio: {
    'hero-welcome': {
      fileName: 'mascot-trio-hero-welcome',
      src: art0,
      width: 864,
      height: 500,
      sizeClass: 'w-[280px] sm:w-[360px] lg:w-[440px]',
      alt: 'Bộ ba Tia nắng, Mầm non và Đom đóm chào đón bạn bắt đầu buổi học tiếng Anh',
      backdropClass: 'bg-amber-400/10 dark:bg-amber-300/10',
      motionClass: 'animate-mascot-trio-ambient',
      eager: true,
    },
  },
  sprout: {
    'avatar-hint': {
      fileName: 'mascot-firefly-avatar-hint',
      src: art9,
      width: 128,
      height: 128,
      sizeClass: 'w-9 sm:w-12',
      alt: 'Ảnh đại diện Mầm Non',
      backdropClass: 'bg-amber-400/15 dark:bg-amber-300/20',
      motionClass: 'animate-mascot-firefly-breathe',
    },
    'peek-top': {
      fileName: 'mascot-firefly-peek-top',
      src: art7,
      width: 320,
      height: 200,
      sizeClass: 'w-[120px] sm:w-[152px]',
      alt: 'Mầm Non lấp ló trên mép khung phản hồi',
      backdropClass: 'bg-transparent',
      motionClass: 'animate-mascot-firefly-glow',
    },
    'empty-relaxed': {
      fileName: 'mascot-sprout-empty-relaxed',
      src: art1,
      width: 480,
      height: 480,
      sizeClass: 'w-[180px] sm:w-[210px]',
      alt: 'Mầm non ngồi thư giãn bên chiếc hộp trống sau khi đã hoàn tất các mục cần ôn tập',
      backdropClass: 'bg-emerald-500/10 dark:bg-emerald-400/15',
      motionClass: 'animate-mascot-sprout-sway',
    },
    'loading-wait': {
      fileName: 'mascot-sprout-loading-wait',
      src: art3,
      width: 480,
      height: 480,
      sizeClass: 'w-[160px] sm:w-[190px]',
      alt: 'Mầm non kiên nhẫn chờ hệ thống tải dữ liệu bài học và âm thanh',
      backdropClass: 'bg-emerald-500/10 dark:bg-emerald-400/15',
      motionClass: 'animate-mascot-sprout-wait',
    },
    'study-progress': {
      fileName: 'mascot-sprout-study-progress',
      src: art4,
      width: 280,
      height: 280,
      sizeClass: 'w-[100px] sm:w-[130px]',
      alt: 'Mầm Non ôm bộ thẻ từ ở Kho từ vựng',
      backdropClass: 'bg-emerald-500/10 dark:bg-emerald-400/15',
      motionClass: 'animate-mascot-sprout-sway',
    },
    'roadmap': { fileName: 'mascot-sprout-roadmap', src: art14, width: 280, height: 280, sizeClass: 'w-[100px] sm:w-[130px]', alt: 'Mầm Non vươn tay bên thước cột mốc', backdropClass: 'bg-emerald-500/10' },
    'hero-welcome': { fileName: 'mascot-hero-welcome', src: art15, width: 600, height: 600, sizeClass: 'w-[180px] sm:w-[230px]', alt: 'Mầm Non chào bạn ở cổng đăng nhập', backdropClass: 'bg-emerald-500/10', eager: true },
    favicon: {
      fileName: 'mascot-sprout-favicon',
      src: "/icons/apple-touch-icon.png",
      width: 180,
      height: 180,
      sizeClass: 'w-8 sm:w-10',
      alt: 'Biểu tượng nhận diện Mầm non',
      backdropClass: 'bg-emerald-500/15 dark:bg-emerald-400/20',
      // Giữ tĩnh ở kích thước nhỏ
    },
  },
  firefly: {
    'alert-feedback': {
      fileName: 'mascot-sun-alert-feedback',
      src: art13,
      width: 280,
      height: 280,
      sizeClass: 'w-20 sm:w-28',
      alt: 'Đom Đóm báo tin có nhận xét mới từ giáo viên',
      backdropClass: 'bg-amber-500/10 dark:bg-amber-400/15',
      motionClass: 'animate-mascot-sun-radiate',
    },
    'error-404': {
      fileName: 'mascot-sprout-error-404',
      src: art2,
      width: 480,
      height: 480,
      sizeClass: 'w-[180px] sm:w-[230px]',
      alt: 'Đom Đóm giúp bạn tìm lại đường khi trang không tồn tại',
      backdropClass: 'bg-slate-500/10 dark:bg-slate-400/15',
      motionClass: 'animate-mascot-sprout-sway',
    },
    'explain-tip': {
      fileName: 'mascot-firefly-explain-tip',
      src: art6,
      width: 280,
      height: 280,
      sizeClass: 'w-24 sm:w-[120px]',
      alt: 'Đom đóm đeo kính soi sáng giải thích chi tiết đáp án và điểm dễ nhầm lẫn',
      backdropClass: 'bg-indigo-500/10 dark:bg-amber-300/15',
      motionClass: 'animate-mascot-firefly-breathe',
    },
    'focus-audio': {
      fileName: 'mascot-firefly-focus-audio',
      src: art8,
      width: 280,
      height: 280,
      sizeClass: 'w-20 lg:w-24',
      alt: 'Đom Đóm yên lặng đọc sách',
      backdropClass: 'bg-indigo-500/10 dark:bg-indigo-400/15',
      hideOnMobile: true,
      // Giữ tĩnh để bảo toàn sự tập trung khi nghe audio / đọc văn bản dài
    },
  },
  sun: {
    'success-cheer': {
      fileName: 'mascot-sun-success-cheer',
      src: art10,
      width: 480,
      height: 480,
      sizeClass: 'w-[180px] sm:w-[230px]',
      alt: 'Tia nắng rạng rỡ chúc mừng bạn hoàn thành bài học',
      backdropClass: 'bg-amber-500/15 dark:bg-amber-400/20',
      motionClass: 'animate-mascot-sun-cheer',
    },
    'streak-greet': {
      fileName: 'mascot-sun-streak-greet',
      src: art11,
      width: 280,
      height: 280,
      sizeClass: 'w-24 sm:w-[132px]',
      alt: 'Tia nắng vẫy tay chào mừng và ghi nhận chuỗi ngày học liên tiếp',
      backdropClass: 'bg-amber-500/10 dark:bg-amber-400/15',
      motionClass: 'animate-mascot-sun-radiate',
    },
    'encourage-retry': {
      fileName: 'mascot-sun-encourage-retry',
      src: art12,
      width: 280,
      height: 280,
      sizeClass: 'w-24 sm:w-32',
      alt: 'Tia nắng ấm áp cổ vũ bạn thử sức lại với các câu cần rèn luyện thêm',
      backdropClass: 'bg-orange-500/10 dark:bg-orange-400/15',
      motionClass: 'animate-mascot-sun-radiate',
    },
  },
} as const satisfies Record<string, Record<string, MascotEntryMeta>>;

export type MascotRegistry = typeof MASCOT_REGISTRY;
export type MascotCharacter = keyof MascotRegistry;
export type MascotState<C extends MascotCharacter> = keyof MascotRegistry[C];

export function getMascotMeta<C extends MascotCharacter>(
  character: C,
  state: MascotState<C>
): MascotEntryMeta {
  const states: Readonly<Record<PropertyKey, MascotEntryMeta>> = MASCOT_REGISTRY[character];
  return states[state];
}
