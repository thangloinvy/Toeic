import { dialogueMachine } from './dialogueMachine';
import { describeMachineMermaid, type MachineDomain } from './core';
import { examPortalMachine, examPreReadMachine } from './examLifecycleMachine';
import { readingSectionMachineSpec } from './readingSectionMachine';
import { fluency432Machine, speakingPart2Machine } from './speakingTimerMachine';
import { unifiedWorkflowMachine } from './unifiedWorkflowMachine';

export interface MachineRegistryEntry {
  readonly id: string;
  readonly title: string;
  readonly domain: MachineDomain;
  readonly kind: 'executable' | 'documented';
  readonly files: readonly string[];
  readonly states: readonly string[];
  readonly invariants: readonly string[];
  readonly mermaid: string;
}

function buildEntryFromCompiled(
  kind: 'executable' | 'documented',
  machine: {
    readonly id: string;
    readonly title: string;
    readonly domain: MachineDomain;
    readonly files: readonly string[];
    readonly invariants: readonly string[];
    readonly initialState: { readonly status: string };
    readonly states: Record<string, { readonly label?: string; readonly description: string; readonly allowedNext: readonly string[] }>;
  }
): MachineRegistryEntry {
  return {
    id: machine.id,
    title: machine.title,
    domain: machine.domain,
    kind,
    files: machine.files,
    states: Object.keys(machine.states),
    invariants: machine.invariants,
    mermaid: describeMachineMermaid(machine),
  };
}

/**
 * Complete catalog of all State Machines governing this application.
 * Elevated so UX (zero impossible states / StrictMode timer drift),
 * DX (single source of truth), and AX (instant AI codebase orientation) stay aligned.
 */
export const ALL_APP_STATE_MACHINES: readonly MachineRegistryEntry[] = [
  // ---- A. Executable Runtime Machines (Live-wired into components) ----
  buildEntryFromCompiled('executable', readingSectionMachineSpec),
  buildEntryFromCompiled('executable', dialogueMachine),
  buildEntryFromCompiled('executable', speakingPart2Machine),
  buildEntryFromCompiled('executable', fluency432Machine),
  buildEntryFromCompiled('executable', examPreReadMachine),
  buildEntryFromCompiled('documented', examPortalMachine),
  buildEntryFromCompiled('executable', unifiedWorkflowMachine),

  // ---- B. Documented Domain State Machines (Already isolated in dedicated pure engines) ----
  {
    id: 'error-bank-transfer-mastery',
    title: 'Error Bank 24h Spacing Lock & 2-Day Transfer Mastery',
    domain: 'pedagogy',
    kind: 'documented',
    files: ['src/utils/transferMasteryEngine.ts', 'src/types/index.ts'],
    states: ['new', 'reviewing', 'resolved', 'mastered', 'relapsed'],
    invariants: [
      'Error Bank items lock re-review for 24h (`SPACING_LOCK_HOURS = 24`) unless early-unlocked by Teacher.',
      'Wrong after prior pass demotes `resolved` / `mastered` -> `relapsed` (Priority #1 in Lesson Agenda).',
    ],
    mermaid: `%% error-bank-transfer-mastery\nstateDiagram-v2\n  [*] --> new\n  new --> reviewing\n  new --> resolved\n  reviewing --> resolved\n  resolved --> mastered\n  resolved --> relapsed\n  mastered --> relapsed\n  relapsed --> reviewing`,
  },
  {
    id: 'speed-reading-3-mode-player',
    title: 'Speed Reading 3-Stage Player (Pacer / Timed WPM / Skim & Scan)',
    domain: 'speed_reading',
    kind: 'documented',
    files: [
      'src/components/speed-reading/SpeedReadingPlayer.tsx',
      'src/utils/speedReadingEngine.ts',
    ],
    states: [
      'guided_pacer',
      'timed_ready',
      'timed_reading',
      'timed_suspicious_guard',
      'timed_quiz',
      'timed_result',
      'scan_preview_prompt',
      'scan_scanning',
      'scan_graded',
      'completed_all',
    ],
    invariants: [
      'Suspiciously fast reading (< realistic WPM threshold) pauses in `suspicious_guard` before revealing closed-book quiz.',
      'Client quiz keys may be hidden; final grading runs server-side via RPC.',
    ],
    mermaid: `%% speed-reading-3-mode-player\nstateDiagram-v2\n  [*] --> guided_pacer\n  guided_pacer --> timed_ready\n  timed_ready --> timed_reading\n  timed_reading --> timed_suspicious_guard\n  timed_reading --> timed_quiz\n  timed_suspicious_guard --> timed_quiz\n  timed_quiz --> timed_result\n  timed_result --> scan_preview_prompt\n  scan_preview_prompt --> scan_scanning\n  scan_scanning --> scan_graded\n  scan_graded --> completed_all`,
  },
  {
    id: 'daily-guided-session-3-stage',
    title: 'Daily Guided Session 3-Stage Funnel (10 Vocab -> 5 Errors -> 2 Reflexes)',
    domain: 'pedagogy',
    kind: 'documented',
    files: [
      'src/utils/dailySessionPlanner.ts',
      'src/components/student/DailyGuidedSessionModal.tsx',
    ],
    states: ['summary', 'vocab_warmup', 'error_lock', 'reflex_boost', 'all_clear'],
    invariants: [
      'Caps strictly at 10 vocab, 5 spaced/relapsed errors, and 2 speed/vocab reflexes per day.',
      'Empty stages skip automatically; completing all active stages transitions to `all_clear`.',
    ],
    mermaid: `%% daily-guided-session-3-stage\nstateDiagram-v2\n  [*] --> summary\n  summary --> vocab_warmup\n  vocab_warmup --> error_lock\n  error_lock --> reflex_boost\n  reflex_boost --> all_clear`,
  },
  {
    id: 'vocab-srs-progressive-reveal',
    title: 'Vocab SRS Progressive Reveal & SM-2 Card Queue',
    domain: 'vocab',
    kind: 'documented',
    files: [
      'src/components/student/StudentVocabPortal.tsx',
      'src/utils/flashcardClozeMasker.ts',
      'src/utils/srs.ts',
    ],
    states: ['idle', 'studying_step_0', 'studying_step_1', 'studying_step_2', 'studying_step_3', 'done'],
    invariants: [
      'Each study card reveals progressively: 0 (prompt + cloze) -> 1 (phonetic/pos) -> 2 (example/media) -> 3 (full meaning + SM-2 rating).',
    ],
    mermaid: `%% vocab-srs-progressive-reveal\nstateDiagram-v2\n  [*] --> idle\n  idle --> studying_step_0\n  studying_step_0 --> studying_step_1\n  studying_step_1 --> studying_step_2\n  studying_step_2 --> studying_step_3\n  studying_step_3 --> studying_step_0\n  studying_step_3 --> done`,
  },
  {
    id: 'vocab-arcade-round-lifecycle',
    title: 'Vocabulary Arcade Games (Match / Gravity / Word Search)',
    domain: 'vocab',
    kind: 'documented',
    files: [
      'src/components/vocab/arcade/VocabMatchGame.tsx',
      'src/components/shared/UnifiedMatchingBoard.tsx',
      'src/components/vocab/arcade/VocabGravityGame.tsx',
      'src/components/vocab/arcade/WordSearchGame.tsx',
    ],
    states: ['playing', 'paused', 'summary'],
    invariants: [
      'Unified `InteractiveMatchTile` handles drag-and-drop & click-to-pair across both Vocab Arcade and Extensive Reading.',
    ],
    mermaid: `%% vocab-arcade-round-lifecycle\nstateDiagram-v2\n  [*] --> playing\n  playing --> paused\n  paused --> playing\n  playing --> summary\n  summary --> playing`,
  },
  {
    id: 'listening-redo-2-step-dictation',
    title: 'Listening Redo 2-Step Ear Training (Smart Loop Dictation -> Blocker Elimination)',
    domain: 'exam',
    kind: 'documented',
    files: [
      'src/components/student/listening-redo/StudentListeningRedoPlayer.tsx',
      'src/utils/listeningErrorAnalyzer.ts',
    ],
    states: ['step1_dictation', 'step2_choose_without_trap', 'completed'],
    invariants: [
      'Step 1 partial/full dictation unlocks Step 2; missed attempts count toward first-try accuracy telemetry.',
    ],
    mermaid: `%% listening-redo-2-step-dictation\nstateDiagram-v2\n  [*] --> step1_dictation\n  step1_dictation --> step2_choose_without_trap\n  step2_choose_without_trap --> completed`,
  },
  {
    id: 'structure-clinic-4-stage-gate',
    title: 'Structure Clinic 4-Stage Guided Mastery Gate',
    domain: 'writing',
    kind: 'documented',
    files: [
      'src/components/writing/clinic/StudentStructureClinicPlayer.tsx',
      'src/utils/adaptiveMasteryGate.ts',
    ],
    states: [
      'stage1_theory',
      'stage2_adaptive_concept_gate',
      'stage3_xray_error_doctor',
      'stage4_sentence_composer',
      'submitted',
    ],
    invariants: [
      'Stage 2 requires streak mastery (`isMasteryGateComplete`) before unlocking Stage 3 & 4.',
      'Stage 3 X-Ray diffs & Stage 4 Sentence Composer validate anti-paste & trap rules.',
    ],
    mermaid: `%% structure-clinic-4-stage-gate\nstateDiagram-v2\n  [*] --> stage1_theory\n  stage1_theory --> stage2_adaptive_concept_gate\n  stage2_adaptive_concept_gate --> stage3_xray_error_doctor\n  stage3_xray_error_doctor --> stage4_sentence_composer\n  stage4_sentence_composer --> submitted`,
  },
  {
    id: 'portal-auth-and-authoring-wizards',
    title: 'Dual Portal Routing/Auth Session & Teacher Authoring Import Wizards',
    domain: 'portal',
    kind: 'documented',
    files: [
      'src/App.tsx',
      'src/components/teacher/TeacherShell.tsx',
      'src/components/student/StudentHub.tsx',
      'src/components/SmartBulkImportModal.tsx',
      'src/components/teacher/reading/ReadingBookHealthModal.tsx',
    ],
    states: [
      'checking_auth',
      'unauthenticated',
      'authenticated_workspace',
      'wizard_input',
      'wizard_preview',
      'wizard_applying',
    ],
    invariants: [
      'Teacher portal (`Supabase Auth`) and Student portal (`PIN + x-student-token`) maintain strict session isolation.',
      'Wizard input -> preview -> atomic apply preserves real student submissions and runs WebP/book-structure guards before saving.',
    ],
    mermaid: `%% portal-auth-and-authoring-wizards\nstateDiagram-v2\n  [*] --> checking_auth\n  checking_auth --> unauthenticated\n  checking_auth --> authenticated_workspace\n  unauthenticated --> authenticated_workspace\n  wizard_input --> wizard_preview\n  wizard_preview --> wizard_input\n  wizard_preview --> wizard_applying`,
  },
];

export function generateRegistryMermaidSummary(): string {
  return ALL_APP_STATE_MACHINES.map(
    (entry) => `### ${entry.title} (\`${entry.id}\`)\n\n\`\`\`mermaid\n${entry.mermaid}\n\`\`\``
  ).join('\n\n');
}
