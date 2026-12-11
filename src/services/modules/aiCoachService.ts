import {
  getSupabaseClient,
  getSupabaseConfig,
  isLiveSupabaseMode,
} from '../supabaseClient';
import {
  buildDemoAiClassifyReadingStructure,
  buildDemoAiExtractReadingActivities,
  buildDemoAiMatchReadingAudio,
  buildDemoAiReadingDraft,
  buildDemoAiTwinQuestions,
  compactAudioContextIdsForAiRequest,
  compactSectionIdsForAiRequest,
  restoreAudioContextIdsFromAiResponse,
  restoreCompactSectionIdsFromAiResponse,
  sanitizeAiClassifyReadingStructureResponse,
  sanitizeAiExtractReadingActivitiesResponse,
  sanitizeAiMatchReadingAudioResponse,
  sanitizeAiReadingGradingResponse,
  sanitizeAiTwinQuestionsResponse,
  stripBase64ImagesForAiPrompt,
  type AiClassifyReadingStructureRequest,
  type AiClassifyReadingStructureResponse,
  type AiCoachMeta,
  type AiCoachProvider,
  type AiExtractReadingActivitiesRequest,
  type AiExtractReadingActivitiesResponse,
  type AiMatchReadingAudioItem,
  type AiMatchReadingAudioRequest,
  type AiMatchReadingAudioResponse,
  type AiReadingGradingDraftResponse,
  type AiReadingGradingRequest,
  type AiTwinQuestionsRequest,
  type AiTwinQuestionsResponse,
} from '../../utils/aiCoachHelpers';

export interface AiCoachResponseEnvelope<T> {
  data: T;
  meta: AiCoachMeta;
}

export interface TeacherAiUsageSummary {
  today_used: number;
  window_days: number;
  window_calls: number;
  window_tokens: number;
}

async function invokeAiCoachEdgeFunction<T>(
  action:
    | 'grade_reading_submission'
    | 'generate_twin_questions'
    | 'extract_reading_activities'
    | 'classify_reading_structure'
    | 'match_reading_audio_tracks',
  payload: unknown
): Promise<{ raw: unknown; meta: AiCoachMeta }> {
  const sb = getSupabaseClient();
  const cfg = getSupabaseConfig();
  if (!sb || !cfg.url || !cfg.anonKey) {
    throw new Error('Chưa cấu hình kết nối Supabase cho AI Co-Pilot.');
  }

  const { data: sessionData, error: sessionErr } = await sb.auth.getSession();
  const accessToken = sessionData?.session?.access_token?.trim();
  if (sessionErr || !accessToken) {
    throw new Error(
      'Chỉ tài khoản Giáo viên đã đăng nhập Supabase Auth mới được gọi AI Co-Pilot.'
    );
  }

  // Tuyệt đối KHÔNG dùng supabaseClient fetch (hoặc đính x-student-token) —
  // gọi thẳng /functions/v1/ai-coach chỉ với Teacher Bearer JWT + apikey.
  const res = await fetch(`${cfg.url}/functions/v1/ai-coach`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: cfg.anonKey,
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ action, payload }),
    signal: AbortSignal.timeout(50_000),
  });

  const parsed = (await res.json().catch(() => null)) as {
    ok?: boolean;
    error_code?: string;
    message?: string;
    data?: T;
    meta?: {
      provider?: AiCoachProvider;
      model?: string;
      latency_ms?: number;
      usage?: {
        prompt_tokens?: number;
        completion_tokens?: number;
        total_tokens?: number;
        today_used?: number;
        daily_limit?: number;
      };
    };
  } | null;

  if (!res.ok || !parsed?.ok) {
    const errMsg = parsed?.message?.trim();
    if (res.status === 404) {
      throw new Error(
        'Edge Function `ai-coach` chưa được deploy lên Supabase. Hãy chạy workflow Deploy Edge Functions hoặc `supabase functions deploy ai-coach`.'
      );
    }
    if (res.status === 503 || parsed?.error_code === 'AI_PROVIDER_NOT_CONFIGURED') {
      throw new Error(
        errMsg ||
          'Chưa cấu hình API Key AI (ví dụ GEMINI_API_KEY) trong Supabase Edge Function Secrets.'
      );
    }
    if (res.status === 429 || parsed?.error_code === 'AI_DAILY_LIMIT_REACHED') {
      throw new Error(
        errMsg || 'Đã đạt hạn mức gọi AI trong ngày. Thầy/cô có thể dùng nút Copy Prompt thủ công.'
      );
    }
    throw new Error(
      errMsg || `AI Co-Pilot gặp lỗi (HTTP ${res.status}). Vui lòng thử lại sau.`
    );
  }

  const meta: AiCoachMeta = {
    provider: parsed.meta?.provider ?? 'gemini',
    model: parsed.meta?.model ?? 'gemini-3.5-flash-lite',
    latency_ms: Number(parsed.meta?.latency_ms ?? 0),
    usage: {
      prompt_tokens: Number(parsed.meta?.usage?.prompt_tokens ?? 0),
      completion_tokens: Number(parsed.meta?.usage?.completion_tokens ?? 0),
      total_tokens: Number(parsed.meta?.usage?.total_tokens ?? 0),
      today_used: Number(parsed.meta?.usage?.today_used ?? 1),
      daily_limit: Number(parsed.meta?.usage?.daily_limit ?? 100),
    },
  };

  return { raw: parsed.data, meta };
}

export const aiCoachService = {
  async gradeReadingSubmissionDraft(
    request: AiReadingGradingRequest,
    validActivityIds: ReadonlySet<string>
  ): Promise<AiCoachResponseEnvelope<AiReadingGradingDraftResponse>> {
    if (!isLiveSupabaseMode()) {
      const demo = buildDemoAiReadingDraft(request);
      return {
        data: demo,
        meta: {
          provider: 'demo',
          model: 'demo-adapter',
          latency_ms: 120,
          usage: {
            prompt_tokens: 0,
            completion_tokens: 0,
            total_tokens: 0,
            today_used: 1,
            daily_limit: 100,
          },
        },
      };
    }

    const { raw, meta } = await invokeAiCoachEdgeFunction<AiReadingGradingDraftResponse>(
      'grade_reading_submission',
      request
    );
    return {
      data: sanitizeAiReadingGradingResponse(raw, validActivityIds),
      meta,
    };
  },

  async generateTwinQuestions(
    request: AiTwinQuestionsRequest
  ): Promise<AiCoachResponseEnvelope<AiTwinQuestionsResponse>> {
    if (!isLiveSupabaseMode()) {
      const demo = buildDemoAiTwinQuestions(request);
      return {
        data: demo,
        meta: {
          provider: 'demo',
          model: 'demo-adapter',
          latency_ms: 140,
          usage: {
            prompt_tokens: 0,
            completion_tokens: 0,
            total_tokens: 0,
            today_used: 1,
            daily_limit: 100,
          },
        },
      };
    }

    const { raw, meta } = await invokeAiCoachEdgeFunction<AiTwinQuestionsResponse>(
      'generate_twin_questions',
      request
    );
    return {
      data: sanitizeAiTwinQuestionsResponse(raw, {
        part: request.part,
        skillTag: request.skillTag,
        twinCount: request.twinCount,
      }),
      meta,
    };
  },

  async extractReadingActivitiesFromMarkdown(
    request: AiExtractReadingActivitiesRequest
  ): Promise<AiCoachResponseEnvelope<AiExtractReadingActivitiesResponse>> {
    if (!isLiveSupabaseMode()) {
      const demo = buildDemoAiExtractReadingActivities(request);
      return {
        data: demo,
        meta: {
          provider: 'demo',
          model: 'demo-adapter',
          latency_ms: 140,
          usage: {
            prompt_tokens: 0,
            completion_tokens: 0,
            total_tokens: 0,
            today_used: 1,
            daily_limit: 100,
          },
        },
      };
    }

    const sanitizedReq: AiExtractReadingActivitiesRequest = {
      ...request,
      sectionMarkdown: stripBase64ImagesForAiPrompt(request.sectionMarkdown),
      storyContextExcerpt: request.storyContextExcerpt
        ? stripBase64ImagesForAiPrompt(request.storyContextExcerpt)
        : undefined,
    };

    const { raw, meta } =
      await invokeAiCoachEdgeFunction<AiExtractReadingActivitiesResponse>(
        'extract_reading_activities',
        sanitizedReq
      );
    return {
      data: sanitizeAiExtractReadingActivitiesResponse(raw),
      meta,
    };
  },

  async classifyReadingBookStructure(
    request: AiClassifyReadingStructureRequest
  ): Promise<AiCoachResponseEnvelope<AiClassifyReadingStructureResponse>> {
    if (!isLiveSupabaseMode()) {
      const started = Date.now();
      return {
        data: buildDemoAiClassifyReadingStructure(request),
        meta: {
          provider: 'demo',
          model: 'demo-local-structure',
          latency_ms: Math.max(12, Date.now() - started),
          usage: {
            prompt_tokens: 0,
            completion_tokens: 0,
            total_tokens: 0,
            today_used: 0,
            daily_limit: 40,
          },
        },
      };
    }

    const slicedSections = request.sections.slice(0, 60);
    const { compacted, aliasToOriginal, originalIds } =
      compactSectionIdsForAiRequest(slicedSections);

    const sanitizedReq: AiClassifyReadingStructureRequest = {
      bookTitle: request.bookTitle,
      sections: compacted,
    };

    const { raw, meta } =
      await invokeAiCoachEdgeFunction<AiClassifyReadingStructureResponse>(
        'classify_reading_structure',
        sanitizedReq
      );
    const sanitizedResp = sanitizeAiClassifyReadingStructureResponse(raw);
    return {
      data: {
        items: restoreCompactSectionIdsFromAiResponse(
          sanitizedResp.items,
          aliasToOriginal,
          originalIds
        ),
      },
      meta,
    };
  },

  async matchReadingAudioTracks(
    request: AiMatchReadingAudioRequest,
    onBatchProgress?: (processedTracks: number, totalTracks: number) => void
  ): Promise<AiCoachResponseEnvelope<AiMatchReadingAudioResponse>> {
    if (!isLiveSupabaseMode()) {
      const started = Date.now();
      onBatchProgress?.(request.tracks.length, request.tracks.length);
      return {
        data: buildDemoAiMatchReadingAudio(request),
        meta: {
          provider: 'demo',
          model: 'demo-local-audio',
          latency_ms: Math.max(15, Date.now() - started),
          usage: {
            prompt_tokens: 0,
            completion_tokens: 0,
            total_tokens: 0,
            today_used: 0,
            daily_limit: 40,
          },
        },
      };
    }

    const slicedSections = request.sections.slice(0, 60);
    const slicedActs = request.activities.slice(0, 40);
    const {
      compactedSections,
      compactedActivities,
      sectionAliasToOriginal,
      activityAliasToOriginal,
      originalSectionIds,
      originalActivityIds,
    } = compactAudioContextIdsForAiRequest(slicedSections, slicedActs);

    const BATCH_SIZE = 8;
    const allMatches: AiMatchReadingAudioItem[] = [];
    let latestMeta: AiCoachMeta | null = null;
    const total = request.tracks.length;

    for (let i = 0; i < total; i += BATCH_SIZE) {
      const batchTracks = request.tracks.slice(i, i + BATCH_SIZE);
      const { raw, meta } =
        await invokeAiCoachEdgeFunction<AiMatchReadingAudioResponse>(
          'match_reading_audio_tracks',
          {
            bookTitle: request.bookTitle,
            totalTrackCount: request.totalTrackCount,
            storyChapterCount: request.storyChapterCount,
            skipExtraIntroFile: request.skipExtraIntroFile,
            manualAnchorsSummary: request.manualAnchorsSummary,
            sections: compactedSections,
            activities: compactedActivities,
            tracks: batchTracks,
          }
        );
      latestMeta = meta;
      const sanitized = sanitizeAiMatchReadingAudioResponse(raw);
      const restored = restoreAudioContextIdsFromAiResponse(
        sanitized.matches,
        sectionAliasToOriginal,
        activityAliasToOriginal,
        originalSectionIds,
        originalActivityIds
      );
      allMatches.push(...restored);
      onBatchProgress?.(Math.min(total, i + batchTracks.length), total);
    }

    return {
      data: { matches: allMatches },
      meta: latestMeta ?? {
        provider: 'gemini',
        model: 'gemini-3.5-flash-lite',
        latency_ms: 0,
        usage: {
          prompt_tokens: 0,
          completion_tokens: 0,
          total_tokens: 0,
          today_used: 0,
          daily_limit: 100,
        },
      },
    };
  },

  async getTeacherAiUsageSummary(days = 1): Promise<TeacherAiUsageSummary> {
    if (!isLiveSupabaseMode()) {
      return {
        today_used: 0,
        window_days: days,
        window_calls: 0,
        window_tokens: 0,
      };
    }

    const sb = getSupabaseClient();
    if (!sb) {
      return {
        today_used: 0,
        window_days: days,
        window_calls: 0,
        window_tokens: 0,
      };
    }

    const { data, error } = await sb.rpc('get_teacher_ai_usage_summary', {
      p_days: days,
    });
    if (error || !data) {
      return {
        today_used: 0,
        window_days: days,
        window_calls: 0,
        window_tokens: 0,
      };
    }
    const parsed = data as unknown as Partial<TeacherAiUsageSummary>;
    return {
      today_used: Number(parsed.today_used ?? 0),
      window_days: Number(parsed.window_days ?? days),
      window_calls: Number(parsed.window_calls ?? 0),
      window_tokens: Number(parsed.window_tokens ?? 0),
    };
  },
};
