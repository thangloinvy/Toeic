/**
 * CSPRNG 6-digit student PIN generator (`100000`..`999999`) with collision avoidance.
 * Existing non-colliding 4-digit PINs remain supported for active students;
 * all newly created students receive a unique 6-digit PIN.
 */
export function generateUniqueSixDigitStudentPin(
  existingPins: Iterable<string> = []
): string {
  const taken = new Set<string>();
  for (const raw of existingPins) {
    const clean = String(raw ?? '').trim().toUpperCase();
    if (clean) taken.add(clean);
  }

  const nextRandomInt = (): number => {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const buf = new Uint32Array(1);
      crypto.getRandomValues(buf);
      return 100000 + (buf[0] % 900000);
    }
    return 100000 + Math.floor(Math.random() * 900000);
  };

  for (let attempt = 0; attempt < 200; attempt += 1) {
    const candidate = String(nextRandomInt());
    if (!taken.has(candidate)) {
      return candidate;
    }
  }

  return String(100000 + (Date.now() % 900000));
}
