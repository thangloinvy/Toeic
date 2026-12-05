import type {
  SpeakingRubricScores,
  SpeakingSourceType,
  SpeakingTimestampNote,
  SpeakingWorkflowStatus,
} from '../types';
import { SPEAKING_NOTE_CATEGORY_META } from '../types';

export const BASE64_SPEAKING_BLOCK_MESSAGE =
  'Không lưu file audio/video/ảnh dạng Base64 để bảo vệ Supabase Free Tier. Vui lòng upload lên GitHub Releases hoặc dán đường dẫn URL ngoài (https://...).';

export function isBlockedSpeakingUrl(url?: string | null): boolean {
  const val = String(url ?? '').trim();
  return /^data:(?:audio|video|image)\//i.test(val) || /^data:/i.test(val);
}

export function assertValidSpeakingUrl(
  url?: string | null,
  options?: { allowEmpty?: boolean }
): string | null {
  const trimmed = String(url ?? '').trim();
  if (!trimmed) {
    if (options?.allowEmpty) return null;
    throw new Error('Vui lòng nhập đường dẫn âm thanh hoặc kết quả bài nói.');
  }
  if (isBlockedSpeakingUrl(trimmed)) {
    throw new Error(BASE64_SPEAKING_BLOCK_MESSAGE);
  }
  if (!/^https?:\/\//i.test(trimmed)) {
    throw new Error('Đường dẫn phải bắt đầu bằng https:// hoặc http://.');
  }
  return trimmed;
}

const DIRECT_AUDIO_RE = /\.(mp3|m4a|aac|wav|ogg|webm)(?:$|[?#])/i;

export function extractVocarooId(url: string): string | null {
  try {
    const u = new URL(url.trim());
    const host = u.hostname.toLowerCase();
    if (!host.includes('voca.ro') && !host.includes('vocaroo.com')) {
      return null;
    }
    const parts = u.pathname.split('/').filter(Boolean);
    if (parts.length === 0) return null;
    if (parts[0] === 'embed' && parts[1]) return parts[1];
    return parts[parts.length - 1] ?? null;
  } catch {
    return null;
  }
}

export function extractGoogleDriveFileId(url: string): string | null {
  try {
    const u = new URL(url.trim());
    if (!u.hostname.toLowerCase().includes('drive.google.com')) {
      return null;
    }
    const fileMatch = u.pathname.match(/\/file\/d\/([^/]+)/i);
    if (fileMatch?.[1]) return fileMatch[1];
    const qId = u.searchParams.get('id');
    return qId ? qId.trim() : null;
  } catch {
    return null;
  }
}

export function detectSpeakingSourceType(url: string): SpeakingSourceType {
  const trimmed = url.trim();
  if (/github\.com\/[^/]+\/[^/]+\/releases\/download\//i.test(trimmed) ||
      /objects\.githubusercontent\.com\//i.test(trimmed)) {
    return 'github_release';
  }
  if (extractVocarooId(trimmed)) {
    return 'vocaroo';
  }
  if (extractGoogleDriveFileId(trimmed)) {
    return 'google_drive';
  }
  if (DIRECT_AUDIO_RE.test(trimmed)) {
    return 'direct_audio_url';
  }
  return 'external_shadowing_web';
}

export type ResolvedSpeakingPlayableKind =
  | 'native_audio'
  | 'vocaroo_embed'
  | 'gdrive_embed'
  | 'external_web';

export interface ResolvedSpeakingMedia {
  sourceType: SpeakingSourceType;
  playableKind: ResolvedSpeakingPlayableKind;
  embedUrl: string | null;
  directUrl: string;
  originalUrl: string;
  supportsTimestampSync: boolean;
}

export function resolveSpeakingMedia(rawUrl: string): ResolvedSpeakingMedia {
  const clean = rawUrl.trim();
  const sourceType = detectSpeakingSourceType(clean);

  if (sourceType === 'vocaroo') {
    const id = extractVocarooId(clean);
    return {
      sourceType,
      playableKind: id ? 'vocaroo_embed' : 'external_web',
      embedUrl: id ? `https://vocaroo.com/embed/${encodeURIComponent(id)}` : null,
      directUrl: clean,
      originalUrl: clean,
      supportsTimestampSync: false,
    };
  }

  if (sourceType === 'google_drive') {
    const id = extractGoogleDriveFileId(clean);
    return {
      sourceType,
      playableKind: id ? 'gdrive_embed' : 'external_web',
      embedUrl: id
        ? `https://drive.google.com/file/d/${encodeURIComponent(id)}/preview`
        : null,
      directUrl: clean,
      originalUrl: clean,
      supportsTimestampSync: false,
    };
  }

  if (sourceType === 'github_release' || sourceType === 'direct_audio_url') {
    return {
      sourceType,
      playableKind: 'native_audio',
      embedUrl: null,
      directUrl: clean,
      originalUrl: clean,
      supportsTimestampSync: true,
    };
  }

  return {
    sourceType: 'external_shadowing_web',
    playableKind: 'external_web',
    embedUrl: null,
    directUrl: clean,
    originalUrl: clean,
    supportsTimestampSync: false,
  };
}

export function formatSecondsToMmSs(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function parseMmSsToSeconds(input: string): number | null {
  const cleaned = input.trim();
  if (!cleaned) return null;
  if (/^\d+$/.test(cleaned)) {
    return Math.max(0, Number(cleaned));
  }
  const m = cleaned.match(/^(\d{1,2}):([0-5]?\d)$/);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function roundToHalfBand(raw: number): number {
  return Math.round(raw * 2) / 2;
}

export function computeIeltsSpeakingOverallBand(
  scores: SpeakingRubricScores
): number | undefined {
  const vals = [
    scores.fluency_coherence,
    scores.lexical_resource,
    scores.grammar_accuracy,
    scores.pronunciation,
  ].filter((x): x is number => typeof x === 'number' && !Number.isNaN(x));

  if (vals.length === 0) return scores.overall_band;
  const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
  return roundToHalfBand(avg);
}

export function buildSpeakingZaloFeedbackMessage(params: {
  studentName: string;
  taskTitle: string;
  workflowStatus: SpeakingWorkflowStatus;
  rubricScores: SpeakingRubricScores;
  timestampNotes: readonly SpeakingTimestampNote[];
  teacherOverallFeedback: string;
  modelAnswerUpgrade?: string | null;
}): string {
  const lines: string[] = [];
  lines.push(`🎙️ PHIẾU NHẬN XÉT SPEAKING — ${params.studentName}`);
  lines.push(`📌 Bài: ${params.taskTitle}`);

  const sc = params.rubricScores ?? {};
  if (typeof sc.overall_band === 'number') {
    lines.push(
      `⭐ IELTS Band: ${sc.overall_band.toFixed(1)} (Fluency ${sc.fluency_coherence ?? '-'} · Lexical ${sc.lexical_resource ?? '-'} · Grammar ${sc.grammar_accuracy ?? '-'} · Pronun ${sc.pronunciation ?? '-'})`
    );
  } else if (
    typeof sc.clarity === 'number' ||
    typeof sc.shadowing_match_pct === 'number'
  ) {
    const bits: string[] = [];
    if (typeof sc.clarity === 'number') bits.push(`Rõ âm: ${sc.clarity}/10`);
    if (typeof sc.intonation_linking === 'number') {
      bits.push(`Ngữ điệu/Nối âm: ${sc.intonation_linking}/10`);
    }
    if (typeof sc.natural_reflex === 'number') {
      bits.push(`Phản xạ: ${sc.natural_reflex}/10`);
    }
    if (typeof sc.shadowing_match_pct === 'number') {
      bits.push(`Shadowing khớp: ${sc.shadowing_match_pct}%`);
    }
    if (bits.length > 0) lines.push(`⭐ Đánh giá: ${bits.join(' | ')}`);
  }

  const sortedNotes = [...params.timestampNotes].sort(
    (a, b) => a.second_mark - b.second_mark
  );
  if (sortedNotes.length > 0) {
    lines.push('');
    lines.push('🕒 Nhận xét chi tiết theo từng giây:');
    for (const n of sortedNotes) {
      const cat = SPEAKING_NOTE_CATEGORY_META[n.category]?.shortLabel ?? n.category;
      const wordPart = n.error_word_or_phrase
        ? ` [${n.error_word_or_phrase}${n.phonetic_or_fix ? ` → ${n.phonetic_or_fix}` : ''}]`
        : n.phonetic_or_fix
          ? ` [Sửa: ${n.phonetic_or_fix}]`
          : '';
      lines.push(`• ${n.formatted_time} (${cat})${wordPart}: ${n.comment}`);
    }
  }

  if (params.teacherOverallFeedback.trim()) {
    lines.push('');
    lines.push(`💬 Nhận xét chung: ${params.teacherOverallFeedback.trim()}`);
  }

  if (params.modelAnswerUpgrade?.trim()) {
    lines.push('');
    lines.push(`✨ Gợi ý nâng cấp câu trả lời:\n${params.modelAnswerUpgrade.trim()}`);
  }

  if (params.workflowStatus === 'needs_redo') {
    lines.push('');
    lines.push(
      '🔁 Yêu cầu: Em nghe lại đúng các mốc giây trên rồi thu âm lại Lần 2 (hoặc gửi voice Zalo) để thầy/cô chốt điểm nhé!'
    );
  } else if (params.workflowStatus === 'completed') {
    lines.push('');
    lines.push('✅ Trạng thái: Hoàn thành đạt yêu cầu.');
  }

  return lines.join('\n');
}
