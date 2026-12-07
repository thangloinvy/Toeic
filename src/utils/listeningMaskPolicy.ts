import type { ListeningMaskMode } from '../types';
import { isPlaceholderOptionText } from './listeningScriptParser';

export interface ListeningMaskDisplayState {
  isListening: boolean;
  effectiveMode: ListeningMaskMode;
  /** Che/làm mờ dòng chữ câu hỏi gốc để luyện nghe */
  maskStem: boolean;
  /** Chỉ che nội dung text của phương án Part 1–2 (nếu cần), KHÔNG BAO GIỜ che nút chọn (A)(B)(C)(D) hay chữ phương án Part 3–4 */
  maskOptionText: boolean;
  canStudentToggle: boolean;
  /** Bất biến cứng: Nút chọn (A), (B), (C), (D) luôn hiện & bấm được từ giây đầu tiên */
  optionsAlwaysSelectable: true;
}

export const LISTENING_MASK_MODE_META: Record<
  ListeningMaskMode,
  { label: string; shortLabel: string; description: string }
> = {
  off: {
    label: 'Tắt che (Hiện đầy đủ câu hỏi & phương án)',
    shortLabel: 'Tắt che',
    description: 'Hiện trọn vẹn chữ câu hỏi gốc và toàn bộ các phương án A, B, C, D.',
  },
  exam_standard: {
    label: 'Chuẩn thi thật (Part 1–2 hiện nút A–C; Part 3–4 hiện đủ câu hỏi & A–D)',
    shortLabel: 'Chuẩn thi thật',
    description:
      'Part 1–2 ẩn chữ Script câu hỏi nhưng luôn hiện nút (A), (B), (C)/(D); Part 3–4 & IELTS luôn hiện đủ chữ phương án A, B, C, D.',
  },
  stem_only: {
    label: 'Chỉ che câu hỏi gốc (Luôn hiện đầy đủ các phương án để chọn)',
    shortLabel: 'Chỉ che câu hỏi gốc',
    description:
      'Che mờ dòng chữ câu hỏi để luyện bắt âm câu hỏi, giữ nguyên 100% nội dung phương án A–D bên dưới.',
  },
};

export function normalizeListeningMaskMode(
  raw?: string | null
): ListeningMaskMode {
  if (raw === 'off' || raw === 'exam_standard' || raw === 'stem_only') {
    return raw;
  }
  return 'exam_standard';
}

export function resolveListeningMaskDisplay(input: {
  part: number;
  maskMode?: ListeningMaskMode | string | null;
  allowStudentToggle?: boolean | null;
  studentShowTextOverride?: boolean | null;
  preReadExpired?: boolean;
}): ListeningMaskDisplayState {
  const isListening = input.part >= 1 && input.part <= 4;
  const effectiveMode = normalizeListeningMaskMode(input.maskMode);

  if (!isListening) {
    return {
      isListening: false,
      effectiveMode,
      maskStem: false,
      maskOptionText: false,
      canStudentToggle: false,
      optionsAlwaysSelectable: true,
    };
  }

  const canStudentToggle = input.allowStudentToggle ?? true;
  const isPart12 = input.part <= 2;

  if (canStudentToggle && input.studentShowTextOverride === true) {
    return {
      isListening: true,
      effectiveMode,
      maskStem: false,
      maskOptionText: false,
      canStudentToggle,
      optionsAlwaysSelectable: true,
    };
  }

  if (canStudentToggle && input.studentShowTextOverride === false) {
    return {
      isListening: true,
      effectiveMode,
      maskStem: true,
      // QUY TẮC CỨNG: Part 3–4 & IELTS không bao giờ che chữ phương án A–D!
      maskOptionText: isPart12,
      canStudentToggle,
      optionsAlwaysSelectable: true,
    };
  }

  if (effectiveMode === 'off') {
    return {
      isListening: true,
      effectiveMode,
      maskStem: Boolean(input.preReadExpired),
      maskOptionText: false,
      canStudentToggle,
      optionsAlwaysSelectable: true,
    };
  }

  if (effectiveMode === 'stem_only') {
    return {
      isListening: true,
      effectiveMode,
      maskStem: true,
      // Chế độ Chỉ che câu hỏi gốc luôn hiện đầy đủ chữ phương án để chọn
      maskOptionText: false,
      canStudentToggle,
      optionsAlwaysSelectable: true,
    };
  }

  // 'exam_standard': Part 1–2 ẩn chữ script câu hỏi & script phương án (vẫn hiện rõ nút (A)(B)(C));
  // Part 3–4 luôn hiện chữ phương án A, B, C, D (chỉ ẩn stem nếu preReadExpired).
  return {
    isListening: true,
    effectiveMode,
    maskStem: isPart12 || Boolean(input.preReadExpired),
    maskOptionText: isPart12,
    canStudentToggle,
    optionsAlwaysSelectable: true,
  };
}

export function getListeningOptionLabelText(
  part: number,
  letter: string,
  rawText: string | null | undefined,
  maskOptionText: boolean
): string {
  const clean = String(rawText ?? '').trim();
  if (part <= 2 && maskOptionText) {
    return `Phương án (${letter}) trong băng audio`;
  }
  if (!clean || (part <= 2 && isPlaceholderOptionText(clean) && maskOptionText)) {
    return `Phương án (${letter}) trong băng audio`;
  }
  return clean;
}
