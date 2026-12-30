import { useMemo } from 'react';
import { type GitHubReleaseAsset } from '../../../services/audioUrlService';
import { resolveQuestionRealAudioAndScript } from '../../../utils/questionAudioResolver';
import { AssignmentRecord, AssignmentTrack, ClassRecord, DrillPresetConfig, ErrorBankRecord, QuestionRecord, StudentRecord } from '../../../types';
import { resolveQuestionAudioUrl } from '../../../utils/audioSourceResolver';
import { resolveListeningScript } from '../../../utils/listeningScriptParser';
import { type ClassHotspotGroup } from './errorBankTabTypes';
import type { ListeningRedoCandidateInput } from '../listening-redo/AssignListeningRedoModal';
import type { WorkspaceQuestionLookup } from '../../../utils/questionAudioResolver';

interface Options {
  onCreateDrillFromPreset: ((preset: DrillPresetConfig) => void) | undefined;
  onBuildDrillFromErrorIds: (ids: string[]) => void;
  resolveActiveTrackForDrill: (items: ErrorBankRecord[]) => AssignmentTrack;
  activeStudent: StudentRecord | null;
  listeningRedoSeedIds: string[] | null;
  activeStudentErrors: ErrorBankRecord[];
  selectedIdList: string[];
  scriptOverrides: Record<string, string>;
  audioUrlOverrides: Record<string, string>;
  workspaceQuestionLookup: WorkspaceQuestionLookup;
  githubAssets: GitHubReleaseAsset[];
  assignments: AssignmentRecord[];
  questions: QuestionRecord[];
  individualSubView: "questions" | "skills" | "history";
  filtered: ErrorBankRecord[];
  selectedIds: Record<string, boolean>;
  classHotspots: ClassHotspotGroup[];
  selectedClassId: string;
  classes: ClassRecord[];
}

export function useErrorDrillAssignments({ onCreateDrillFromPreset, onBuildDrillFromErrorIds, resolveActiveTrackForDrill, activeStudent,
  listeningRedoSeedIds, activeStudentErrors, selectedIdList, scriptOverrides, audioUrlOverrides,
  workspaceQuestionLookup, githubAssets, assignments, questions, individualSubView, filtered,
  selectedIds, classHotspots, selectedClassId, classes }: Options) {
  const launchLockedDrill = (preset: DrillPresetConfig) => {
    if (onCreateDrillFromPreset) {
      onCreateDrillFromPreset(preset);
    } else {
      onBuildDrillFromErrorIds(preset.errorBankIds);
    }
  };

  const listeningRedoCandidatesForActiveStudent = useMemo<
    ListeningRedoCandidateInput[]
  >(() => {
    if (!activeStudent) return [];
    const pool =
      listeningRedoSeedIds && listeningRedoSeedIds.length > 0
        ? activeStudentErrors.filter(
            (e) => listeningRedoSeedIds.includes(e.id) && e.part <= 4
          )
        : selectedIdList.length > 0
          ? activeStudentErrors.filter(
              (e) => selectedIdList.includes(e.id) && e.part <= 4
            )
          : activeStudentErrors.filter(
              (e) => e.status !== 'mastered' && e.part <= 4
            );

    return pool.map((item, idx) => {
      const overrideScript =
        scriptOverrides[item.id] !== undefined
          ? scriptOverrides[item.id]
          : item.audio_script ?? null;
      const overrideAudio =
        audioUrlOverrides[item.id] !== undefined
          ? audioUrlOverrides[item.id]
          : item.audio_url ?? null;
      const crossMedia = resolveQuestionRealAudioAndScript(
        {
          id: item.id,
          question_id: item.question_id,
          part: item.part,
          source_label: item.source_label,
          question_text: item.question_text,
          audio_url: overrideAudio,
          audio_script: overrideScript,
        },
        workspaceQuestionLookup,
        githubAssets
      );
      const resolvedTier4 = resolveQuestionAudioUrl(
        {
          id: item.id,
          question_id: item.question_id,
          assignment_id: item.assignment_id,
          group_id: item.group_id,
          part: item.part,
          source_label: item.source_label,
          question_text: item.question_text,
          audio_url: overrideAudio ?? crossMedia.audioUrl,
          audio_script: overrideScript,
        },
        assignments,
        {
          allQuestions: questions,
          workspaceLookup: workspaceQuestionLookup,
          githubAssets,
        }
      );
      const rawScript =
        overrideScript?.trim() || crossMedia.inheritedScript || null;
      const effectiveAudioUrl = resolvedTier4 ?? crossMedia.audioUrl ?? overrideAudio ?? null;
      const resolved = resolveListeningScript({
        part: item.part,
        group_id: item.group_id,
        question_text: item.question_text,
        passage_text: item.passage_text,
        audio_script: rawScript,
        audio_url: effectiveAudioUrl,
        explanation: item.explanation,
        options: item.options,
      });

      return {
        question_id: item.question_id || item.id,
        question_order: idx + 1,
        part: item.part,
        part_label: `Part ${item.part} · ${item.source_label || `Câu #${idx + 1}`}`,
        audio_url: effectiveAudioUrl,
        audio_script: resolved.script || rawScript || '',
        passage_text: item.passage_text ?? null,
        evidence_sentence: item.evidence_sentence ?? null,
        question_text: item.question_text,
        options: item.options ?? {},
        correct_option: item.correct_option,
        original_wrong_option:
          item.last_selected_option ?? item.selected_option ?? null,
        explanation: item.explanation ?? null,
        source_label: item.source_label ?? null,
      };
    });
  }, [
    activeStudent,
    listeningRedoSeedIds,
    selectedIdList,
    activeStudentErrors,
    scriptOverrides,
    audioUrlOverrides,
    workspaceQuestionLookup,
    githubAssets,
  ]);

  const redoCandidates = (individualSubView === 'questions' ? filtered : activeStudentErrors)
    .filter((item) => item.status !== 'mastered' &&
      (individualSubView !== 'questions' || !selectedIdList.length || selectedIds[item.id]));

  const handleBuildHotspotDrill = (hotspot: ClassHotspotGroup) => {
    const stuIds = hotspot.uniqueStudents.map((u) => u.student.id);
    if (stuIds.length === 0) return;
    const stuNames = hotspot.uniqueStudents
      .slice(0, 3)
      .map((u) => u.student.name)
      .join(', ');
    const moreSuffix =
      hotspot.uniqueStudents.length > 3
        ? ` +${hotspot.uniqueStudents.length - 3} bạn`
        : '';

    launchLockedDrill({
      title: `Ôn Điểm nóng (${hotspot.sourceLabel}) — Cho ${stuNames}${moreSuffix}`,
      timeLimitMinutes: 10,
      errorBankIds: [hotspot.items[0].id],
      studentId: stuIds[0],
      assignedStudentIds: stuIds,
      lockToAssignedStudents: true,
      track: resolveActiveTrackForDrill(hotspot.items),
    });
  };

  const handleBuildAllMultiHotspotsDrill = () => {
    const multi = classHotspots.filter((h) => h.uniqueStudents.length >= 2);
    if (multi.length === 0) return;
    const repIds = multi.map((h) => h.items[0].id);
    const affectedStuIds = Array.from(
      new Set(
        multi.flatMap((h) => h.uniqueStudents.map((u) => u.student.id))
      )
    );
    const clsName =
      selectedClassId !== 'all'
        ? classes.find((c) => c.id === selectedClassId)?.name ?? 'Lớp'
        : 'Các bạn bị sai';

    launchLockedDrill({
      title: `Chữa Điểm nóng ${clsName} (${multi.length} câu hay sai chung)`,
      timeLimitMinutes: Math.max(10, multi.length * 2),
      errorBankIds: repIds,
      studentId: affectedStuIds[0],
      assignedStudentIds: affectedStuIds,
      lockToAssignedStudents: true,
      track: resolveActiveTrackForDrill(multi.flatMap((m) => m.items)),
    });
  };

  return { handleBuildAllMultiHotspotsDrill, redoCandidates,
    handleBuildHotspotDrill, listeningRedoCandidatesForActiveStudent };
}
