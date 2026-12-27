export function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('vi')
    .replaceAll('đ', 'd')
    .trim();
}

/** Match all words, even when they appear in separate fields or in a different order. */
export function matchesSearch(query: string, ...fields: (string | null | undefined)[]): boolean {
  if (!query) return true;
  const text = normalizeSearchText(fields.join(' '));
  return query.split(/\s+/).every(word => text.includes(word));
}
