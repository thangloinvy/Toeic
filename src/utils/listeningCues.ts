export interface ListeningCue {
  start: number;
  text: string;
}

// Teachers enter one [mm:ss.sss] line per utterance, relative to the shared audio file.
// Never infer word timings from text length or reuse approximate question markers.
export function parseListeningCues(script?: string | null): ListeningCue[] {
  if (!script?.trimStart().startsWith('[')) return [];
  const cues: ListeningCue[] = [];
  for (const line of script.trim().split(/\r?\n/)) {
    if (!line.trim()) continue;
    const match = /^\s*\[(\d{1,3}):([0-5]\d(?:[.,]\d{1,3})?)\]\s*(.+)$/.exec(line);
    if (!match || !match[3].trim()) return [];
    const start = Number(match[1]) * 60 + Number(match[2].replace(',', '.'));
    if (start <= (cues.at(-1)?.start ?? -1)) return [];
    cues.push({ start, text: match[3].trim() });
  }
  return cues;
}

export function listeningText(script: string) {
  const cues = parseListeningCues(script);
  return cues.length ? cues.map(c => c.text).join('\n') : script;
}

export function currentListeningCue(cues: readonly ListeningCue[], time: number, duration: number) {
  if (!Number.isFinite(duration) || time >= duration || time < 0) return -1;
  for (let i = cues.length - 1; i >= 0; i--) {
    if (time >= cues[i].start) return i;
  }
  return -1;
}
