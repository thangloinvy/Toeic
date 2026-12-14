/** Brand artwork, not a chart: no scores or data are encoded here.
 * Inline geometry keeps this available offline and avoids downloading an asset. */
export function ScoreSignal({ compact = false }: { compact?: boolean }) {
  const marks = Array.from({ length: 25 }, (_, i) => {
    const x = 18 + i * 13;
    const length = i % 6 === 0 ? 20 : i % 3 === 0 ? 13 : 7;
    return `M${x} 24 v${length}`;
  }).join(' ');

  return (
    <div className={`atelier-signal${compact ? ' atelier-signal--compact' : ''}`} aria-hidden="true">
      <svg viewBox={compact ? '0 58 360 132' : '0 0 360 246'} fill="none" preserveAspectRatio="xMidYMid slice" focusable="false">
        <path d="M0 0h360v246H0z" fill="var(--atelier-art-field)" />
        <path d="M0 173h360M0 69h360M82 0v246M280 0v246" stroke="var(--atelier-art-grid)" strokeDasharray="3 5" />
        <circle cx="273" cy="123" r="71" fill="var(--atelier-art-night)" />
        <circle cx="273" cy="123" r="59" stroke="var(--atelier-art-chalk)" strokeOpacity=".55" />
        <path d="M29 175h57v-26h57v-26h57V97h57V71h74" stroke="var(--atelier-art-night)" strokeWidth="27" strokeLinejoin="miter" />
        <path d="M29 175h57v-26h57v-26h57V97h57V71h74" stroke="var(--atelier-art-chalk)" strokeWidth="2.5" strokeLinejoin="miter" />
        <path d="M29 175h57v-26h57v-26" stroke="var(--atelier-art-acid)" strokeWidth="11" strokeLinejoin="miter" />
        <circle cx="143" cy="123" r="16" fill="var(--atelier-art-acid)" />
        <circle cx="143" cy="123" r="6" fill="var(--atelier-art-night)" />
        <path d="M273 82v82M232 123h82" stroke="var(--atelier-art-chalk)" strokeOpacity=".46" />
        <path d="M306 165h36v21h-36z" fill="var(--atelier-art-acid)" />
        <path d="m312 180 8-8m0 8 8-8m0 8 8-8" stroke="var(--atelier-art-night)" strokeWidth="1.75" />
        <path d={marks} stroke="var(--atelier-art-night)" strokeOpacity=".68" strokeWidth="1.2" />
        <path d={marks} transform="translate(0 246) scale(1 -1)" stroke="var(--atelier-art-night)" strokeOpacity=".68" strokeWidth="1.2" />
      </svg>
      {!compact && <div className="atelier-signal-caption"><span>TOEIC</span><span>Signal / Scale</span></div>}
    </div>
  );
}
