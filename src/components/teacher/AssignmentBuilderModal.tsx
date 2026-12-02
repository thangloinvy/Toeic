import React, { useEffect, useMemo, useState } from 'react';
import { Check, FileCode2, FolderGit2, Layers, Plus, RefreshCw, Trash2 } from 'lucide-react';
import {
  GitHubReleaseAsset,
  fetchGitHubReleaseAudioAssets,
  getSavedAudioBaseUrl,
  resolveAudioUrl,
  saveAudioBaseUrl,
} from '../../services/audioUrlService';
import {
  AnswerOption,
  AssignmentRecord,
  AssignmentType,
  ErrorBankRecord,
  StudentRecord,
  ToeicPart,
} from '../../types';
import {
  DraftQuestionInput,
  SAMPLE_ASSIGNMENT_TEXT,
  parseAssignmentBulkJson,
  parseAssignmentBulkText,
} from '../../utils/bulkParser';
import { Modal } from '../ui/Modal';

interface AssignmentBuilderModalProps {
  open: boolean;
  onClose: () => void;
  students: StudentRecord[];
  errorBank: ErrorBankRecord[];
  preselectedErrorIds?: string[];
  onCreate: (
    assignment: Omit<AssignmentRecord, 'id' | 'created_at'>,
    questions: DraftQuestionInput[]
  ) => Promise<void>;
}

const CHOICES: AnswerOption[] = ['A', 'B', 'C', 'D'];
const PARTS: ToeicPart[] = [1, 2, 3, 4, 5, 6, 7];

function randomCode(prefix: string): string {
  return `${prefix}-${Math.floor(100 + Math.random() * 900)}`;
}

export const AssignmentBuilderModal: React.FC<AssignmentBuilderModalProps> = ({
  open,
  onClose,
  students,
  errorBank,
  preselectedErrorIds,
  onCreate,
}) => {
  const [title, setTitle] = useState('');
  const [code, setCode] = useState('');
  const [type, setType] = useState<AssignmentType>('micro_homework');
  const [studentId, setStudentId] = useState<string>(students[0]?.id ?? '');
  const [timeLimit, setTimeLimit] = useState(15);
  const [showResultImmediately, setShowResultImmediately] = useState(true);

  const [questions, setQuestions] = useState<DraftQuestionInput[]>([]);
  const [sourceMode, setSourceMode] = useState<'error_bank' | 'manual' | 'bulk'>('error_bank');
  const [selectedEbIds, setSelectedEbIds] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  // Manual question form
  const [mPart, setMPart] = useState<ToeicPart>(5);
  const [mSource, setMSource] = useState('ETS 2022 – Test 2 – Q');
  const [mPassage, setMPassage] = useState('');
  const [mAudio, setMAudio] = useState('');
  const [mQuestion, setMQuestion] = useState('');
  const [mA, setMA] = useState('');
  const [mB, setMB] = useState('');
  const [mC, setMC] = useState('');
  const [mD, setMD] = useState('');
  const [mCorrect, setMCorrect] = useState<AnswerOption>('A');
  const [mExpl, setMExpl] = useState('');
  const [mEvidence, setMEvidence] = useState('');

  // Bulk import state
  const [bulkFormat, setBulkFormat] = useState<'text' | 'json'>('text');
  const [bulkRaw, setBulkRaw] = useState('');
  const [bulkDefaultPart, setBulkDefaultPart] = useState<ToeicPart>(5);
  const [bulkMessage, setBulkMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // GitHub Releases Audio Importer state
  const [ghReleaseInput, setGhReleaseInput] = useState(() => getSavedAudioBaseUrl());
  const [ghFetching, setGhFetching] = useState(false);
  const [ghAssets, setGhAssets] = useState<GitHubReleaseAsset[]>([]);
  const [ghStatusMsg, setGhStatusMsg] = useState('');
  const [ghTargetPart, setGhTargetPart] = useState<1 | 2 | 3 | 4>(2);

  useEffect(() => {
    if (!open) return;
    setFormError('');
    setBulkMessage(null);
    setGhStatusMsg('');
    setGhAssets([]);
    setGhReleaseInput(getSavedAudioBaseUrl());
    setStudentId(students[0]?.id ?? '');
    if (preselectedErrorIds && preselectedErrorIds.length > 0) {
      const idSet = new Set(preselectedErrorIds);
      const picked = errorBank.filter((eb) => idSet.has(eb.id));
      setTitle(`Weakness Drill (${picked.length} câu yếu)`);
      setCode(randomCode('DRILL'));
      setType('weakness_drill');
      setTimeLimit(Math.max(10, picked.length * 2));
      setQuestions(
        picked.map((eb) => ({
          part: eb.part,
          source_label: eb.source_label,
          passage_text: eb.passage_text ?? null,
          audio_url: null,
          question_text: eb.question_text,
          options: eb.options,
          correct_option: eb.correct_option,
          explanation: eb.explanation || eb.teacher_note,
          evidence_sentence: eb.evidence_sentence ?? null,
        }))
      );
      setSourceMode('error_bank');
    } else {
      setTitle('Micro-Homework TOEIC 15 phút');
      setCode(randomCode('HW'));
      setType('micro_homework');
      setTimeLimit(15);
      setQuestions([]);
      setSelectedEbIds({});
      setSourceMode('error_bank');
    }
  }, [open, preselectedErrorIds, students, errorBank]);

  const handleAddFromErrorBank = () => {
    const picked = errorBank.filter((eb) => selectedEbIds[eb.id]);
    if (picked.length === 0) return;
    const mapped: DraftQuestionInput[] = picked.map((eb) => ({
      part: eb.part,
      source_label: eb.source_label,
      passage_text: eb.passage_text ?? null,
      audio_url: null,
      question_text: eb.question_text,
      options: eb.options,
      correct_option: eb.correct_option,
      explanation: eb.explanation || eb.teacher_note,
      evidence_sentence: eb.evidence_sentence ?? null,
    }));
    setQuestions((prev) => [...prev, ...mapped]);
    setSelectedEbIds({});
  };

  const handleAddManualQuestion = () => {
    if (!mQuestion.trim()) {
      setFormError('Vui lòng nhập nội dung câu hỏi trước khi thêm.');
      return;
    }
    setFormError('');
    setQuestions((prev) => [
      ...prev,
      {
        part: mPart,
        source_label: mSource.trim() || `ETS Q${prev.length + 1}`,
        passage_text: mPassage.trim() || null,
        audio_url: resolveAudioUrl(mAudio.trim() || null, ghReleaseInput || undefined),
        question_text: mQuestion.trim(),
        options: {
          A: mA.trim() || 'Option A',
          B: mB.trim() || 'Option B',
          C: mC.trim() || 'Option C',
          D: mD.trim() || (mPart === 2 ? '(Part 2 không có D)' : 'Option D'),
        },
        correct_option: mCorrect,
        explanation: mExpl.trim(),
        evidence_sentence: mEvidence.trim() || null,
      },
    ]);
    setMQuestion('');
    setMA('');
    setMB('');
    setMC('');
    setMD('');
    setMAudio('');
    setMExpl('');
    setMEvidence('');
  };

  const bulkPreview = useMemo(() => {
    if (!bulkRaw.trim()) return null;
    const opts = {
      defaultPart: bulkDefaultPart,
      defaultAudioBaseUrl: ghReleaseInput.trim() || undefined,
    };
    return bulkFormat === 'text'
      ? parseAssignmentBulkText(bulkRaw, opts)
      : parseAssignmentBulkJson(bulkRaw, opts);
  }, [bulkRaw, bulkFormat, bulkDefaultPart, ghReleaseInput]);

  const handleAddBulkQuestions = () => {
    if (!bulkRaw.trim()) {
      setBulkMessage({
        type: 'error',
        text: 'Vui lòng dán nội dung câu hỏi hoặc bấm "Chèn mẫu" trước.',
      });
      return;
    }
    const opts = {
      defaultPart: bulkDefaultPart,
      defaultAudioBaseUrl: ghReleaseInput.trim() || undefined,
    };
    const res =
      bulkFormat === 'text'
        ? parseAssignmentBulkText(bulkRaw, opts)
        : parseAssignmentBulkJson(bulkRaw, opts);

    if (res.valid.length === 0) {
      setBulkMessage({
        type: 'error',
        text:
          res.errors[0] ||
          'Không nhận diện được câu hỏi hợp lệ. Kiểm tra có đủ các đáp án A, B, C, D và dòng Đáp án đúng.',
      });
      return;
    }

    setFormError('');
    setQuestions((prev) => [...prev, ...res.valid]);
    setBulkRaw('');
    if (res.errors.length > 0) {
      setBulkMessage({
        type: 'success',
        text: `Đã thêm ${res.valid.length} câu vào đề (${res.errors.length} đoạn lỗi bị bỏ qua: ${res.errors[0]}).`,
      });
    } else {
      setBulkMessage({
        type: 'success',
        text: `Đã phân tích và thêm ${res.valid.length} câu vào danh sách đề.`,
      });
    }
  };

  const handleFetchGitHubRelease = async () => {
    if (!ghReleaseInput.trim()) {
      setFormError('Hãy nhập link GitHub Release (VD: https://github.com/user/repo/releases/tag/v1).');
      return;
    }
    setFormError('');
    setGhStatusMsg('');
    setGhFetching(true);
    try {
      const res = await fetchGitHubReleaseAudioAssets(ghReleaseInput);
      const savedBase = saveAudioBaseUrl(res.downloadBaseUrl);
      setGhReleaseInput(savedBase);
      setGhAssets(res.assets);
      if (res.assets.length === 0) {
        setGhStatusMsg(`Release "${res.tagName}" chưa có file audio (.mp3/.wav/.m4a) nào.`);
      } else {
        setGhStatusMsg(
          `Đã tìm thấy ${res.assets.length} file audio trong Release "${res.tagName}". Bấm "Gắn vào câu Part 1–4" để áp dụng tự động.`
        );
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Lỗi đọc GitHub Release.');
    } finally {
      setGhFetching(false);
    }
  };

  const handleApplyGitHubAssetsToQuestions = () => {
    if (ghAssets.length === 0) return;
    setQuestions((prev) => {
      const next = [...prev];
      let aIdx = 0;

      // 1) Attach to existing Part 1-4 questions that don't have audio_url yet
      for (let i = 0; i < next.length && aIdx < ghAssets.length; i++) {
        if (next[i].part <= 4 && !next[i].audio_url) {
          next[i] = { ...next[i], audio_url: ghAssets[aIdx].downloadUrl };
          aIdx += 1;
        }
      }

      // 2) Create new draft listening questions for remaining MP3 clips
      while (aIdx < ghAssets.length) {
        const asset = ghAssets[aIdx];
        const base = asset.name.replace(/\.[^.]+$/, '');
        next.push({
          part: ghTargetPart,
          source_label: base,
          passage_text: null,
          audio_url: asset.downloadUrl,
          question_text: `[Listening Part ${ghTargetPart}] Nghe audio "${base}" và chọn đáp án đúng:`,
          options: {
            A: 'Option A',
            B: 'Option B',
            C: 'Option C',
            D: ghTargetPart === 2 ? '(Part 2 không có D)' : 'Option D',
          },
          correct_option: 'A',
          explanation: '',
          evidence_sentence: null,
        });
        aIdx += 1;
      }
      return next;
    });
    setGhStatusMsg(`Đã gắn ${ghAssets.length} file audio từ GitHub Releases vào đề!`);
  };

  const handleCreateSubmit = async () => {
    if (!title.trim() || !code.trim()) {
      setFormError('Vui lòng nhập tiêu đề và mã bài tập.');
      return;
    }
    if (questions.length === 0) {
      setFormError('Bài tập cần ít nhất 1 câu hỏi.');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      await onCreate(
        {
          code: code.trim().toUpperCase(),
          title: title.trim(),
          type,
          time_limit_minutes: Math.max(1, Number(timeLimit) || 15),
          show_result_immediately: showResultImmediately,
          student_id: studentId || null,
        },
        questions
      );
      onClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Không thể tạo bài tập.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Tạo bài tập & Sinh Link gửi học sinh"
      subtitle="Chọn câu từ Kho Câu yếu, dán Text/JSON hoặc nhập câu Nghe từ GitHub Releases"
      maxWidthClass="max-w-4xl"
    >
      <div className="space-y-5">
        {formError ? (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800">
            {formError}
          </div>
        ) : null}

        {/* Assignment Metadata */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 p-4 bg-slate-50 border border-slate-200 rounded-xl">
          <div className="sm:col-span-5">
            <label className="block text-xs font-medium text-slate-700 mb-1">Tên bài tập *</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">Mã Link *</label>
            <input
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              className="w-full px-3 py-2 text-sm font-mono font-bold bg-white border border-slate-200 rounded-lg uppercase"
            />
          </div>
          <div className="sm:col-span-3">
            <label className="block text-xs font-medium text-slate-700 mb-1">Loại bài</label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as AssignmentType)}
              className="w-full px-2.5 py-2 text-sm bg-white border border-slate-200 rounded-lg"
            >
              <option value="micro_homework">Micro-Homework 15p</option>
              <option value="weakness_drill">Weakness Drill</option>
              <option value="mini_test">Mini Test</option>
              <option value="full_test">Full Test</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">Phút làm bài</label>
            <input
              type="number"
              min={1}
              max={180}
              value={timeLimit}
              onChange={(e) => setTimeLimit(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg tabular-nums"
            />
          </div>

          <div className="sm:col-span-6">
            <label className="block text-xs font-medium text-slate-700 mb-1">Giao cho học sinh</label>
            <select
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
            >
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} (PIN: {s.pin_code})
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-6 flex items-end pb-1">
            <label className="inline-flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showResultImmediately}
                onChange={(e) => setShowResultImmediately(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-blue-600"
              />
              <span className="text-xs font-medium text-slate-700">
                Hiện đáp án & giải thích ngay sau khi học sinh nộp bài
              </span>
            </label>
          </div>
        </div>

        {/* Question Source Tabs */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex bg-slate-100 p-0.5 rounded-lg border border-slate-200">
              <button
                type="button"
                onClick={() => setSourceMode('error_bank')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium ${
                  sourceMode === 'error_bank'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                <Layers className="w-3.5 h-3.5 text-blue-600" />
                <span>Chọn từ Kho Câu yếu ({errorBank.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setSourceMode('bulk')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium ${
                  sourceMode === 'bulk'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                <FileCode2 className="w-3.5 h-3.5 text-emerald-600" />
                <span>Dán hàng loạt Text / JSON</span>
              </button>
              <button
                type="button"
                onClick={() => setSourceMode('manual')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium ${
                  sourceMode === 'manual'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                <Plus className="w-3.5 h-3.5 text-slate-600" />
                <span>Nhập tay từng câu</span>
              </button>
            </div>

            <span className="text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-3 py-1 rounded-full tabular-nums">
              Đã đưa vào đề: {questions.length} câu
            </span>
          </div>

          {sourceMode === 'error_bank' ? (
            <div className="border border-slate-200 rounded-xl p-3 space-y-2.5 bg-white">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-500">
                  Chọn các câu yếu chưa vượt qua để đưa vào bài luyện tập:
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const next: Record<string, boolean> = {};
                      errorBank
                        .filter((eb) => eb.status !== 'mastered')
                        .forEach((eb) => {
                          next[eb.id] = true;
                        });
                      setSelectedEbIds(next);
                    }}
                    className="text-xs font-medium text-blue-600 hover:underline"
                  >
                    Chọn tất cả chưa vượt qua
                  </button>
                  <button
                    type="button"
                    disabled={Object.values(selectedEbIds).every((v) => !v)}
                    onClick={handleAddFromErrorBank}
                    className="px-3 py-1 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-40"
                  >
                    + Thêm vào đề
                  </button>
                </div>
              </div>

              <div className="max-h-48 overflow-y-auto clean-scroll divide-y divide-slate-100 border border-slate-100 rounded-lg">
                {errorBank.map((eb) => (
                  <label
                    key={eb.id}
                    className="flex items-start gap-2.5 px-3 py-2 text-xs hover:bg-slate-50 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(selectedEbIds[eb.id])}
                      onChange={(e) =>
                        setSelectedEbIds((p) => ({ ...p, [eb.id]: e.target.checked }))
                      }
                      className="mt-0.5 rounded border-slate-300 text-blue-600"
                    />
                    <div className="min-w-0 flex-1">
                      <span className="font-bold text-slate-800 mr-1.5">[P{eb.part}]</span>
                      <span className="font-semibold text-slate-700 mr-1.5">
                        {eb.source_label}:
                      </span>
                      <span className="text-slate-600">{eb.question_text}</span>
                    </div>
                  </label>
                ))}
              </div>
            </div>
          ) : null}

          {sourceMode === 'bulk' ? (
            <div className="border border-slate-200 rounded-xl p-3 space-y-2.5 bg-white">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setBulkFormat('text');
                      setBulkMessage(null);
                    }}
                    className={`px-2.5 py-1 text-xs rounded-md font-medium ${
                      bulkFormat === 'text' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    Text (tự nhiên hoặc ---)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setBulkFormat('json');
                      setBulkMessage(null);
                    }}
                    className={`px-2.5 py-1 text-xs rounded-md font-medium ${
                      bulkFormat === 'json' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    JSON
                  </button>
                  <div className="flex items-center gap-1.5 pl-1">
                    <span className="text-[11px] text-slate-500">Part mặc định:</span>
                    <select
                      aria-label="Part mặc định cho văn bản dán hàng loạt"
                      value={bulkDefaultPart}
                      onChange={(e) => setBulkDefaultPart(Number(e.target.value) as ToeicPart)}
                      className="px-2 py-1 text-xs font-semibold border border-slate-200 rounded-md bg-slate-50 text-slate-700"
                    >
                      {PARTS.map((p) => (
                        <option key={p} value={p}>
                          Part {p}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setBulkMessage(null);
                    setBulkRaw(
                      bulkFormat === 'text'
                        ? SAMPLE_ASSIGNMENT_TEXT
                        : JSON.stringify(
                            [
                              {
                                part: 5,
                                source_label: 'ETS 2022 – Test 3 – Q105',
                                question_text:
                                  'The committee reached a _____ decision after reviewing all proposals.',
                                options: {
                                  A: 'unanimous',
                                  B: 'unanimously',
                                  C: 'unanimity',
                                  D: 'unite',
                                },
                                correct_option: 'A',
                                explanation: 'Trước danh từ "decision" cần tính từ "unanimous".',
                              },
                            ],
                            null,
                            2
                          )
                    );
                  }}
                  className="text-xs font-medium text-blue-600 hover:underline"
                >
                  Chèn mẫu
                </button>
              </div>
              <textarea
                rows={6}
                value={bulkRaw}
                onChange={(e) => {
                  setBulkRaw(e.target.value);
                  if (bulkMessage) setBulkMessage(null);
                }}
                placeholder="Dán câu hỏi TOEIC tự nhiên (101. ... (A) ... (B) ... Đáp án: B) hoặc dạng chuẩn Part:/Q:/A:/Correct:, hoặc JSON..."
                className="w-full p-2.5 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
              />

              {bulkPreview ? (
                <div className="text-[11px] space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded-full font-semibold ${
                        bulkPreview.valid.length > 0
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-amber-50 text-amber-700 border border-amber-200'
                      }`}
                    >
                      Nhận diện sẵn sàng: {bulkPreview.valid.length} câu
                    </span>
                    {bulkPreview.errors.length > 0 ? (
                      <span className="text-rose-600 font-medium">
                        {bulkPreview.errors[0]}
                      </span>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {bulkMessage ? (
                <div
                  className={`px-3 py-2 rounded-lg text-xs border ${
                    bulkMessage.type === 'success'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-rose-50 text-rose-700 border-rose-200'
                  }`}
                >
                  {bulkMessage.text}
                </div>
              ) : null}

              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-400">
                  Hỗ trợ cả format `101. ... (A) ... (B) ... Answer: B` và dạng `---`
                </span>
                <button
                  type="button"
                  onClick={handleAddBulkQuestions}
                  className="px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 shrink-0"
                >
                  Phân tích & Thêm vào đề
                </button>
              </div>
            </div>
          ) : null}

          {sourceMode === 'manual' ? (
            <div className="border border-slate-200 rounded-xl p-3.5 space-y-3 bg-white">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">Part</label>
                  <div className="grid grid-cols-7 gap-1">
                    {PARTS.map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setMPart(p)}
                        className={`py-1.5 text-xs font-bold rounded border ${
                          mPart === p
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'bg-white text-slate-700 border-slate-200'
                        }`}
                      >
                        P{p}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Nguồn câu (VD: ETS 2022 – T2 – Q110)
                  </label>
                  <input
                    type="text"
                    value={mSource}
                    onChange={(e) => setMSource(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              {mPart >= 6 ? (
                <textarea
                  rows={2}
                  value={mPassage}
                  onChange={(e) => setMPassage(e.target.value)}
                  placeholder="Đoạn văn Part 6/7..."
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                />
              ) : null}

              {mPart <= 4 ? (
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={mAudio}
                      onChange={(e) => setMAudio(e.target.value)}
                      placeholder="Tên file (VD: q15.mp3), link GitHub Release đầy đủ, hoặc tts://..."
                      className="flex-1 min-w-[220px] px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                    />
                    {ghAssets.length > 0 ? (
                      <select
                        value=""
                        onChange={(e) => {
                          if (e.target.value) setMAudio(e.target.value);
                        }}
                        className="px-2.5 py-1.5 text-xs bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg font-medium"
                      >
                        <option value="">Chọn nhanh từ Release ({ghAssets.length})</option>
                        {ghAssets.map((a) => (
                          <option key={a.downloadUrl} value={a.downloadUrl}>
                            {a.name}
                          </option>
                        ))}
                      </select>
                    ) : null}
                  </div>
                </div>
              ) : null}

              <input
                type="text"
                value={mQuestion}
                onChange={(e) => setMQuestion(e.target.value)}
                placeholder="Nội dung câu hỏi tiếng Anh *"
                className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg"
              />

              <div className="grid grid-cols-2 gap-2">
                {([
                  ['A', mA, setMA],
                  ['B', mB, setMB],
                  ['C', mC, setMC],
                  ['D', mD, setMD],
                ] as const).map(([l, v, setter]) => (
                  <input
                    key={l}
                    type="text"
                    value={v}
                    onChange={(e) => setter(e.target.value)}
                    placeholder={`Đáp án ${l}`}
                    className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                  />
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-medium text-slate-600">Đáp án đúng:</span>
                  {CHOICES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setMCorrect(c)}
                      className={`w-7 h-7 text-xs font-bold rounded border ${
                        mCorrect === c
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white text-slate-700 border-slate-200'
                      }`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={mExpl}
                  onChange={(e) => setMExpl(e.target.value)}
                  placeholder="Giải thích ngắn gọn..."
                  className="sm:col-span-2 px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleAddManualQuestion}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Thêm câu này vào đề</span>
                </button>
              </div>
            </div>
          ) : null}
        </div>

        {/* GitHub Releases Audio Batch Importer Bar */}
        <div className="p-3.5 bg-emerald-50/60 border border-emerald-200 rounded-xl space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-emerald-950 inline-flex items-center gap-1.5">
              <FolderGit2 className="w-4 h-4 text-emerald-700" />
              <span>Nhập nhanh hàng loạt file MP3 từ GitHub Releases</span>
            </div>
            <span className="text-[11px] text-emerald-800">
              Không cần thẻ tín dụng • Tự động đọc danh sách file .mp3 từ Release Public
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={ghReleaseInput}
              onChange={(e) => setGhReleaseInput(e.target.value)}
              placeholder="Dán link GitHub Release (VD: https://github.com/user/toeic-clips/releases/tag/ets22-t1)"
              className="flex-1 min-w-[240px] px-3 py-1.5 text-xs bg-white border border-emerald-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
            <button
              type="button"
              disabled={ghFetching}
              onClick={() => void handleFetchGitHubRelease()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-900 bg-white border border-emerald-300 rounded-lg hover:bg-emerald-100 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${ghFetching ? 'animate-spin' : ''}`} />
              <span>{ghFetching ? 'Đang lấy file...' : 'Lấy danh sách MP3'}</span>
            </button>
          </div>

          {ghStatusMsg ? (
            <div className="text-xs text-emerald-900 font-medium">{ghStatusMsg}</div>
          ) : null}

          {ghAssets.length > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-emerald-200/70">
              <div className="flex flex-wrap items-center gap-1 max-w-xl">
                {ghAssets.slice(0, 6).map((a) => (
                  <span
                    key={a.downloadUrl}
                    className="px-2 py-0.5 text-[11px] bg-white border border-emerald-200 rounded text-emerald-800 font-mono"
                  >
                    {a.name}
                  </span>
                ))}
                {ghAssets.length > 6 ? (
                  <span className="text-[11px] text-emerald-700 font-medium">
                    +{ghAssets.length - 6} file nữa
                  </span>
                ) : null}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <select
                  value={ghTargetPart}
                  onChange={(e) => setGhTargetPart(Number(e.target.value) as 1 | 2 | 3 | 4)}
                  className="px-2 py-1 text-xs bg-white border border-emerald-300 rounded-lg font-medium"
                >
                  <option value={1}>Part 1</option>
                  <option value={2}>Part 2</option>
                  <option value={3}>Part 3</option>
                  <option value={4}>Part 4</option>
                </select>
                <button
                  type="button"
                  onClick={handleApplyGitHubAssetsToQuestions}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700"
                >
                  Gắn vào câu Part 1–4 ({ghAssets.length})
                </button>
              </div>
            </div>
          ) : null}
        </div>

        {/* Selected Questions Preview */}
        {questions.length > 0 ? (
          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-slate-600">
              Danh sách câu hỏi trong đề ({questions.length} câu):
            </div>
            <div className="max-h-36 overflow-y-auto clean-scroll divide-y divide-slate-100 border border-slate-200 rounded-xl">
              {questions.map((q, idx) => (
                <div
                  key={`${q.source_label}-${idx}`}
                  className="flex items-center justify-between gap-2 px-3 py-2 text-xs bg-white"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="truncate">
                      <b>#{idx + 1} [P{q.part}]</b> {q.source_label} — {q.question_text} (Đúng:{' '}
                      <b className="text-emerald-700">{q.correct_option}</b>)
                    </span>
                    {q.audio_url ? (
                      <span className="px-1.5 py-0.5 text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200 rounded shrink-0">
                        Audio ✓
                      </span>
                    ) : q.part <= 4 ? (
                      <span className="px-1.5 py-0.5 text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200 rounded shrink-0">
                        Chưa có Audio
                      </span>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setQuestions((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="p-1 text-slate-400 hover:text-rose-600 shrink-0"
                    title="Bỏ câu này"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={saving || questions.length === 0}
            onClick={handleCreateSubmit}
            className="inline-flex items-center gap-1.5 px-5 py-2 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-40"
          >
            <Check className="w-4 h-4" />
            <span>{saving ? 'Đang tạo...' : 'Tạo Link gửi học sinh'}</span>
          </button>
        </div>
      </div>
    </Modal>
  );
};
