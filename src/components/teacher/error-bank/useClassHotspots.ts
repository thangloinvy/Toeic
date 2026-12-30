import { useMemo } from 'react';
import { ErrorBankRecord, StudentRecord, ToeicPart } from '../../../types';
import { getErrorTaughtState, type ErrorTaughtMap } from '../../../utils/errorTaughtStore';
import { buildStudentRoster, describePickedOption, type PickedOptionInfo } from '../../../utils/errorBankInsights';
import { type ClassHotspotGroup } from './errorBankTabTypes';

interface Options {
  search: string;
  scopedErrorBank: ErrorBankRecord[];
  removedByRegradeIds: Record<string, boolean>;
  partFilter: "all" | ToeicPart;
  scopedStudentMap: Map<string, StudentRecord>;
  hotspotMultiOnly: boolean;
  scopedStudents: StudentRecord[];
  taughtMap: ErrorTaughtMap;
}

export function useClassHotspots({ search, scopedErrorBank, removedByRegradeIds, partFilter, scopedStudentMap, hotspotMultiOnly,
  scopedStudents, taughtMap }: Options) {
  // Mode B: Group active errors across scoped students to discover Class Common Traps
  const classHotspots = useMemo<ClassHotspotGroup[]>(() => {
    const qLower = search.trim().toLowerCase();
    const groups = new Map<string, ErrorBankRecord[]>();

    for (const eb of scopedErrorBank) {
      if (eb.status === 'mastered' || removedByRegradeIds[eb.id]) continue;
      if (partFilter !== 'all' && eb.part !== partFilter) continue;
      if (qLower) {
        const hay = `${eb.source_label} ${eb.question_text} ${eb.explanation}`.toLowerCase();
        if (!hay.includes(qLower)) continue;
      }
      const key =
        eb.question_id ||
        `txt::${eb.part}::${eb.question_text.trim().toLowerCase().slice(0, 120)}`;
      const arr = groups.get(key) ?? [];
      arr.push(eb);
      groups.set(key, arr);
    }

    const out: ClassHotspotGroup[] = [];
    for (const [key, items] of groups.entries()) {
      const rep = items[0];
      const byStu = new Map<
        string,
        {
          student: StudentRecord;
          pickedOption: string;
          pickInfo: PickedOptionInfo;
          wrongCount: number;
        }
      >();
      const wrongOptFreq = new Map<string, number>();
      let totalMissCount = 0;

      for (const eb of items) {
        const stu = scopedStudentMap.get(eb.student_id);
        if (!stu) continue;
        totalMissCount += Math.max(1, eb.wrong_count ?? 1);
        const picked =
          (eb.last_selected_option ?? eb.selected_option ?? '').trim() || '—';
        if (picked !== '—' && picked !== eb.correct_option) {
          wrongOptFreq.set(picked, (wrongOptFreq.get(picked) ?? 0) + 1);
        }
        if (!byStu.has(stu.id)) {
          byStu.set(stu.id, {
            student: stu,
            pickedOption: picked,
            pickInfo: describePickedOption(eb),
            wrongCount: Math.max(1, eb.wrong_count ?? 1),
          });
        }
      }

      const uniqueStudents = Array.from(byStu.values());
      if (uniqueStudents.length === 0) continue;

      let topWrongOption: string | null = null;
      let topWrongCount = 0;
      for (const [opt, cnt] of wrongOptFreq.entries()) {
        if (cnt > topWrongCount) {
          topWrongOption = opt;
          topWrongCount = cnt;
        }
      }

      out.push({
        key,
        questionId: rep.question_id ?? null,
        part: rep.part,
        sourceLabel: rep.source_label,
        questionText: rep.question_text,
        options: rep.options,
        correctOption: rep.correct_option,
        passageText: rep.passage_text ?? null,
        audioScript: rep.audio_script ?? null,
        audioUrl: rep.audio_url ?? null,
        explanation: rep.explanation,
        evidenceSentence: rep.evidence_sentence ?? null,
        items,
        uniqueStudents,
        topWrongOption,
        topWrongCount,
        totalMissCount,
      });
    }

    return out.sort((a, b) => {
      if (b.uniqueStudents.length !== a.uniqueStudents.length) {
        return b.uniqueStudents.length - a.uniqueStudents.length;
      }
      return b.totalMissCount - a.totalMissCount;
    });
  }, [scopedErrorBank, scopedStudentMap, partFilter, search]);

  const multiStudentHotspotsCount = useMemo(
    () => classHotspots.filter((h) => h.uniqueStudents.length >= 2).length,
    [classHotspots]
  );

  const visibleClassHotspots = useMemo(
    () =>
      hotspotMultiOnly
        ? classHotspots.filter((h) => h.uniqueStudents.length >= 2)
        : classHotspots,
    [classHotspots, hotspotMultiOnly]
  );

  const hotspotCountByStudent = useMemo(() => {
    const map = new Map<string, number>();
    for (const h of classHotspots) {
      if (h.uniqueStudents.length < 2) continue;
      for (const u of h.uniqueStudents) {
        map.set(u.student.id, (map.get(u.student.id) ?? 0) + 1);
      }
    }
    return map;
  }, [classHotspots]);

  const studentRoster = useMemo(
    () =>
      buildStudentRoster({
        students: scopedStudents,
        errors: scopedErrorBank.filter((e) => !removedByRegradeIds[e.id]),
        isTaught: (eb) => getErrorTaughtState(eb, taughtMap).taught,
        hotspotCountByStudent,
      }),
    [scopedStudents, scopedErrorBank, removedByRegradeIds, taughtMap, hotspotCountByStudent]
  );

  return { classHotspots, multiStudentHotspotsCount, studentRoster, visibleClassHotspots };
}
