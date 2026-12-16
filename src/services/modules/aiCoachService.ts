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
  buildDemoAiStudentReportSynthesis,
  buildDemoAiTwinQuestions,
  buildDemoAiVideoWorksheetDraft,
  buildDemoAiWritingDraft,
  compactAudioContextIdsForAiRequest,
  compactSectionIdsForAiRequest,
  restoreAudioContextIdsFromAiResponse,
  restoreCompactSectionIdsFromAiResponse,
  sanitizeAiClassifyReadingStructureResponse,
  sanitizeAiExtractReadingActivitiesResponse,
  sanitizeAiMatchReadingAudioResponse,
  sanitizeAiReadingGradingResponse,
  sanitizeAiStudentReportSynthesisResponse,
  sanitizeAiTwinQuestionsResponse,
  sanitizeAiVideoWorksheetGradingResponse,
  sanitizeAiWritingGradingResponse,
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
  type AiStudentReportSynthesisRequest,
  type AiStudentReportSynthesisResponse,
  type AiTwinQuestionsRequest,
  type AiTwinQuestionsResponse,
  type AiVideoWorksheetGradingDraftResponse,
  type AiVideoWorksheetGradingRequest,
  type AiWritingGradingDraftResponse,
  type AiWritingGradingRequest,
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
    | 'grade_writing_submission'
    | 'grade_video_worksheet'
    | 'generate_student_report'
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
    model: parsed.meta?.model ?? 'gemini-2.5-flash',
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
        model: 'gemini-2.5-flash',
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

  async gradeWritingSubmissionDraft(
    request: AiWritingGradingRequest
  ): Promise<AiCoachResponseEnvelope<AiWritingGradingDraftResponse>> {
    if (!isLiveSupabaseMode()) {
      return {
        data: buildDemoAiWritingDraft(request),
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

    const { raw, meta } =
      await invokeAiCoachEdgeFunction<AiWritingGradingDraftResponse>(
        'grade_writing_submission',
        request
      );
    return {
      data: sanitizeAiWritingGradingResponse(raw, request.availableTagCodes),
      meta,
    };
  },

  async gradeVideoWorksheetDraft(
    request: AiVideoWorksheetGradingRequest
  ): Promise<AiCoachResponseEnvelope<AiVideoWorksheetGradingDraftResponse>> {
    if (!isLiveSupabaseMode()) {
      return {
        data: buildDemoAiVideoWorksheetDraft(request),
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

    const validIndexes = new Set(request.items.map((it) => it.index));
    const { raw, meta } =
      await invokeAiCoachEdgeFunction<AiVideoWorksheetGradingDraftResponse>(
        'grade_video_worksheet',
        request
      );
    return {
      data: sanitizeAiVideoWorksheetGradingResponse(raw, validIndexes),
      meta,
    };
  },

  async synthesizeStudentProgressReport(
    request: AiStudentReportSynthesisRequest,
    options?: { onDelta?: (delta: string, fullSoFar: string) => void }
  ): Promise<AiCoachResponseEnvelope<AiStudentReportSynthesisResponse>> {
    if (!isLiveSupabaseMode()) {
      const demo = buildDemoAiStudentReportSynthesis(request);
      if (options?.onDelta) {
        const chunks = demo.coaching_markdown.match(/[\s\S]{1,48}/g) ?? [demo.coaching_markdown];
        let acc = '';
        for (const ch of chunks) {
          acc += ch;
          options.onDelta(ch, acc);
        }
      }
      return {
        data: demo,
        meta: {
          provider: 'demo',
          model: 'demo-adapter',
          latency_ms: 150,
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

    const useStream = Boolean(options?.onDelta);
    const res = await fetch(`${cfg.url}/functions/v1/ai-coach`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: cfg.anonKey,
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        action: 'generate_student_report',
        payload: request,
        stream: useStream,
      }),
      signal: AbortSignal.timeout(55_000),
    });

    const contentType = (res.headers.get('content-type') ?? '').toLowerCase();
    if (!res.ok) {
      const parsedErr = (await res.json().catch(() => null)) as { message?: string } | null;
      throw new Error(
        parsedErr?.message?.trim() || `AI Co-Pilot gặp lỗi (HTTP ${res.status}).`
      );
    }

    if (useStream && contentType.includes('text/event-stream') && res.body) {
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let fullText = '';
      let finalMeta: AiCoachMeta = {
        provider: 'gemini',
        model: 'gemini-2.5-flash',
        latency_ms: 0,
        usage: {
          prompt_tokens: 0,
          completion_tokens: 0,
          total_tokens: 0,
          today_used: 1,
          daily_limit: 100,
        },
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) continue;
          const jsonStr = line.slice(5).trim();
          if (!jsonStr || jsonStr === '[DONE]') continue;
          try {
            const evt = JSON.parse(jsonStr) as {
              delta?: string;
              done?: boolean;
              coaching_markdown?: string;
              error?: string;
              meta?: Partial<AiCoachMeta>;
            };
            if (evt.error) {
              throw new Error(evt.error);
            }
            if (typeof evt.delta === 'string' && evt.delta.length > 0) {
              fullText += evt.delta;
              options?.onDelta?.(evt.delta, fullText);
            }
            if (evt.done) {
              if (evt.coaching_markdown && !fullText) {
                fullText = evt.coaching_markdown;
                options?.onDelta?.(fullText, fullText);
              }
              if (evt.meta) {
                finalMeta = {
                  provider: evt.meta.provider ?? finalMeta.provider,
                  model: evt.meta.model ?? finalMeta.model,
                  latency_ms: Number(evt.meta.latency_ms ?? 0),
                  usage: {
                    prompt_tokens: Number(evt.meta.usage?.prompt_tokens ?? 0),
                    completion_tokens: Number(evt.meta.usage?.completion_tokens ?? 0),
                    total_tokens: Number(evt.meta.usage?.total_tokens ?? 0),
                    today_used: Number(evt.meta.usage?.today_used ?? 1),
                    daily_limit: Number(evt.meta.usage?.daily_limit ?? 100),
                  },
                };
              }
            }
          } catch (e) {
            if (e instanceof Error && !/JSON/i.test(e.message)) throw e;
          }
        }
      }

      return {
        data: sanitizeAiStudentReportSynthesisResponse(fullText),
        meta: finalMeta,
      };
    }

    const parsed = (await res.json().catch(() => null)) as {
      ok?: boolean;
      message?: string;
      data?: unknown;
      meta?: Partial<AiCoachMeta>;
    } | null;
    if (!parsed?.ok) {
      throw new Error(parsed?.message || 'AI Co-Pilot không thể tổng hợp báo cáo.');
    }
    const sanitized = sanitizeAiStudentReportSynthesisResponse(parsed.data);
    if (options?.onDelta && sanitized.coaching_markdown) {
      options.onDelta(sanitized.coaching_markdown, sanitized.coaching_markdown);
    }
    return {
      data: sanitized,
      meta: {
        provider: parsed.meta?.provider ?? 'gemini',
        model: parsed.meta?.model ?? 'gemini-2.5-flash',
        latency_ms: Number(parsed.meta?.latency_ms ?? 0),
        usage: {
          prompt_tokens: Number(parsed.meta?.usage?.prompt_tokens ?? 0),
          completion_tokens: Number(parsed.meta?.usage?.completion_tokens ?? 0),
          total_tokens: Number(parsed.meta?.usage?.total_tokens ?? 0),
          today_used: Number(parsed.meta?.usage?.today_used ?? 1),
          daily_limit: Number(parsed.meta?.usage?.daily_limit ?? 100),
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
