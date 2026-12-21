import type { SpeakingAttemptRecord, SpeakingSubmissionRecord } from '../../types/speaking';
import { speakEnglishWord } from '../../utils/vocabStudy';
import { TimestampedAudioReviewer } from './TimestampedAudioReviewer';

export function SpeakingPractice({ selected, submission, phrase }: {
  selected: SpeakingAttemptRecord; submission: SpeakingSubmissionRecord; phrase?: string;
}) {
  const previous = submission.attempts.filter(a => a.attempt_number < selected.attempt_number)
    .sort((a, b) => b.attempt_number - a.attempt_number)[0];
  const notes = submission.timestamp_notes ?? [];
  const relevant = notes.filter(n => n.attempt_number === selected.attempt_number ||
    n.attempt_number === previous?.attempt_number).sort((a,b) => b.attempt_number - a.attempt_number);
  const sound = relevant.find(n => n.category === 'pronunciation' || n.category === 'intonation');
  const fluency = relevant.find(n => n.category === 'fluency');
  const model = sound?.error_word_or_phrase || phrase;
  const delta = typeof selected.external_score_pct === 'number' && typeof previous?.external_score_pct === 'number' &&
    previous.source_type === selected.source_type ? Math.round((selected.external_score_pct - previous.external_score_pct) * 10) / 10 : null;
  return <div className="space-y-3 text-sm">
    <TimestampedAudioReviewer key={selected.attempt_number} recordingUrl={selected.recording_url}
      sourceType={selected.source_type} externalScorePct={selected.external_score_pct}
      resultScreenshotUrl={selected.result_screenshot_url} attemptNumber={selected.attempt_number}
      timestampNotes={notes.filter(n => n.attempt_number === selected.attempt_number)} viewerRole="student" />
    {previous && <details className="p-3 rounded-xl border border-fc-selected-border">
      <summary className="font-bold cursor-pointer text-fc-pressed">So sánh với lần {previous.attempt_number} · {new Date(previous.submitted_at).toLocaleDateString('vi-VN')}
        {delta !== null && ' · Điểm nguồn ngoài ' + (delta > 0 ? '+' : '') + delta + ' điểm phần trăm'}</summary>
      <TimestampedAudioReviewer key={previous.attempt_number} recordingUrl={previous.recording_url}
        sourceType={previous.source_type} externalScorePct={previous.external_score_pct}
        resultScreenshotUrl={previous.result_screenshot_url} attemptNumber={previous.attempt_number}
        timestampNotes={notes.filter(n => n.attempt_number === previous.attempt_number)} viewerRole="student" />
    </details>}
    <section className="bg-fc-selected p-4 rounded-xl space-y-2 text-fc-pressed">
      <h3 className="font-bold">Luyện cho bản thu tiếp theo</h3>
      {sound && <p>Lần {sound.attempt_number} · {sound.formatted_time} · {sound.comment} {sound.phonetic_or_fix}</p>}
      {model && <button type="button" className="bg-white rounded-lg px-3 py-2 text-left" onClick={() => speakEnglishWord(model, .8)}>
        Nghe chậm · {model}
      </button>}
      <p>Đọc chậm hai lần, nhấn trọng âm rồi nói cả câu ở tốc độ tự nhiên. Nghe lại âm cuối.</p>
      <p>{fluency && 'Lần ' + fluency.attempt_number + ' · ' + fluency.formatted_time + ' · ' + fluency.comment + ' '}
        Nói lại cùng ý trong 30 giây rồi 20 giây. So sánh số lần ngập ngừng ở hai bản thu.</p>
    </section>
  </div>;
}
