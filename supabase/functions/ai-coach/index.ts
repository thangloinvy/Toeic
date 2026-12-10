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
  | 'extract_reading_activities'
  | 'classify_reading_structure';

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
      model: customModel || 'google/gemini-3.5-flash-lite',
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
    model: cleanGeminiModel || 'gemini-3.5-flash-lite',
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
  if (!user?.id) {
    throw new HttpError(
      401,
      'UNAUTHORIZED_TEACHER_ACCESS',
      'Không xác định được tài khoản Giáo viên từ JWT.'
    );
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
  if (!params.serviceRoleKey) return 0;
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

    if (!res.ok) return 0;
    const contentRange = res.headers.get('content-range') ?? '';
    const slashIdx = contentRange.lastIndexOf('/');
    if (slashIdx >= 0) {
      const total = Number(contentRange.slice(slashIdx + 1));
      if (Number.isFinite(total)) return Math.max(0, total);
    }
  } catch {
    // Best-effort quota lookup if migration 033 hasn't been applied yet
  }
  return 0;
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
        action:
          params.action === 'extract_reading_activities' ||
          params.action === 'classify_reading_structure'
            ? 'grade_reading_submission'
            : params.action,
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

async function callConfiguredLlm(params: {
  provider: AiProvider;
  model: string;
  apiKey: string;
  systemPrompt: string;
  userPrompt: string;
  temperature: number;
  maxOutputTokens: number;
}): Promise<LlmCompletionResult> {
  if (params.provider === 'gemini') {
    const baseModel = params.model.replace(/^models\//i, '');
    const candidateModels = [
      baseModel,
      ...['gemini-3.5-flash-lite', 'gemini-3-flash-preview', 'gemini-2.5-flash-lite'].filter(
        (m) => m !== baseModel
      ),
    ];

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
              parts: [{ text: params.userPrompt }],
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
    headers['HTTP-Referer'] = 'https://toeic-1on1-coach.vercel.app';
    headers['X-Title'] = 'TOEIC 1-1 CBT Coach';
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
2. "read_only_reference": Phần đọc tham khảo đầu/cuối sách không có bài tập cho học sinh: Book brief / Tóm tắt truyện, People in the story / Characters, Bản đồ (Map), Dòng thời gian (Timeline), Ngữ pháp tóm tắt, Glossary / Word list thuần giải nghĩa từ vựng.
3. "story_chapter": Các chương truyện chính để đọc hiểu (Chapter 1..N, Prologue, Epilogue, Part 1..N, Dossier đọc hiểu văn hóa).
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
    if (
      requestedAction !== 'grade_reading_submission' &&
      requestedAction !== 'generate_twin_questions' &&
      requestedAction !== 'extract_reading_activities' &&
      requestedAction !== 'classify_reading_structure'
    ) {
      throw new HttpError(
        400,
        'UNSUPPORTED_ACTION',
        `Hành động "${requestedAction}" chưa được hỗ trợ.`
      );
    }
    action = requestedAction;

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

    const payloadObj =
      body.payload && typeof body.payload === 'object' && !Array.isArray(body.payload)
        ? (body.payload as Record<string, unknown>)
        : {};

    const prompts =
      action === 'grade_reading_submission'
        ? buildGradeReadingPrompts(payloadObj)
        : action === 'generate_twin_questions'
          ? buildGenerateTwinPrompts(payloadObj)
          : action === 'classify_reading_structure'
            ? buildClassifyReadingStructurePrompts(payloadObj)
            : buildExtractReadingActivitiesPrompts(payloadObj);

    const completion = await callConfiguredLlm({
      provider: providerCfg.provider,
      model: providerCfg.model,
      apiKey: providerCfg.apiKey,
      systemPrompt: prompts.systemPrompt,
      userPrompt: prompts.userPrompt,
      temperature: action === 'generate_twin_questions' ? 0.6 : 0.2,
      maxOutputTokens:
        action === 'extract_reading_activities' || action === 'classify_reading_structure'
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
