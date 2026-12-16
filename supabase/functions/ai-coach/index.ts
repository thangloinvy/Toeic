// Supabase Edge Function: ai-coach
// Teacher-only AI Co-Pilot supporting Gemini (default), OpenAI, and OpenRouter via Secrets.

declare const Deno: {
  env: { get(key: string): string | undefined };
  serve(handler: (req: Request) => Response | Promise<Response>): void;
};

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const JSON_HEADERS = {
  ...CORS_HEADERS,
  'Content-Type': 'application/json',
};

const MAX_BODY_BYTES = 120 * 1024;
const PROVIDER_TIMEOUT_MS = 45_000;

type AiProvider = 'gemini' | 'openai' | 'openrouter';
type AiAction =
  | 'grade_reading_submission'
  | 'generate_twin_questions'
  | 'grade_writing_submission'
  | 'grade_video_worksheet'
  | 'generate_student_report'
  | 'extract_reading_activities'
  | 'classify_reading_structure'
  | 'match_reading_audio_tracks';

class HttpError extends Error {
  status: number;
  errorCode: string;
  extra?: Record<string, unknown>;
  constructor(
    status: number,
    errorCode: string,
    message: string,
    extra?: Record<string, unknown>
  ) {
    super(message);
    this.status = status;
    this.errorCode = errorCode;
    this.extra = extra;
  }
}

function jsonResponse(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: JSON_HEADERS,
  });
}

function parseProvider(): AiProvider {
  const raw = (Deno.env.get('AI_PROVIDER') ?? 'gemini').trim().toLowerCase();
  if (raw === 'openai' || raw === 'openrouter' || raw === 'gemini') {
    return raw;
  }
  return 'gemini';
}

function resolveProviderConfig(provider: AiProvider): {
  provider: AiProvider;
  model: string;
  apiKey: string;
} {
  const customModel = (Deno.env.get('AI_MODEL') ?? '').trim();
  if (provider === 'openai') {
    const apiKey = (Deno.env.get('OPENAI_API_KEY') ?? '').trim();
    if (!apiKey) {
      throw new HttpError(
        503,
        'AI_PROVIDER_NOT_CONFIGURED',
        'Chưa cấu hình OPENAI_API_KEY trên Supabase Edge Function Secrets.'
      );
    }
    return {
      provider,
      model: customModel || 'gpt-4o-mini',
      apiKey,
    };
  }

  if (provider === 'openrouter') {
    const apiKey = (Deno.env.get('OPENROUTER_API_KEY') ?? '').trim();
    if (!apiKey) {
      throw new HttpError(
        503,
        'AI_PROVIDER_NOT_CONFIGURED',
        'Chưa cấu hình OPENROUTER_API_KEY trên Supabase Edge Function Secrets.'
      );
    }
    return {
      provider,
      model: customModel || 'google/gemini-2.5-flash',
      apiKey,
    };
  }

  const apiKey = (Deno.env.get('GEMINI_API_KEY') ?? '').trim();
  if (!apiKey) {
    throw new HttpError(
      503,
      'AI_PROVIDER_NOT_CONFIGURED',
      'Chưa cấu hình GEMINI_API_KEY trên Supabase Edge Function Secrets.'
    );
  }
  const cleanGeminiModel = customModel.replace(/^models\//i, '');
  return {
    provider: 'gemini',
    model: cleanGeminiModel || 'gemini-2.5-flash',
    apiKey,
  };
}

function getDailyLimit(): number {
  const parsed = Number(Deno.env.get('AI_DAILY_LIMIT') ?? 100);
  if (!Number.isFinite(parsed) || parsed < 1) return 100;
  return Math.min(2000, Math.round(parsed));
}

async function verifyTeacherJwt(req: Request): Promise<{
  teacherId: string;
  supabaseUrl: string;
  serviceRoleKey: string;
}> {
  const supabaseUrl = (Deno.env.get('SUPABASE_URL') ?? '').trim().replace(/\/+$/, '');
  const anonKey = (Deno.env.get('SUPABASE_ANON_KEY') ?? '').trim();
  const serviceRoleKey = (Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '').trim();

  if (!supabaseUrl || (!anonKey && !serviceRoleKey)) {
    throw new HttpError(
      500,
      'SERVER_ENV_MISSING',
      'Thiếu biến môi trường SUPABASE_URL hoặc KEY trong Edge Function.'
    );
  }

  const authHeader = (req.headers.get('authorization') ?? '').trim();
  if (!/^Bearer\s+.+/i.test(authHeader)) {
    throw new HttpError(
      401,
      'UNAUTHORIZED_TEACHER_ACCESS',
      'Chỉ tài khoản Giáo viên đã đăng nhập mới được sử dụng AI Co-Pilot.'
    );
  }

  const authRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
    method: 'GET',
    headers: {
      apikey: anonKey || serviceRoleKey,
      Authorization: authHeader,
    },
    signal: AbortSignal.timeout(8_000),
  });

  if (!authRes.ok) {
    throw new HttpError(
      401,
      'UNAUTHORIZED_TEACHER_ACCESS',
      'Phiên đăng nhập Giáo viên không hợp lệ hoặc đã hết hạn.'
    );
  }

  const user = (await authRes.json()) as { id?: string; role?: string } | null;
  if (!user?.id || user.role !== 'authenticated') {
    throw new HttpError(
      401,
      'UNAUTHORIZED_TEACHER_ACCESS',
      'Không xác định được tài khoản Giáo viên hợp lệ từ JWT.'
    );
  }

  if (serviceRoleKey) {
    const checkUrl = new URL(`${supabaseUrl}/rest/v1/approved_teachers`);
    checkUrl.searchParams.set('select', 'teacher_id');
    checkUrl.searchParams.set('teacher_id', `eq.${user.id}`);
    checkUrl.searchParams.set('limit', '1');
    const approvedRes = await fetch(checkUrl.toString(), {
      method: 'GET',
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
      },
      signal: AbortSignal.timeout(5_000),
    });
    if (approvedRes.ok) {
      const rows = (await approvedRes.json().catch(() => [])) as unknown[];
      if (!Array.isArray(rows) || rows.length === 0) {
        throw new HttpError(
          403,
          'TEACHER_NOT_APPROVED',
          'Tài khoản này chưa được phê duyệt sử dụng AI Co-Pilot.'
        );
      }
    }
  }

  return {
    teacherId: user.id,
    supabaseUrl,
    serviceRoleKey,
  };
}

async function countTodayTeacherUsage(params: {
  supabaseUrl: string;
  serviceRoleKey: string;
  teacherId: string;
}): Promise<number> {
  if (!params.serviceRoleKey) {
    throw new HttpError(
      503,
      'QUOTA_SERVICE_UNAVAILABLE',
      'Thiếu SUPABASE_SERVICE_ROLE_KEY để kiểm soát hạn mức AI an toàn.'
    );
  }
  const now = new Date();
  const utcDayStart = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  ).toISOString();

  try {
    const url = new URL(`${params.supabaseUrl}/rest/v1/ai_usage_logs`);
    url.searchParams.set('select', 'id');
    url.searchParams.set('teacher_id', `eq.${params.teacherId}`);
    url.searchParams.set('status', 'eq.ok');
    url.searchParams.set('created_at', `gte.${utcDayStart}`);

    const res = await fetch(url.toString(), {
      method: 'GET',
      headers: {
        apikey: params.serviceRoleKey,
        Authorization: `Bearer ${params.serviceRoleKey}`,
        Prefer: 'count=exact',
        Range: '0-0',
      },
      signal: AbortSignal.timeout(5_000),
    });

    if (!res.ok) {
      throw new HttpError(
        503,
        'QUOTA_SERVICE_UNAVAILABLE',
        'Không thể kiểm tra hạn mức AI hiện tại. Vui lòng thử lại sau giây lát.'
      );
    }
    const contentRange = res.headers.get('content-range') ?? '';
    const slashIdx = contentRange.lastIndexOf('/');
    if (slashIdx >= 0) {
      const total = Number(contentRange.slice(slashIdx + 1));
      if (Number.isFinite(total)) return Math.max(0, total);
    }
    return 0;
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(
      503,
      'QUOTA_SERVICE_UNAVAILABLE',
      'Không thể kiểm tra hạn mức AI hiện tại. Vui lòng thử lại sau giây lát.'
    );
  }
}

async function insertUsageLogBestEffort(params: {
  supabaseUrl: string;
  serviceRoleKey: string;
  teacherId: string;
  action: AiAction;
  provider: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  latencyMs: number;
  status: 'ok' | 'error' | 'rate_limited';
  errorCode?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  if (!params.serviceRoleKey) return;
  try {
    await fetch(`${params.supabaseUrl}/rest/v1/ai_usage_logs`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: params.serviceRoleKey,
        Authorization: `Bearer ${params.serviceRoleKey}`,
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({
        teacher_id: params.teacherId,
        action: params.action,
        provider: params.provider,
        model: params.model,
        prompt_tokens: Math.max(0, Math.round(params.promptTokens)),
        completion_tokens: Math.max(0, Math.round(params.completionTokens)),
        total_tokens: Math.max(0, Math.round(params.totalTokens)),
        latency_ms: Math.max(0, Math.round(params.latencyMs)),
        status: params.status,
        error_code: params.errorCode ?? null,
        metadata: {
          ...(params.metadata ?? {}),
          ai_coach_action: params.action,
        },
      }),
      signal: AbortSignal.timeout(4_000),
    });
  } catch {
    // Non-blocking audit logging
  }
}

function extractJsonObject(rawText: string): Record<string, unknown> {
  let cleaned = String(rawText ?? '').trim();
  cleaned = cleaned
    .replace(/^```(?:json)?\s*\n?/i, '')
    .replace(/\n?```\s*$/i, '')
    .trim();

  try {
    const parsed = JSON.parse(cleaned) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      const sliced = cleaned.slice(firstBrace, lastBrace + 1);
      const parsed = JSON.parse(sliced) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    }
  }
  throw new HttpError(
    502,
    'AI_INVALID_JSON_RESPONSE',
    'AI trả về dữ liệu không đúng định dạng JSON hợp lệ. Vui lòng thử lại.'
  );
}

interface LlmCompletionResult {
  json: Record<string, unknown>;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  usedModel?: string;
}

type GeminiContentPart =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } };

async function callConfiguredLlm(params: {
  provider: AiProvider;
  model: string;
  apiKey: string;
  systemPrompt: string;
  userPrompt: string;
  userParts?: GeminiContentPart[];
  temperature: number;
  maxOutputTokens: number;
}): Promise<LlmCompletionResult> {
  if (params.provider === 'gemini') {
    const baseModel = params.model.replace(/^models\//i, '');
    const candidateModels = [
      baseModel,
      ...['gemini-2.5-flash', 'gemini-2.5-flash-lite'].filter(
        (m) => m !== baseModel
      ),
    ];

    const geminiParts: GeminiContentPart[] =
      params.userParts && params.userParts.length > 0
        ? params.userParts
        : [{ text: params.userPrompt }];

    let lastMsg = 'Gemini API error';
    for (let i = 0; i < candidateModels.length; i++) {
      const modelId = candidateModels[i];
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        modelId
      )}:generateContent?key=${encodeURIComponent(params.apiKey)}`;

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: params.systemPrompt }],
          },
          contents: [
            {
              role: 'user',
              parts: geminiParts,
            },
          ],
          generationConfig: {
            temperature: params.temperature,
            maxOutputTokens: params.maxOutputTokens,
            responseMimeType: 'application/json',
          },
        }),
        signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
      });

      const rawBody = await res.json().catch(() => null);
      if (!res.ok) {
        const msg =
          (rawBody as { error?: { message?: string } } | null)?.error?.message ||
          `Gemini API HTTP ${res.status}`;
        lastMsg = msg;
        const shouldTryFallback =
          (res.status === 400 || res.status === 404) &&
          /no longer available|not found|deprecated|not supported/i.test(msg);
        if (shouldTryFallback && i < candidateModels.length - 1) {
          continue;
        }
        throw new HttpError(502, 'AI_PROVIDER_ERROR', msg);
      }

      const candidates = (
        rawBody as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          usageMetadata?: {
            promptTokenCount?: number;
            candidatesTokenCount?: number;
            totalTokenCount?: number;
          };
        } | null
      )?.candidates;
      const text =
        candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('\n') ?? '';
      const usage = (
        rawBody as {
          usageMetadata?: {
            promptTokenCount?: number;
            candidatesTokenCount?: number;
            totalTokenCount?: number;
          };
        } | null
      )?.usageMetadata;

      const promptTokens = Number(usage?.promptTokenCount ?? 0);
      const completionTokens = Number(usage?.candidatesTokenCount ?? 0);
      const totalTokens = Number(
        usage?.totalTokenCount ?? promptTokens + completionTokens
      );

      return {
        json: extractJsonObject(text),
        promptTokens,
        completionTokens,
        totalTokens,
        usedModel: modelId,
      };
    }

    throw new HttpError(502, 'AI_PROVIDER_ERROR', lastMsg);
  }

  const endpoint =
    params.provider === 'openrouter'
      ? 'https://openrouter.ai/api/v1/chat/completions'
      : 'https://api.openai.com/v1/chat/completions';

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${params.apiKey}`,
  };
  if (params.provider === 'openrouter') {
    headers['HTTP-Referer'] = 'https://fluencycoach.vercel.app';
    headers['X-Title'] = 'Fluency Coach';
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: params.model,
      temperature: params.temperature,
      max_tokens: params.maxOutputTokens,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: params.systemPrompt },
        { role: 'user', content: params.userPrompt },
      ],
    }),
    signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
  });

  const rawBody = await res.json().catch(() => null);
  if (!res.ok) {
    const msg =
      (rawBody as { error?: { message?: string } } | null)?.error?.message ||
      `${params.provider.toUpperCase()} API HTTP ${res.status}`;
    throw new HttpError(502, 'AI_PROVIDER_ERROR', msg);
  }

  const payload = rawBody as {
    choices?: Array<{ message?: { content?: string } }>;
    usage?: {
      prompt_tokens?: number;
      completion_tokens?: number;
      total_tokens?: number;
    };
  } | null;

  const text = payload?.choices?.[0]?.message?.content ?? '';
  const promptTokens = Number(payload?.usage?.prompt_tokens ?? 0);
  const completionTokens = Number(payload?.usage?.completion_tokens ?? 0);
  const totalTokens = Number(
    payload?.usage?.total_tokens ?? promptTokens + completionTokens
  );

  return {
    json: extractJsonObject(text),
    promptTokens,
    completionTokens,
    totalTokens,
  };
}

function buildGradeReadingPrompts(payload: Record<string, unknown>): {
  systemPrompt: string;
  userPrompt: string;
} {
  const systemPrompt = `Bạn là Trợ lý Chấm bài Tiếng Anh 1-kèm-1 chuyên nghiệp cho giáo viên Việt Nam.
Nhiệm vụ: Tạo bản nháp chấm bài Đọc mở rộng (Extensive Reading) để giáo viên rà soát và duyệt.

PHÂN TẦNG TIÊU CHÍ CHẤM BẮT BUỘC:
1. Với mục kind = "open_ended" (câu tự luận / "Students' own answers" / câu hỏi ý kiến cá nhân):
   - CHẤM THOÁNG THEO Ý HIỂU: Nếu học sinh hiểu đúng ý chính câu hỏi hoặc nêu ý kiến hợp lý gắn với nội dung truyện thì đánh giá "passed" (cho điểm 7–10/10), kể cả còn lỗi nhỏ về thì/mạo từ/chính tả. Chỉ đánh giá "needs_revision" nếu lạc đề hoàn toàn, bỏ trống, hoặc hiểu sai hẳn nội dung chính.
   - Gợi ý viết lại ("suggested_rewrite"): Nếu câu tiếng Anh của học sinh đã rõ nhưng có thể tự nhiên hơn hoặc có lỗi ngữ pháp nhỏ, cung cấp 1 câu tiếng Anh mẫu ngắn gọn để học sinh tham khảo (nếu đã tự nhiên rồi có thể để chuỗi rỗng "").
2. Với mục kind = "remediation_false" hoặc "remediation_missed" (Chế độ Sửa lỗi & Tìm bằng chứng cho câu Chọn nhiều đáp án):
   - CHẤM CHẶT ĐỘ ĐÚNG SỰ THẬT SO VỚI TRUYỆN:
     + Với "remediation_false": Phần sửa thông tin ("studentCorrection") bắt buộc phải đúng sự thật theo nội dung truyện ("passageExcerpt"), VÀ phần trích dẫn ("studentEvidence") phải chứng minh được chi tiết sai đó.
     + Với "remediation_missed": Phần trích dẫn ("studentEvidence") phải thật sự khớp và chứng minh được câu bị bỏ sót là đúng trong truyện.
   - Nếu sửa sai sự thật, đoán mò hoặc trích dẫn không chứng minh được câu đó → đánh giá "needs_revision" và chỉ rõ chi tiết đúng trong truyện bằng tiếng Việt.

GIỌNG ĐIỆU & ĐỊNH DẠNG PHẢN HỒI:
- Toàn bộ nhận xét ("comment", "activity_feedback", "overall_feedback") viết bằng **tiếng Việt ngắn gọn (1–3 câu)**, giọng **khích lệ 1-kèm-1**, cụ thể, không sáo rỗng.
- Trả về DUY NHẤT 1 JSON object đúng cấu trúc sau:
{
  "overall_feedback": "Nhận xét tổng kết ngắn gọn 1–3 câu bằng tiếng Việt cho cả bài",
  "activities": [
    {
      "activity_id": "khớp chính xác activityId đầu vào",
      "verdict": "passed" | "needs_revision",
      "score": số nguyên từ 0 đến max_score,
      "max_score": 10,
      "activity_feedback": "Nhận xét tổng cho bài tập này (1–2 câu tiếng Việt)",
      "item_feedbacks": [
        {
          "item_key": "khớp chính xác itemKey đầu vào",
          "verdict": "passed" | "needs_revision",
          "comment": "Nhận xét 1–2 câu tiếng Việt cho câu/mục này",
          "suggested_rewrite": "Câu tiếng Anh sửa gọn (hoặc rỗng nếu không cần)"
        }
      ]
    }
  ]
}`;

  const compactInput = {
    bookTitle: String(payload.bookTitle ?? ''),
    sectionTitle: String(payload.sectionTitle ?? ''),
    studentName: String(payload.studentName ?? 'Học sinh'),
    passageExcerpt: String(payload.passageExcerpt ?? '').slice(0, 6000),
    items: Array.isArray(payload.items) ? payload.items.slice(0, 40) : [],
  };

  return {
    systemPrompt,
    userPrompt: `Hãy chấm nháp dữ liệu bài đọc mở rộng dưới đây theo đúng JSON schema đã quy định:\n\n${JSON.stringify(
      compactInput,
      null,
      2
    )}`,
  };
}

function buildGenerateTwinPrompts(payload: Record<string, unknown>): {
  systemPrompt: string;
  userPrompt: string;
} {
  const part = Number(payload.part ?? 5);
  const twinCount = Number(payload.twinCount ?? 3) === 2 ? 2 : 3;
  const skillTag = String(payload.skillTag ?? 'p56_word_form');
  const skillTagLabel = String(payload.skillTagLabel ?? skillTag);
  const skillTagHint = String(payload.skillTagHint ?? '');
  const studentName = String(payload.studentName ?? '');
  const sourceErrors = Array.isArray(payload.sourceErrors)
    ? payload.sourceErrors.slice(0, 3)
    : [];

  const systemPrompt = `Bạn là chuyên gia khảo thí TOEIC chuẩn ETS, chuyên thiết kế câu hỏi "Song sinh" (Twin Questions) cho hệ thống Transfer-Verified Mastery Tầng 3.

YÊU CẦU KỸ THUẬT BẮT BUỘC:
1. Tạo ĐÚNG ${twinCount} câu hỏi TOEIC Part ${part} MỚI 100% (*unseen*) nhắm chính xác vào nhãn kỹ năng "${skillTag}" (${skillTagLabel}${
    skillTagHint ? ` — ${skillTagHint}` : ''
  })${studentName ? ` cho học viên ${studentName}` : ''}.
2. Thay đổi HOÀN TOÀN ngữ cảnh, chủ đề, tên riêng, con số và từ vựng bề mặt so với câu mẫu gốc để học viên không thể học thuộc lòng.
3. Giữ nguyên ĐÚNG cơ chế bẫy ngữ pháp / từ loại / suy luận của "${skillTag}" ở câu đúng và các phương án nhiễu.
4. Part 2 chỉ dùng 3 phương án A, B, C (options.D để chuỗi rỗng ""); các Part khác đủ 4 phương án A, B, C, D rõ nghĩa, không trùng lặp.
5. Nếu Part 6 hoặc Part 7, mỗi câu phải có "passage_text" tiếng Anh ngắn hoàn toàn mới (email/thông báo/đoạn văn 45–90 từ) và "evidence_sentence" trích đúng câu chứa đáp án trong passage_text. Nếu Part 1–4, thêm "audio_script" tiếng Anh chuẩn ETS.
6. Phân bổ "correct_option" tự nhiên (không dồn toàn bộ vào A).
7. "explanation" viết bằng **tiếng Việt ngắn gọn, sắc nét (2–3 câu)** nêu rõ quy tắc đúng và bẫy của các đáp án sai.

Trả về DUY NHẤT 1 JSON object đúng cấu trúc:
{
  "questions": [
    {
      "part": ${part},
      "source_label": "TWIN · P${part} · ${skillTag}",
      "passage_text": null,
      "audio_script": null,
      "question_text": "...",
      "options": { "A": "...", "B": "...", "C": "...", "D": "..." },
      "correct_option": "B",
      "explanation": "...",
      "evidence_sentence": null
    }
  ]
}`;

  return {
    systemPrompt,
    userPrompt: `Các câu mẫu gốc học sinh từng làm sai (chỉ tham chiếu cấu trúc bẫy, KHÔNG chép lại ngữ cảnh):\n\n${JSON.stringify(
      sourceErrors,
      null,
      2
    )}`,
  };
}

function stripBase64ForPrompt(raw: string): string {
  return String(raw ?? '')
    .replace(/!\[([^\]]*)\]\(data:image\/[a-zA-Z0-9.+-]+;base64,[^)]+\)/gi, '[$1]')
    .replace(/data:image\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=\s]+/gi, '[image-omitted]')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function buildExtractReadingActivitiesPrompts(payload: Record<string, unknown>): {
  systemPrompt: string;
  userPrompt: string;
} {
  const bookTitle = String(payload.bookTitle ?? 'Graded Reader');
  const sectionTitle = String(payload.sectionTitle ?? '');
  const sectionCategory = String(payload.sectionCategory ?? 'chapter_check');
  const customHint = String(payload.customHint ?? '').trim();
  const sectionMarkdown = stripBase64ForPrompt(String(payload.sectionMarkdown ?? '')).slice(
    0,
    18000
  );
  const storyContextExcerpt = stripBase64ForPrompt(
    String(payload.storyContextExcerpt ?? '')
  ).slice(0, 4000);

  const systemPrompt = `Bạn là chuyên gia biên soạn sách Graded Readers & bài tập B1 Preliminary (Cambridge / Dominoes / Oxford Bookworms).
Nhiệm vụ: Đọc nội dung Markdown của một chương/mục trong sách "${bookTitle}" (${sectionTitle}, category="${sectionCategory}"), bóc tách TOÀN BỘ các bài tập / hoạt động (Before you read, Think, Chapter Check, Vocabulary, Grammar, Discussion, Writing/Project) thành JSON chuẩn hóa và gợi ý đáp án tham khảo.

QUY TẮC BÓC TÁCH BẮT BUỘC:
1. Chọn đúng "activity_type" từ danh sách sau:
   - "multiple_choice": Trắc nghiệm chọn 1 đáp án (A/B/C/D, thường dùng cho Comprehension Check). payload={ "items": [{ "id": "1", "prompt": "Where did Robin live?", "options": [{ "id": "a", "text": "In London" }, { "id": "b", "text": "In Sherwood Forest" }, { "id": "c", "text": "In York" }] }] }, answer_key={ "1": "b" }. TUYỆT ĐỐI KHÔNG xếp bài trắc nghiệm A/B/C/D vào "matching" hoặc "short_answer"!
   - "true_false": Bài đúng/sai. payload={ "items": [{ "id": "1", "text": "..." }] }, answer_key={ "1": true, "2": false }.
   - "multi_select": Tick nhiều câu đúng ("Choose the 4 true sentences"). payload={ "max_select": 4, "items": [{ "id": "1", "text": "...", "evidence": "trích câu gốc nếu có" }] }, answer_key=["1","3","4","6"].
   - "fill_word_bank": Điền từ (có word bank hoặc Open Cloze gõ từ). payload={ "variant": "sentence_list"|"replace_underlined"|"cloze_passage", "reusable": false, "word_bank": ["..."], "items": [{ "id": "1", "text": "Câu có _____" }] } (nếu cloze_passage dùng "passage" có {{1}}, {{2}} và "blank_ids":["1","2"]). answer_key={ "1": "didn't | did not" } (hỗ trợ biến thể bằng dấu | cho Open Cloze).
   - "ordering": Sắp xếp sự kiện ("Put sentences a-f in order"). payload={ "items": [{ "id": "a", "label": "a", "text": "..." }] }, answer_key=["c","a","b"].
   - "matching": Nối cột A-B ("Match the sentence halves"). payload={ "left_items": [{ "id": "1", "text": "..." }], "right_items": [{ "id": "a", "text": "..." }] }, answer_key={ "1": "c" }.
   - "inline_choice": Chọn 1 trong 2 từ trong câu ("Choose the correct words"). payload={ "items": [{ "id": "1", "template": "He was a {{rich|poor}} man.", "options": ["rich", "poor"] }] }, answer_key={ "1": "poor" }.
   - "short_answer": Câu hỏi mở, Think, Thảo luận, hoặc Sắp xếp từ thành câu B1 ("Word Unscramble"). Lưu ý: nếu là bài sắp xếp từ có dấu "/", hãy GIỮ NGUYÊN dấu "/" trong "prompt" (ví dụ: "1. Robin / did / Why / go / ?") để hệ thống render thẻ từ chạm ghép! Với câu hỏi mở/Think/Students' own answers, đặt "grading_mode": "manual", "answer_key": null và điền "sample_answer" gợi ý ngắn gọn.
   - "writing_project": Đề viết đoạn văn/bài viết mở rộng. payload={ "prompt_hint": "..." }, grading_mode="manual", answer_key=null.
2. ID các items dùng chuỗi số hoặc chữ ngắn ("1", "2", "a", "b") khớp 100% với keys trong "answer_key".
3. Chỉ điền "answer_key" khi bạn chắc chắn hoặc suy ra được rõ ràng từ ngữ cảnh bài đọc; nếu bài là câu hỏi mở không có đáp án cố định, đặt "grading_mode": "manual" và "answer_key": null.
4. Thêm "item_explanations" ngắn gọn (tiếng Việt hoặc trích dẫn tiếng Anh) nếu có cơ sở rõ ràng trong truyện.

Trả về DUY NHẤT 1 JSON object đúng schema:
{
  "summary_note": "Tóm tắt 1 câu số bài tập & dạng bài đã tách được",
  "activities": [
    {
      "title": "Tên bài tập (VD: Chapter Check • Ex 1)",
      "instruction": "Đề lệnh tiếng Anh gốc",
      "activity_type": "true_false",
      "grading_mode": "auto",
      "payload": {},
      "answer_key": {},
      "item_explanations": {}
    }
  ]
}`;

  return {
    systemPrompt,
    userPrompt: JSON.stringify(
      {
        bookTitle,
        sectionTitle,
        sectionCategory,
        customHint: customHint || undefined,
        storyContextExcerpt: storyContextExcerpt || undefined,
        sectionMarkdown,
      },
      null,
      2
    ),
  };
}

function buildClassifyReadingStructurePrompts(payload: Record<string, unknown>): {
  systemPrompt: string;
  userPrompt: string;
} {
  const bookTitle = String(payload.bookTitle ?? 'Sách Đọc mở rộng').slice(0, 200);
  const rawSections = Array.isArray(payload.sections) ? payload.sections.slice(0, 60) : [];
  const compactSections = rawSections.map((item) => {
    const obj = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
    return {
      tempId: String(obj.tempId ?? ''),
      title: String(obj.title ?? '').slice(0, 140),
      wordCount: Math.max(0, Math.round(Number(obj.wordCount ?? 0) || 0)),
      excerpt: stripBase64ForPrompt(String(obj.excerpt ?? '')).slice(0, 280),
    };
  });

  const systemPrompt = `Bạn là chuyên gia phân tích cấu trúc sách Graded Readers tiếng Anh (Oxford Bookworms, Dominoes, Penguin Readers, Black Cat, Cambridge English Readers).
Nhiệm vụ: Kiểm tra danh sách các mục (section) trích xuất từ file Markdown/ZIP của sách "${bookTitle}" và phân loại từng mục vào ĐÚNG 1 trong 4 vai trò sư phạm sau:

1. "metadata_skip": Trang bìa, bản quyền (Copyright, ISBN, All rights reserved, Printed in), thông tin nhà xuất bản (Oxford University Press, Penguin, Pearson...), Mục lục (Contents), Credits, Series list, Audio tracks, VÀ tiểu sử / thông tin về tác giả (About the author, The Author, Biography, Về tác giả). Những mục này KHÔNG chứa bài tập và KHÔNG cần nhập cho học sinh.
2. "read_only_reference": Phần đọc tham khảo đầu/cuối sách không có bài tập cho học sinh: Book brief / Tóm tắt truyện, People in the story / Characters, Introduction, Bản đồ (Map), Dòng thời gian (Timeline), Ngữ pháp tóm tắt, Glossary / Word list thuần giải nghĩa từ vựng.
3. "story_chapter": Các chương truyện chính để đọc hiểu (Chapter 1..N, Prologue, Epilogue, Part 1..N) VÀ các bài đọc kiến thức nền / lịch sử / văn hóa (Dossier / Background như "Medieval Times in England", "Feudalism in England", "Robin Hood Country", "Focus on ...") — tuyệt đối KHÔNG xếp các mục Dossier/lịch sử/văn hóa này vào "read_only_reference".
4. "exercise_block": Khối bài tập thực sự dành cho học sinh làm bài (Before Reading, Think Ahead, Beyond the Story, Chapter Check, While Reading, After Reading, Activities, Exercises, Focus on Vocabulary/Language, Test Yourself, Projects).

LƯU Ý ĐẶC BIỆT: Tuyệt đối KHÔNG phân loại nhầm mục lục, tiểu sử tác giả, năm sinh tác giả, danh sách ISBN hoặc thông tin nhà xuất bản thành "exercise_block" dù trong văn bản có đánh số thứ tự (1., 2., năm xuất bản).

Trả về DUY NHẤT 1 JSON object:
{
  "items": [
    {
      "tempId": "giữ nguyên tempId đầu vào",
      "intent": "metadata_skip" | "read_only_reference" | "story_chapter" | "exercise_block",
      "reason": "Giải thích rất ngắn <= 10 từ tiếng Việt"
    }
  ]
}`;

  return {
    systemPrompt,
    userPrompt: JSON.stringify(
      {
        bookTitle,
        sections: compactSections,
      },
      null,
      2
    ),
  };
}

function isBlockedPrivateAudioHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.includes(':') ||
    host.includes('[') ||
    host.includes(']')
  ) {
    return true;
  }
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    return true; // Reject raw IPv4 literals for SSRF protection
  }
  return false;
}

const ALLOWED_EXTERNAL_AUDIO_HOSTS = [
  'github.com',
  'githubusercontent.com',
  'supabase.co',
  'supabase.in',
  'drive.google.com',
  'drive.usercontent.google.com',
  'dl.dropboxusercontent.com',
  'upload.wikimedia.org',
];

function isAllowedExternalAudioHost(hostname: string): boolean {
  const clean = hostname.toLowerCase().replace(/\.$/, '');
  return ALLOWED_EXTERNAL_AUDIO_HOSTS.some(
    (domain) => clean === domain || clean.endsWith(`.${domain}`)
  );
}

function validateSafeExternalAudioUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(String(rawUrl ?? '').trim());
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    if (parsed.port && parsed.port !== '443') return null;
    if (isBlockedPrivateAudioHost(parsed.hostname)) return null;
    if (!isAllowedExternalAudioHost(parsed.hostname)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function inferAudioMimeType(url: string, contentType: string | null): string {
  const ct = String(contentType ?? '').split(';')[0].trim().toLowerCase();
  if (ct === 'audio/mpeg' || ct === 'audio/mp3') return 'audio/mp3';
  if (ct === 'audio/mp4' || ct === 'audio/x-m4a' || ct === 'audio/aac') return 'audio/mp4';
  if (ct === 'audio/wav' || ct === 'audio/x-wav' || ct === 'audio/wave') return 'audio/wav';
  if (ct === 'audio/ogg' || ct === 'application/ogg') return 'audio/ogg';
  if (ct === 'audio/webm') return 'audio/webm';

  const clean = url.split('?')[0].toLowerCase();
  if (clean.endsWith('.m4a') || clean.endsWith('.aac')) return 'audio/mp4';
  if (clean.endsWith('.wav')) return 'audio/wav';
  if (clean.endsWith('.ogg')) return 'audio/ogg';
  if (clean.endsWith('.webm')) return 'audio/webm';
  return 'audio/mp3';
}

function uint8ArrayToBase64Chunked(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x2000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function readUpToBytesFromResponse(
  res: Response,
  maxBytes: number
): Promise<Uint8Array> {
  if (!res.body) {
    const ab = await res.arrayBuffer();
    return new Uint8Array(ab.slice(0, maxBytes));
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let collected = 0;
  try {
    while (collected < maxBytes) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      const needed = Math.min(value.byteLength, maxBytes - collected);
      chunks.push(needed === value.byteLength ? value : value.subarray(0, needed));
      collected += needed;
      if (collected >= maxBytes) {
        await reader.cancel().catch(() => undefined);
        break;
      }
    }
  } finally {
    reader.releaseLock();
  }
  const out = new Uint8Array(collected);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

async function fetchSafeAudioRange(
  rawUrl: string,
  rangeHeader: string
): Promise<{ res: Response; finalUrl: string } | null> {
  let current = validateSafeExternalAudioUrl(rawUrl)?.toString() ?? null;
  if (!current) return null;

  for (let hop = 0; hop < 5; hop += 1) {
    const res = await fetch(current, {
      method: 'GET',
      redirect: 'manual',
      headers: {
        Range: rangeHeader,
        'User-Agent': 'TOEIC-1on1-Audio-Analyzer/1.0',
      },
      signal: AbortSignal.timeout(8_000),
    });

    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const loc = res.headers.get('location');
      await res.body?.cancel().catch(() => undefined);
      if (!loc) return null;
      const resolved = new URL(loc, current).toString();
      const validated = validateSafeExternalAudioUrl(resolved);
      if (!validated) return null;
      current = validated.toString();
      continue;
    }

    if (!res.ok && res.status !== 206) {
      await res.body?.cancel().catch(() => undefined);
      return null;
    }
    return { res, finalUrl: current };
  }
  return null;
}

function parseId3v2TagByteLength(bytes: Uint8Array): number {
  if (
    bytes.byteLength >= 10 &&
    bytes[0] === 0x49 && // 'I'
    bytes[1] === 0x44 && // 'D'
    bytes[2] === 0x33 // '3'
  ) {
    const size =
      ((bytes[6] & 0x7f) << 21) |
      ((bytes[7] & 0x7f) << 14) |
      ((bytes[8] & 0x7f) << 7) |
      (bytes[9] & 0x7f);
    return size + 10;
  }
  return 0;
}

async function fetchFirst10SecondsAudioClip(
  rawUrl: string
): Promise<{ mimeType: string; data: string } | null> {
  try {
    const AUDIO_SLICE_BYTES = 220_000; // ~10-14 seconds of 128-160 kbps MP3
    const first = await fetchSafeAudioRange(rawUrl, `bytes=0-${AUDIO_SLICE_BYTES - 1}`);
    if (!first) return null;

    const mimeType = inferAudioMimeType(
      first.finalUrl,
      first.res.headers.get('content-type')
    );
    const firstBytes = await readUpToBytesFromResponse(first.res, AUDIO_SLICE_BYTES);
    if (firstBytes.byteLength < 1024) return null;

    const id3Length = parseId3v2TagByteLength(firstBytes);
    // If large embedded album-art ID3v2 tag covers the first slice, fetch actual audio frames right after id3Length
    if (id3Length > 8_192 && id3Length < 12 * 1024 * 1024 && mimeType === 'audio/mp3') {
      const audioRes = await fetchSafeAudioRange(
        first.finalUrl,
        `bytes=${id3Length}-${id3Length + AUDIO_SLICE_BYTES - 1}`
      );
      if (audioRes) {
        const audioBytes = await readUpToBytesFromResponse(
          audioRes.res,
          AUDIO_SLICE_BYTES
        );
        if (audioBytes.byteLength >= 1024) {
          return {
            mimeType,
            data: uint8ArrayToBase64Chunked(audioBytes),
          };
        }
      }
    }

    const usable =
      id3Length > 0 && id3Length + 1024 < firstBytes.byteLength && mimeType === 'audio/mp3'
        ? firstBytes.subarray(id3Length)
        : firstBytes;

    return {
      mimeType,
      data: uint8ArrayToBase64Chunked(usable),
    };
  } catch {
    return null;
  }
}

async function buildMatchReadingAudioPrompts(
  payload: Record<string, unknown>,
  provider: AiProvider
): Promise<{
  systemPrompt: string;
  userPrompt: string;
  userParts?: GeminiContentPart[];
}> {
  const bookTitle = String(payload.bookTitle ?? 'Graded Reader').slice(0, 180);
  const totalTrackCount = Math.max(
    0,
    Math.round(Number(payload.totalTrackCount ?? 0) || 0)
  );
  const storyChapterCount = Math.max(
    0,
    Math.round(Number(payload.storyChapterCount ?? 0) || 0)
  );
  const skipExtraIntroFile = payload.skipExtraIntroFile !== false;

  const rawSections = Array.isArray(payload.sections) ? payload.sections.slice(0, 60) : [];
  const compactSections = rawSections.map((item) => {
    const obj = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
    return {
      id: String(obj.id ?? ''),
      title: String(obj.title ?? '').slice(0, 140),
      sortOrder: Math.max(0, Math.round(Number(obj.sortOrder ?? 0) || 0)),
      isStoryChapter: Boolean(obj.isStoryChapter),
      excerpt: stripBase64ForPrompt(String(obj.excerpt ?? '')).slice(0, 260),
      alreadyMatchedAudioName: obj.alreadyMatchedAudioName
        ? String(obj.alreadyMatchedAudioName).slice(0, 140)
        : undefined,
    };
  });

  const rawActs = Array.isArray(payload.activities) ? payload.activities.slice(0, 40) : [];
  const compactActivities = rawActs.map((item) => {
    const obj = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
    return {
      id: String(obj.id ?? ''),
      sectionId: String(obj.sectionId ?? ''),
      title: String(obj.title ?? '').slice(0, 120),
      instruction: String(obj.instruction ?? '').slice(0, 200),
      alreadyMatchedAudioName: obj.alreadyMatchedAudioName
        ? String(obj.alreadyMatchedAudioName).slice(0, 140)
        : undefined,
    };
  });

  const manualAnchorsSummary = Array.isArray(payload.manualAnchorsSummary)
    ? payload.manualAnchorsSummary.slice(0, 20).map((s) => String(s).slice(0, 180))
    : [];

  const rawTracks = Array.isArray(payload.tracks) ? payload.tracks.slice(0, 8) : [];
  const trackEntries = rawTracks.map((item, idx) => {
    const obj = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
    return {
      trackIndex: Number.isFinite(Number(obj.trackIndex)) ? Number(obj.trackIndex) : idx,
      name: String(obj.name ?? `track-${idx + 1}.mp3`).slice(0, 160),
      url: String(obj.url ?? '').slice(0, 1000),
    };
  });

  // Fetch 10-second clips in parallel (max 4 concurrent) ONLY for Gemini multimodal audio analysis
  const clips: Array<{ mimeType: string; data: string } | null> = new Array(
    trackEntries.length
  ).fill(null);

  if (provider === 'gemini') {
    for (let start = 0; start < trackEntries.length; start += 4) {
      const slice = trackEntries.slice(start, start + 4);
      const fetched = await Promise.all(
        slice.map((t) => fetchFirst10SecondsAudioClip(t.url))
      );
      fetched.forEach((clip, offset) => {
        clips[start + offset] = clip;
      });
    }
  }

  const systemPrompt = `Bạn là trợ lý biên tập Sách Đọc Mở Rộng (Graded Readers / Audiobook).
Nhiệm vụ: Nghe 10 giây đầu tiên của từng file MP3 đính kèm (kết hợp quy tắc đặt tên file & đối chiếu số lượng chương truyện vs số file audio) để xác định chính xác từng track khớp với mục nào của sách "${bookTitle}".

QUY TẮC SUY LUẬN BẮT BUỘC:
1. Nghe lời đọc ~10 giây đầu của từng track và tóm tắt nguyên văn những chữ nghe được vào "transcriptSnippet" (tiếng Anh ngắn 1 câu, nếu không tải được audio ghi "").
2. So khớp lời đọc / tên file với danh sách "sections" (dựa vào tiêu đề chương & "excerpt" đoạn mở đầu) và "activities" (nếu lời đọc là đề bài tập Listening / Comprehension / Look at the picture / Tour guide...).
3. Quy tắc ĐẶC BIỆT về số lượng file audio (${totalTrackCount}) vs số chương truyện chính (${storyChapterCount}) & MỎ NEO THỦ CÔNG:
   - Nếu mục nào đã có trường "alreadyMatchedAudioName" (do giáo viên gắn thủ công trước): TUYỆT ĐỐI KHÔNG gán track vào mục đã có audio đó; hãy dùng tên file/thứ tự của các mỏ neo này (như phần mở đầu, quy ước đánh số track) để suy đoán chính xác các mục CÒN TRỐNG!
   - Nếu repo chứa nhiều quyển sách, chỉ chọn những track thực sự thuộc sách "${bookTitle}" (trùng ngữ cảnh / câu chuyện / giọng đọc mở đầu), bỏ qua track của sách khác ("unmatched").
   - Nếu audio nhiều hơn số chương truyện (đặc biệt N+1 hoặc track 1 là lời giới thiệu tên sách / tác giả / nhà xuất bản / "This is the story of..." / "Book brief"): đánh dấu track mở đầu này là "intro_skip" (nếu skipExtraIntroFile=${skipExtraIntroFile} hoặc không phải Chapter 1) để không gắn lệch toàn bộ Chapter 1..N sang Chapter 2..N+1!
   - Nếu nghe thấy "Chapter One / Chapter 1..." hoặc lời dẫn trùng khớp với văn bản Chapter N -> gán "targetType": "section" và "targetId" = ID của đúng Chapter N đó.
   - Nếu nghe thấy bài tập nghe -> gán "targetType": "activity" và "targetId" = ID bài tập nghe khớp nhất.
   - Tuyệt đối giữ nguyên "trackIndex" đầu vào và "targetId" là ID chính xác trong danh sách ("S1", "A1"...).

Trả về DUY NHẤT 1 JSON object:
{
  "matches": [
    {
      "trackIndex": 0,
      "transcriptSnippet": "Chapter One. How Robin Became an Outlaw...",
      "targetType": "section" | "activity" | "intro_skip" | "unmatched",
      "targetId": "S3",
      "confidence": 0.96,
      "reason": "Giải thích rất ngắn <= 14 từ tiếng Việt"
    }
  ]
}`;

  const metadataBlock = {
    bookTitle,
    totalTrackCount,
    storyChapterCount,
    skipExtraIntroFile,
    manualAnchorsSummary:
      manualAnchorsSummary.length > 0 ? manualAnchorsSummary : undefined,
    sections: compactSections,
    activities: compactActivities,
    tracks: trackEntries.map((t, i) => ({
      trackIndex: t.trackIndex,
      name: t.name,
      hasAudioClipAttached: Boolean(clips[i]),
    })),
  };

  const userPromptText = `Dữ liệu cấu trúc sách & danh sách track cần phân tích:\n\n${JSON.stringify(
    metadataBlock,
    null,
    2
  )}`;

  if (provider !== 'gemini') {
    return { systemPrompt, userPrompt: userPromptText };
  }

  const parts: GeminiContentPart[] = [{ text: userPromptText }];
  trackEntries.forEach((t, i) => {
    const clip = clips[i];
    if (clip) {
      parts.push({
        text: `\n[Audio 10 giây đầu của Track trackIndex=${t.trackIndex}, file="${t.name}"]:`,
      });
      parts.push({
        inlineData: {
          mimeType: clip.mimeType,
          data: clip.data,
        },
      });
    }
  });

  return {
    systemPrompt,
    userPrompt: userPromptText,
    userParts: parts,
  };
}

// ----------------------------------------------------------------------------
// Server-Side GitHub Repo/Release Audio Scanner (Bypasses Client API 403/60-hr)
// ----------------------------------------------------------------------------

const GH_AUDIO_EXT_RE = /\.(mp3|wav|m4a|ogg|aac|webm)$/i;
const GH_SLUG_RE = /^[A-Za-z0-9_.-]{1,100}$/;
const GH_WEB_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

interface GhAudioPoolItem {
  name: string;
  downloadUrl: string;
  sizeBytes: number;
  groupLabel: string;
  sourceKind: 'repo_tree' | 'release';
  repoPath?: string;
}

function ghDeriveGroupLabel(repoPath: string): string {
  const parts = repoPath.split('/').filter(Boolean);
  if (parts.length <= 1) return 'Thư mục gốc';
  const dirParts = parts.slice(0, -1);
  const meaningful =
    dirParts.length >= 2 &&
    /^(?:audio|audios|mp3|media|books|stories|tracks|files)$/i.test(dirParts[0])
      ? dirParts.slice(1)
      : dirParts;
  return meaningful.join('/') || dirParts[dirParts.length - 1] || 'Thư mục gốc';
}

function ghEncodePath(repoPath: string): string {
  return repoPath
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
}

function parseGhInputServer(raw: string): {
  owner: string;
  repo: string;
  kind: 'single_release' | 'all_releases' | 'repo_and_releases' | 'repo_tree';
  tag: string | null;
  branch: string | null;
  subpath: string;
} | null {
  const s = String(raw ?? '').trim().replace(/\/+$/, '');
  if (!s) return null;
  const shortMatch = s.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/);
  if (shortMatch && GH_SLUG_RE.test(shortMatch[1]) && GH_SLUG_RE.test(shortMatch[2])) {
    return {
      owner: shortMatch[1],
      repo: shortMatch[2],
      kind: 'repo_and_releases',
      tag: null,
      branch: null,
      subpath: '',
    };
  }
  try {
    const u = new URL(s);
    if (u.hostname !== 'github.com' && u.hostname !== 'www.github.com') return null;
    const parts = u.pathname.split('/').filter(Boolean);
    if (parts.length < 2) return null;
    const owner = parts[0];
    const repo = parts[1].replace(/\.git$/, '');
    if (!GH_SLUG_RE.test(owner) || !GH_SLUG_RE.test(repo)) return null;

    if (parts[2] === 'releases') {
      if ((parts[3] === 'tag' || parts[3] === 'download') && parts[4]) {
        return {
          owner,
          repo,
          kind: 'single_release',
          tag: decodeURIComponent(parts[4]),
          branch: null,
          subpath: '',
        };
      }
      if (parts[3] === 'latest') {
        return { owner, repo, kind: 'single_release', tag: null, branch: null, subpath: '' };
      }
      return { owner, repo, kind: 'all_releases', tag: null, branch: null, subpath: '' };
    }
    if (parts[2] === 'tree' && parts[3]) {
      return {
        owner,
        repo,
        kind: 'repo_tree',
        tag: null,
        branch: decodeURIComponent(parts[3]),
        subpath: parts.slice(4).map((p) => decodeURIComponent(p)).join('/'),
      };
    }
    return { owner, repo, kind: 'repo_and_releases', tag: null, branch: null, subpath: '' };
  } catch {
    return null;
  }
}

async function fetchGhHtmlText(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        'User-Agent': GH_WEB_UA,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
      signal: AbortSignal.timeout(7_000),
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function scrapeGitHubReleasesViaWeb(
  owner: string,
  repo: string,
  specificTag: string | null
): Promise<GhAudioPoolItem[]> {
  const safeOwner = escapeRegExp(owner);
  const safeRepo = escapeRegExp(repo);
  const tagsToFetch: string[] = [];
  if (specificTag) {
    tagsToFetch.push(specificTag);
  } else {
    const relPageHtml = await fetchGhHtmlText(
      `https://github.com/${owner}/${repo}/releases`
    );
    if (relPageHtml) {
      const seen = new Set<string>();
      const re = new RegExp(
        `/${safeOwner}/${safeRepo}/releases/(?:tag|expanded_assets)/([^"'?#<>\\s]+)`,
        'gi'
      );
      let m: RegExpExecArray | null;
      while ((m = re.exec(relPageHtml)) !== null) {
        const t = decodeURIComponent(m[1]).trim();
        if (t && !seen.has(t)) {
          seen.add(t);
          tagsToFetch.push(t);
          if (tagsToFetch.length >= 40) break;
        }
      }
    }
  }

  const items: GhAudioPoolItem[] = [];
  const seenUrls = new Set<string>();
  const dlRe = new RegExp(
    `href="(/${safeOwner}/${safeRepo}/releases/download/([^/"?#]+)/([^"?#<]+))"`,
    'gi'
  );

  for (let i = 0; i < tagsToFetch.length; i += 8) {
    const batch = tagsToFetch.slice(i, i + 8);
    const pages = await Promise.all(
      batch.map(async (tag) => ({
        tag,
        html: await fetchGhHtmlText(
          `https://github.com/${owner}/${repo}/releases/expanded_assets/${encodeURIComponent(tag)}`
        ),
      }))
    );
    for (const { tag, html } of pages) {
      if (!html) continue;
      dlRe.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = dlRe.exec(html)) !== null) {
        const hrefPath = m[1];
        const fileName = decodeURIComponent(m[3]);
        if (!GH_AUDIO_EXT_RE.test(fileName)) continue;
        const fullUrl = `https://github.com${hrefPath}`;
        if (seenUrls.has(fullUrl)) continue;
        seenUrls.add(fullUrl);
        items.push({
          name: fileName,
          downloadUrl: fullUrl,
          sizeBytes: 0,
          groupLabel: `Release: ${tag}`,
          sourceKind: 'release',
        });
      }
    }
  }
  return items;
}

function parseEmbeddedTreeItems(
  html: string
): { branch: string | null; items: Array<{ name: string; path: string; contentType: string }> } {
  const scriptRe =
    /<script[^>]*data-target="(?:react-app\.embeddedData|react-partial\.embeddedData)"[^>]*>([\s\S]*?)<\/script>/gi;
  let branch: string | null = null;
  let items: Array<{ name: string; path: string; contentType: string }> = [];
  let match: RegExpExecArray | null;

  while ((match = scriptRe.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(match[1]) as {
        payload?: {
          codeViewTreeRoute?: {
            refInfo?: { name?: string };
            tree?: { items?: Array<{ name?: string; path?: string; contentType?: string }> };
          };
          tree?: { items?: Array<{ name?: string; path?: string; contentType?: string }> };
          refInfo?: { name?: string };
        };
        props?: {
          initialPayload?: {
            refInfo?: { name?: string };
            tree?: { items?: Array<{ name?: string; path?: string; contentType?: string }> };
            overview?: { defaultBranch?: string };
            codeViewTreeRoute?: {
              refInfo?: { name?: string };
              tree?: { items?: Array<{ name?: string; path?: string; contentType?: string }> };
            };
          };
        };
      };
      const route =
        parsed?.payload?.codeViewTreeRoute ??
        parsed?.props?.initialPayload?.codeViewTreeRoute;
      const candidateBranch =
        route?.refInfo?.name?.trim() ||
        parsed?.payload?.refInfo?.name?.trim() ||
        parsed?.props?.initialPayload?.refInfo?.name?.trim() ||
        parsed?.props?.initialPayload?.overview?.defaultBranch?.trim() ||
        null;
      if (candidateBranch && !branch) branch = candidateBranch;

      const rawItems =
        route?.tree?.items ??
        parsed?.payload?.tree?.items ??
        parsed?.props?.initialPayload?.tree?.items ??
        [];
      if (Array.isArray(rawItems) && rawItems.length > items.length) {
        items = rawItems
          .filter((it) => it && typeof it.path === 'string' && typeof it.contentType === 'string')
          .map((it) => ({
            name: String(it.name ?? ''),
            path: String(it.path ?? ''),
            contentType: String(it.contentType ?? ''),
          }));
      }
    } catch {
      // ignore malformed script JSON and keep scanning
    }
  }
  return { branch, items };
}

async function scrapeGitHubRepoTreeViaWeb(
  owner: string,
  repo: string,
  preferredBranch: string | null,
  subpath: string
): Promise<GhAudioPoolItem[]> {
  const safeOwner = escapeRegExp(owner);
  const safeRepo = escapeRegExp(repo);
  let branch = preferredBranch;
  const cleanSub = subpath.replace(/^\/+|\/+$/g, '');
  const seedUrl = branch
    ? cleanSub
      ? `https://github.com/${owner}/${repo}/tree/${encodeURIComponent(branch)}/${ghEncodePath(cleanSub)}`
      : `https://github.com/${owner}/${repo}/tree/${encodeURIComponent(branch)}`
    : `https://github.com/${owner}/${repo}`;

  const rootHtml = await fetchGhHtmlText(seedUrl);
  if (!rootHtml) return [];

  let rootParsed = parseEmbeddedTreeItems(rootHtml);
  if (!branch) {
    branch =
      rootParsed.branch ||
      rootHtml.match(/"defaultBranch"\s*:\s*"([^"]+)"/)?.[1] ||
      'main';
  }

  // If repo overview page didn't embed the tree items directly, fetch explicit /tree/{branch} view
  if (rootParsed.items.length === 0 && !preferredBranch) {
    const branchTreeHtml = await fetchGhHtmlText(
      `https://github.com/${owner}/${repo}/tree/${encodeURIComponent(branch)}`
    );
    if (branchTreeHtml) {
      const bp = parseEmbeddedTreeItems(branchTreeHtml);
      if (bp.items.length > 0) rootParsed = bp;
    }
  }

  const audioItems: GhAudioPoolItem[] = [];
  const seenUrls = new Set<string>();
  const visitedDirs = new Set<string>([cleanSub]);
  const dirQueue: string[] = [];

  const collectFromList = (list: Array<{ name: string; path: string; contentType: string }>) => {
    for (const it of list) {
      if (it.contentType === 'directory') {
        if (!visitedDirs.has(it.path)) {
          visitedDirs.add(it.path);
          dirQueue.push(it.path);
        }
      } else if (it.contentType === 'file' && GH_AUDIO_EXT_RE.test(it.path)) {
        const downloadUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${encodeURIComponent(branch!)}/${ghEncodePath(it.path)}`;
        if (!seenUrls.has(downloadUrl)) {
          seenUrls.add(downloadUrl);
          audioItems.push({
            name: it.name || it.path.split('/').pop() || it.path,
            downloadUrl,
            sizeBytes: 0,
            groupLabel: ghDeriveGroupLabel(it.path),
            sourceKind: 'repo_tree',
            repoPath: it.path,
          });
        }
      }
    }
  };

  if (rootParsed.items.length > 0) {
    collectFromList(rootParsed.items);
  } else {
    const safeBranch = escapeRegExp(branch);
    const treeRe = new RegExp(
      `/${safeOwner}/${safeRepo}/(tree|blob)/${safeBranch}/([^"'?#<>&]+)`,
      'gi'
    );
    let m: RegExpExecArray | null;
    while ((m = treeRe.exec(rootHtml)) !== null) {
      const kind = m[1];
      const rawPath = decodeURIComponent(m[2]);
      if (kind === 'tree') {
        if (!visitedDirs.has(rawPath)) {
          visitedDirs.add(rawPath);
          dirQueue.push(rawPath);
        }
      } else if (GH_AUDIO_EXT_RE.test(rawPath)) {
        const downloadUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${encodeURIComponent(branch)}/${ghEncodePath(rawPath)}`;
        if (!seenUrls.has(downloadUrl)) {
          seenUrls.add(downloadUrl);
          audioItems.push({
            name: rawPath.split('/').pop() || rawPath,
            downloadUrl,
            sizeBytes: 0,
            groupLabel: ghDeriveGroupLabel(rawPath),
            sourceKind: 'repo_tree',
            repoPath: rawPath,
          });
        }
      }
    }
  }

  // BFS traverse subfolders (up to 120 folders, 8 concurrent per batch, 22s deadline guard)
  let scannedDirs = 0;
  const deadlineMs = Date.now() + 22_000;
  while (dirQueue.length > 0 && scannedDirs < 120 && Date.now() < deadlineMs) {
    const batchDirs = dirQueue.splice(0, Math.min(8, 120 - scannedDirs));
    scannedDirs += batchDirs.length;
    const htmls = await Promise.all(
      batchDirs.map((dir) =>
        fetchGhHtmlText(
          `https://github.com/${owner}/${repo}/tree/${encodeURIComponent(branch!)}/${ghEncodePath(dir)}`
        )
      )
    );
    for (const html of htmls) {
      if (!html) continue;
      const parsed = parseEmbeddedTreeItems(html);
      collectFromList(parsed.items);
    }
  }

  return audioItems;
}

async function handleListGitHubRepoAudio(
  payload: Record<string, unknown>
): Promise<{
  owner: string;
  repo: string;
  items: GhAudioPoolItem[];
  groups: Array<{ label: string; count: number; sourceKind: 'repo_tree' | 'release' }>;
  strategy: string;
}> {
  const input = String(payload.repoOrReleaseInput ?? '').trim();
  const parsed = parseGhInputServer(input);
  if (!parsed) {
    throw new HttpError(
      400,
      'INVALID_GITHUB_URL',
      'Link GitHub chưa đúng định dạng (VD: https://github.com/owner/repo).'
    );
  }

  const configuredMediaRepo = (Deno.env.get('GITHUB_MEDIA_REPO') ?? '').trim().toLowerCase();
  const requestedRepoSlug = `${parsed.owner}/${parsed.repo}`.toLowerCase();
  const userSuppliedToken = String(payload.githubToken ?? '').trim();
  const scopedServerToken =
    configuredMediaRepo && requestedRepoSlug === configuredMediaRepo
      ? (Deno.env.get('GITHUB_TOKEN') ?? '').trim()
      : '';
  const serverToken = userSuppliedToken || scopedServerToken;
  const apiHeaders: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'toeic-1on1-coach-edge',
    ...(serverToken ? { Authorization: `Bearer ${serverToken}` } : {}),
  };

  const merged: GhAudioPoolItem[] = [];
  const seenUrls = new Set<string>();
  const strategies: string[] = [];
  const pushUnique = (item: GhAudioPoolItem) => {
    const key = item.downloadUrl.trim();
    if (!key || seenUrls.has(key)) return;
    seenUrls.add(key);
    merged.push(item);
  };

  // 1) Try single-shot GitHub REST API from Edge IP first (even without serverToken, Edge IP has
  //    its own 60/hr pool and returns 100% recursive tree + releases in 1 call; on 403/truncated
  //    we immediately fall through to zero-limit HTML scraping below!).
  let treeDone = parsed.kind === 'single_release' || parsed.kind === 'all_releases';
  let releasesDone = parsed.kind === 'repo_tree';

  try {
    if (!treeDone) {
      let branch = parsed.branch;
      if (!branch) {
        const rMeta = await fetch(
          `https://api.github.com/repos/${parsed.owner}/${parsed.repo}`,
          { headers: apiHeaders, signal: AbortSignal.timeout(6_000) }
        );
        if (rMeta.ok) {
          const j = (await rMeta.json()) as { default_branch?: string };
          branch = j.default_branch?.trim() || 'main';
        }
      }
      if (branch) {
        const tRes = await fetch(
          `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
          { headers: apiHeaders, signal: AbortSignal.timeout(8_000) }
        );
        if (tRes.ok) {
          const tData = (await tRes.json()) as {
            truncated?: boolean;
            tree?: Array<{ path?: string; type?: string; size?: number }>;
          };
          const cleanSub = parsed.subpath.replace(/^\/+|\/+$/g, '');
          const subPrefix = cleanSub ? `${cleanSub}/` : '';
          for (const node of tData.tree ?? []) {
            if (node.type !== 'blob' || !node.path || !GH_AUDIO_EXT_RE.test(node.path)) continue;
            if (cleanSub && node.path !== cleanSub && !node.path.startsWith(subPrefix)) continue;
            pushUnique({
              name: node.path.split('/').pop() || node.path,
              downloadUrl: `https://raw.githubusercontent.com/${parsed.owner}/${parsed.repo}/${encodeURIComponent(branch)}/${ghEncodePath(node.path)}`,
              sizeBytes: Number(node.size ?? 0),
              groupLabel: ghDeriveGroupLabel(node.path),
              sourceKind: 'repo_tree',
              repoPath: node.path,
            });
          }
          if (!tData.truncated) {
            treeDone = true;
          }
          strategies.push(serverToken ? 'api_token_tree' : 'api_edge_tree');
        }
      }
    }

    if (!releasesDone) {
      const relUrl =
        parsed.kind === 'single_release'
          ? parsed.tag
            ? `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/releases/tags/${encodeURIComponent(parsed.tag)}`
            : `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/releases/latest`
          : `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/releases?per_page=100`;
      const relRes = await fetch(relUrl, {
        headers: apiHeaders,
        signal: AbortSignal.timeout(6_000),
      });
      if (relRes.ok) {
        const relJson = await relRes.json();
        const list = Array.isArray(relJson) ? relJson : [relJson];
        for (const rel of list as Array<{
          tag_name?: string;
          name?: string;
          draft?: boolean;
          assets?: Array<{ name?: string; browser_download_url?: string; size?: number }>;
        }>) {
          if (!rel || rel.draft || !rel.tag_name) continue;
          const lbl =
            rel.name && rel.name !== rel.tag_name
              ? `${rel.name} (${rel.tag_name})`
              : `Release: ${rel.tag_name}`;
          for (const a of rel.assets ?? []) {
            if (!a.name || !a.browser_download_url || !GH_AUDIO_EXT_RE.test(a.name)) continue;
            pushUnique({
              name: a.name,
              downloadUrl: a.browser_download_url,
              sizeBytes: Number(a.size ?? 0),
              groupLabel: lbl,
              sourceKind: 'release',
            });
          }
        }
        releasesDone = true;
        strategies.push(serverToken ? 'api_token_releases' : 'api_edge_releases');
      }
    }
  } catch {
    // Fall through to GitHub HTML web fallback!
  }

  // 2) Zero-rate-limit GitHub HTML web scraper fallback (works even with ZERO token & when API hits HTTP 403!)
  const fallbackPromises: Array<Promise<void>> = [];
  if (!treeDone) {
    fallbackPromises.push(
      scrapeGitHubRepoTreeViaWeb(
        parsed.owner,
        parsed.repo,
        parsed.branch,
        parsed.subpath
      ).then((items) => {
        for (const it of items) pushUnique(it);
        if (items.length > 0) strategies.push('web_html_tree');
      })
    );
  }
  if (!releasesDone) {
    fallbackPromises.push(
      scrapeGitHubReleasesViaWeb(
        parsed.owner,
        parsed.repo,
        parsed.kind === 'single_release' ? parsed.tag : null
      ).then((items) => {
        for (const it of items) pushUnique(it);
        if (items.length > 0) strategies.push('web_html_releases');
      })
    );
  }
  await Promise.all(fallbackPromises);

  merged.sort((a, b) => {
    const cmpG = a.groupLabel.localeCompare(b.groupLabel, undefined, {
      numeric: true,
      sensitivity: 'base',
    });
    if (cmpG !== 0) return cmpG;
    return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
  });

  const groupMap = new Map<
    string,
    { label: string; count: number; sourceKind: 'repo_tree' | 'release' }
  >();
  for (const item of merged) {
    const ex = groupMap.get(item.groupLabel);
    if (ex) ex.count += 1;
    else groupMap.set(item.groupLabel, { label: item.groupLabel, count: 1, sourceKind: item.sourceKind });
  }

  return {
    owner: parsed.owner,
    repo: parsed.repo,
    items: merged,
    groups: Array.from(groupMap.values()),
    strategy: strategies.join('+') || 'web_html_fallback',
  };
}

function buildGradeWritingPrompts(payload: Record<string, unknown>): {
  systemPrompt: string;
  userPrompt: string;
} {
  const taskTitle = String(payload.taskTitle ?? 'IELTS Writing Task').slice(0, 200);
  const taskType = String(payload.taskType ?? 'ielts_task2').slice(0, 60);
  const track = String(payload.track ?? 'ielts').slice(0, 40);
  const promptText = String(payload.promptText ?? '').slice(0, 3000);
  const rubricText = String(payload.rubricText ?? '').slice(0, 1500);
  const minWords = Math.max(20, Math.round(Number(payload.minWords ?? 250) || 250));
  const studentName = String(payload.studentName ?? 'Học sinh').slice(0, 100);
  const draftText = String(payload.draftText ?? '').slice(0, 14_000);
  const availableTagCodes = Array.isArray(payload.availableTagCodes)
    ? payload.availableTagCodes.slice(0, 15).map((c) => String(c ?? '').trim().toUpperCase()).filter(Boolean)
    : ['GRM', 'LEX', 'COH', 'TR'];

  const systemPrompt = `Bạn là trợ lý chấm bài IELTS Writing / THPTQG chuyên nghiệp hỗ trợ GIÁO VIÊN (giáo viên sẽ duyệt và chỉnh sửa lại trước khi gửi học sinh).
Hãy chấm nháp công tâm, chặt chẽ theo 4 tiêu chí IELTS (bước 0.5, từ 0.0 đến 9.0): Task Achievement/Response, Coherence & Cohesion, Lexical Resource, Grammatical Range & Accuracy.
Chọn tối đa 6 câu/cụm từ quan trọng nhất cần sửa trong bài làm và trích NGUYÊN VĂN (exact substring) vào trường "quote" để hệ thống tự tô màu trên bài học sinh.
Chỉ dùng mã lỗi trong danh sách: ${availableTagCodes.join(', ')}.
Viết toàn bộ nhận xét ("overall_feedback", "comment", "better_suggestion") bằng tiếng Việt súc tích, sư phạm; "sample_upgrade_text" viết 1 đoạn mẫu nâng cấp bằng tiếng Anh (Band 7.5+).

Trả về DUY NHẤT 1 JSON object:
{
  "criteria_scores": {
    "task_achievement": 6.0,
    "coherence_cohesion": 6.0,
    "lexical_resource": 6.0,
    "grammar_accuracy": 6.0,
    "overall_band": 6.0,
    "scale_10_score": 7.5
  },
  "overall_feedback": "Nhận xét tổng quan ngắn gọn 3-5 câu cho học sinh.",
  "sample_upgrade_text": "One upgraded Band 7.5+ English paragraph...",
  "suggested_annotations": [
    {
      "quote": "exact substring from student essay",
      "tag_code": "${availableTagCodes[0] ?? 'GRM'}",
      "comment": "Giải thích lỗi ngắn gọn bằng tiếng Việt",
      "better_suggestion": "Cách viết tự nhiên / chính xác hơn bằng tiếng Anh",
      "must_fix": true
    }
  ]
}`;

  const userPrompt = JSON.stringify(
    {
      taskTitle,
      taskType,
      track,
      minWords,
      studentName,
      promptText,
      rubricText: rubricText || undefined,
      availableTagCodes,
      draftText,
    },
    null,
    2
  );

  return { systemPrompt, userPrompt };
}

function buildGradeVideoWorksheetPrompts(payload: Record<string, unknown>): {
  systemPrompt: string;
  userPrompt: string;
} {
  const worksheetTitle = String(payload.worksheetTitle ?? 'Phiếu bài tập Video').slice(0, 200);
  const teacherGuidance = String(payload.teacherGuidance ?? '').slice(0, 2000);
  const studentName = String(payload.studentName ?? 'Học sinh').slice(0, 100);
  const rawItems = Array.isArray(payload.items) ? payload.items.slice(0, 30) : [];
  const items = rawItems.map((it) => {
    const obj = it && typeof it === 'object' ? (it as Record<string, unknown>) : {};
    return {
      index: Math.round(Number(obj.index ?? 0) || 0),
      question: String(obj.question ?? '').slice(0, 400),
      studentAnswer: String(obj.studentAnswer ?? '').slice(0, 1200),
      referenceAnswer: obj.referenceAnswer ? String(obj.referenceAnswer).slice(0, 800) : undefined,
    };
  });

  const systemPrompt = `Bạn là trợ lý chấm nháp câu tự luận trong Phiếu Video / Văn bản cho GIÁO VIÊN (giáo viên sẽ xác nhận thủ công sau đó).
Đánh giá từng câu tự luận của học sinh theo 3 mức: "correct" (đúng trọng tâm), "partial" (có ý đúng nhưng thiếu chi tiết hoặc lỗi diễn đạt), "incorrect" (sai ý hoặc bỏ trống).
Giữ nguyên chính xác "index" của từng câu. Nhận xét từng câu ("note") và "overall_feedback" viết bằng tiếng Việt ngắn gọn, khích lệ, rõ ý cần sửa.

Trả về DUY NHẤT 1 JSON object:
{
  "overall_feedback": "Nhận xét chung 2-3 câu cho toàn phiếu bài tập.",
  "items": [
    {
      "index": 0,
      "status": "correct" | "partial" | "incorrect",
      "note": "Ghi chú ngắn gọn cho câu này"
    }
  ]
}`;

  const userPrompt = JSON.stringify(
    {
      worksheetTitle,
      teacherGuidance: teacherGuidance || undefined,
      studentName,
      items,
    },
    null,
    2
  );

  return { systemPrompt, userPrompt };
}

function buildGenerateStudentReportPrompts(
  payload: Record<string, unknown>,
  asPlainMarkdown: boolean
): {
  systemPrompt: string;
  userPrompt: string;
} {
  const studentName = String(payload.studentName ?? 'Học sinh').slice(0, 120);
  const reportMarkdown = String(payload.reportMarkdown ?? '').slice(0, 28_000);
  const focusInstruction = String(payload.focusInstruction ?? '').slice(0, 800);

  if (asPlainMarkdown) {
    const systemPrompt = `Bạn là chuyên gia cố vấn sư phạm TOEIC / IELTS / THPTQG đồng hành cùng GIÁO VIÊN 1-kèm-1.
Dựa trên dữ liệu chẩn đoán đa kỹ năng dưới đây của học sinh ${studentName}, hãy viết báo cáo phân tích & giáo án buổi học kế tiếp bằng tiếng Việt rõ ràng theo định dạng Markdown gồm 4 mục:
## 1. Tổng quan tiến độ & Điểm mạnh
## 2. Nút thắt & Lỗi tái phạm cần xử lý ngay
## 3. Giáo án chi tiết cho buổi học kế tiếp (chia theo phút)
## 4. Đoạn tóm tắt gửi Phụ huynh (3-4 câu ngắn gọn, tích cực, dựa trên số liệu thật)
Tuyệt đối không bịa số liệu ngoài báo cáo đầu vào.`;

    const userPrompt = focusInstruction
      ? `Yêu cầu ưu tiên từ Giáo viên: ${focusInstruction}\n\n${reportMarkdown}`
      : reportMarkdown;

    return { systemPrompt, userPrompt };
  }

  const systemPrompt = `Bạn là chuyên gia cố vấn sư phạm TOEIC / IELTS / THPTQG đồng hành cùng GIÁO VIÊN 1-kèm-1.
Dựa trên dữ liệu chẩn đoán của học sinh ${studentName}, trả về DUY NHẤT 1 JSON object:
{
  "coaching_markdown": "Báo cáo Markdown đầy đủ gồm 4 mục (Điểm mạnh, Nút thắt, Giáo án buổi tới, Tóm tắt phụ huynh)",
  "parent_summary": "3-4 câu tóm tắt ngắn gọn bằng tiếng Việt để gửi phụ huynh",
  "next_session_plan": ["Bước 1...", "Bước 2...", "Bước 3..."]
}`;

  const userPrompt = focusInstruction
    ? `Yêu cầu ưu tiên từ Giáo viên: ${focusInstruction}\n\n${reportMarkdown}`
    : reportMarkdown;

  return { systemPrompt, userPrompt };
}

function createStreamingReportResponse(params: {
  providerCfg: { provider: AiProvider; model: string; apiKey: string };
  systemPrompt: string;
  userPrompt: string;
  authCtx: { teacherId: string; supabaseUrl: string; serviceRoleKey: string };
  action: AiAction;
  todayUsed: number;
  dailyLimit: number;
  startedAt: number;
}): Response {
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const sendEvent = (obj: Record<string, unknown>) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`));
      };

      let fullText = '';
      let promptTokens = 0;
      let completionTokens = 0;
      let totalTokens = 0;
      const usedModel = params.providerCfg.model;

      try {
        if (params.providerCfg.provider === 'gemini') {
          const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
            usedModel.replace(/^models\//i, '')
          )}:streamGenerateContent?alt=sse&key=${encodeURIComponent(params.providerCfg.apiKey)}`;
          const res = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: params.systemPrompt }] },
              contents: [{ role: 'user', parts: [{ text: params.userPrompt }] }],
              generationConfig: {
                temperature: 0.35,
                maxOutputTokens: 2800,
              },
            }),
            signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
          });
          if (!res.ok || !res.body) {
            throw new Error(`Gemini Stream HTTP ${res.status}`);
          }
          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buf = '';
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            buf += decoder.decode(value, { stream: true });
            const lines = buf.split('\n');
            buf = lines.pop() ?? '';
            for (const rawLine of lines) {
              const line = rawLine.trim();
              if (!line.startsWith('data:')) continue;
              const payloadStr = line.slice(5).trim();
              if (!payloadStr || payloadStr === '[DONE]') continue;
              try {
                const parsed = JSON.parse(payloadStr) as {
                  candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
                  usageMetadata?: {
                    promptTokenCount?: number;
                    candidatesTokenCount?: number;
                    totalTokenCount?: number;
                  };
                };
                const delta =
                  parsed.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
                if (delta) {
                  fullText += delta;
                  sendEvent({ delta });
                }
                if (parsed.usageMetadata) {
                  promptTokens = Number(parsed.usageMetadata.promptTokenCount ?? promptTokens);
                  completionTokens = Number(
                    parsed.usageMetadata.candidatesTokenCount ?? completionTokens
                  );
                  totalTokens = Number(
                    parsed.usageMetadata.totalTokenCount ?? promptTokens + completionTokens
                  );
                }
              } catch {
                // ignore partial SSE JSON
              }
            }
          }
        } else {
          const endpoint =
            params.providerCfg.provider === 'openrouter'
              ? 'https://openrouter.ai/api/v1/chat/completions'
              : 'https://api.openai.com/v1/chat/completions';
          const headers: Record<string, string> = {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${params.providerCfg.apiKey}`,
          };
          if (params.providerCfg.provider === 'openrouter') {
            headers['HTTP-Referer'] = 'https://fluencycoach.vercel.app';
            headers['X-Title'] = 'Fluency Coach';
          }
          const res = await fetch(endpoint, {
            method: 'POST',
            headers,
            body: JSON.stringify({
              model: usedModel,
              temperature: 0.35,
              max_tokens: 2800,
              stream: true,
              messages: [
                { role: 'system', content: params.systemPrompt },
                { role: 'user', content: params.userPrompt },
              ],
            }),
            signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
          });
          if (!res.ok || !res.body) {
            throw new Error(`${params.providerCfg.provider.toUpperCase()} Stream HTTP ${res.status}`);
          }
          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buf = '';
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            buf += decoder.decode(value, { stream: true });
            const lines = buf.split('\n');
            buf = lines.pop() ?? '';
            for (const rawLine of lines) {
              const line = rawLine.trim();
              if (!line.startsWith('data:')) continue;
              const payloadStr = line.slice(5).trim();
              if (!payloadStr || payloadStr === '[DONE]') continue;
              try {
                const parsed = JSON.parse(payloadStr) as {
                  choices?: Array<{ delta?: { content?: string } }>;
                };
                const delta = parsed.choices?.[0]?.delta?.content ?? '';
                if (delta) {
                  fullText += delta;
                  sendEvent({ delta });
                }
              } catch {
                // ignore partial SSE chunk
              }
            }
          }
        }

        const latencyMs = Date.now() - params.startedAt;
        await insertUsageLogBestEffort({
          supabaseUrl: params.authCtx.supabaseUrl,
          serviceRoleKey: params.authCtx.serviceRoleKey,
          teacherId: params.authCtx.teacherId,
          action: params.action,
          provider: params.providerCfg.provider,
          model: usedModel,
          promptTokens,
          completionTokens,
          totalTokens,
          latencyMs,
          status: 'ok',
          metadata: { streamed: true },
        });

        sendEvent({
          done: true,
          coaching_markdown: fullText,
          meta: {
            provider: params.providerCfg.provider,
            model: usedModel,
            latency_ms: latencyMs,
            usage: {
              prompt_tokens: promptTokens,
              completion_tokens: completionTokens,
              total_tokens: totalTokens,
              today_used: params.todayUsed + 1,
              daily_limit: params.dailyLimit,
            },
          },
        });
      } catch (err) {
        sendEvent({
          error: err instanceof Error ? err.message : 'Lỗi streaming AI Co-Pilot.',
        });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
    },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  if (req.method !== 'POST') {
    return jsonResponse(405, {
      ok: false,
      error_code: 'METHOD_NOT_ALLOWED',
      message: 'Chỉ hỗ trợ phương thức POST.',
    });
  }

  const startedAt = Date.now();
  let authCtx: { teacherId: string; supabaseUrl: string; serviceRoleKey: string } | null = null;
  let action: AiAction = 'grade_reading_submission';
  let providerName: AiProvider = parseProvider();
  let modelName = '';

  try {
    authCtx = await verifyTeacherJwt(req);

    const rawText = await req.text();
    if (new TextEncoder().encode(rawText).length > MAX_BODY_BYTES) {
      throw new HttpError(413, 'PAYLOAD_TOO_LARGE', 'Dữ liệu gửi lên AI vượt quá giới hạn 120 KB.');
    }

    let body: Record<string, unknown>;
    try {
      body = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      throw new HttpError(400, 'INVALID_JSON_BODY', 'Body gửi lên phải là JSON hợp lệ.');
    }

    const requestedAction = String(body.action ?? '').trim();
    const payloadObj =
      body.payload && typeof body.payload === 'object' && !Array.isArray(body.payload)
        ? (body.payload as Record<string, unknown>)
        : {};

    if (requestedAction === 'list_github_repo_audio') {
      const ghData = await handleListGitHubRepoAudio(payloadObj);
      return jsonResponse(200, {
        ok: true,
        data: ghData,
        meta: {
          provider: 'github_proxy',
          model: ghData.strategy,
          latency_ms: Date.now() - startedAt,
        },
      });
    }

    if (
      requestedAction !== 'grade_reading_submission' &&
      requestedAction !== 'generate_twin_questions' &&
      requestedAction !== 'grade_writing_submission' &&
      requestedAction !== 'grade_video_worksheet' &&
      requestedAction !== 'generate_student_report' &&
      requestedAction !== 'extract_reading_activities' &&
      requestedAction !== 'classify_reading_structure' &&
      requestedAction !== 'match_reading_audio_tracks'
    ) {
      throw new HttpError(
        400,
        'UNSUPPORTED_ACTION',
        `Hành động "${requestedAction}" chưa được hỗ trợ.`
      );
    }
    action = requestedAction;
    const wantsStream = body.stream === true && action === 'generate_student_report';

    const providerCfg = resolveProviderConfig(providerName);
    providerName = providerCfg.provider;
    modelName = providerCfg.model;

    const dailyLimit = getDailyLimit();
    const todayUsed = await countTodayTeacherUsage({
      supabaseUrl: authCtx.supabaseUrl,
      serviceRoleKey: authCtx.serviceRoleKey,
      teacherId: authCtx.teacherId,
    });

    if (todayUsed >= dailyLimit) {
      await insertUsageLogBestEffort({
        supabaseUrl: authCtx.supabaseUrl,
        serviceRoleKey: authCtx.serviceRoleKey,
        teacherId: authCtx.teacherId,
        action,
        provider: providerName,
        model: modelName,
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        latencyMs: Date.now() - startedAt,
        status: 'rate_limited',
        errorCode: 'AI_DAILY_LIMIT_REACHED',
      });
      return jsonResponse(429, {
        ok: false,
        error_code: 'AI_DAILY_LIMIT_REACHED',
        message: `Đã đạt hạn mức ${dailyLimit} lượt gọi AI trong ngày hôm nay. Vui lòng thử lại vào ngày mai hoặc dùng nút Copy Prompt thủ công.`,
        usage: { today_used: todayUsed, daily_limit: dailyLimit },
      });
    }

    if (wantsStream) {
      const streamPrompts = buildGenerateStudentReportPrompts(payloadObj, true);
      return createStreamingReportResponse({
        providerCfg,
        systemPrompt: streamPrompts.systemPrompt,
        userPrompt: streamPrompts.userPrompt,
        authCtx,
        action,
        todayUsed,
        dailyLimit,
        startedAt,
      });
    }

    const prompts =
      action === 'grade_reading_submission'
        ? buildGradeReadingPrompts(payloadObj)
        : action === 'generate_twin_questions'
          ? buildGenerateTwinPrompts(payloadObj)
          : action === 'grade_writing_submission'
            ? buildGradeWritingPrompts(payloadObj)
            : action === 'grade_video_worksheet'
              ? buildGradeVideoWorksheetPrompts(payloadObj)
              : action === 'generate_student_report'
                ? buildGenerateStudentReportPrompts(payloadObj, false)
                : action === 'classify_reading_structure'
                  ? buildClassifyReadingStructurePrompts(payloadObj)
                  : action === 'match_reading_audio_tracks'
                    ? await buildMatchReadingAudioPrompts(payloadObj, providerCfg.provider)
                    : buildExtractReadingActivitiesPrompts(payloadObj);

    const completion = await callConfiguredLlm({
      provider: providerCfg.provider,
      model: providerCfg.model,
      apiKey: providerCfg.apiKey,
      systemPrompt: prompts.systemPrompt,
      userPrompt: prompts.userPrompt,
      userParts: 'userParts' in prompts ? prompts.userParts : undefined,
      temperature: action === 'generate_twin_questions' ? 0.6 : 0.2,
      maxOutputTokens:
        action === 'extract_reading_activities' ||
        action === 'classify_reading_structure' ||
        action === 'match_reading_audio_tracks'
          ? 4096
          : 2400,
    });

    const latencyMs = Date.now() - startedAt;
    const actualModel = completion.usedModel ?? providerCfg.model;
    await insertUsageLogBestEffort({
      supabaseUrl: authCtx.supabaseUrl,
      serviceRoleKey: authCtx.serviceRoleKey,
      teacherId: authCtx.teacherId,
      action,
      provider: providerCfg.provider,
      model: actualModel,
      promptTokens: completion.promptTokens,
      completionTokens: completion.completionTokens,
      totalTokens: completion.totalTokens,
      latencyMs,
      status: 'ok',
    });

    return jsonResponse(200, {
      ok: true,
      data: completion.json,
      meta: {
        provider: providerCfg.provider,
        model: actualModel,
        latency_ms: latencyMs,
        usage: {
          prompt_tokens: completion.promptTokens,
          completion_tokens: completion.completionTokens,
          total_tokens: completion.totalTokens,
          today_used: todayUsed + 1,
          daily_limit: dailyLimit,
        },
      },
    });
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    const status = err instanceof HttpError ? err.status : 500;
    const errorCode =
      err instanceof HttpError
        ? err.errorCode
        : err instanceof DOMException && err.name === 'TimeoutError'
          ? 'AI_TIMEOUT'
          : 'AI_INTERNAL_ERROR';
    const message =
      err instanceof Error ? err.message : 'Lỗi không xác định khi gọi AI Co-Pilot.';

    if (authCtx && status !== 401) {
      await insertUsageLogBestEffort({
        supabaseUrl: authCtx.supabaseUrl,
        serviceRoleKey: authCtx.serviceRoleKey,
        teacherId: authCtx.teacherId,
        action,
        provider: providerName,
        model: modelName,
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        latencyMs,
        status: 'error',
        errorCode,
      });
    }

    return jsonResponse(status, {
      ok: false,
      error_code: errorCode,
      message,
    });
  }
});
