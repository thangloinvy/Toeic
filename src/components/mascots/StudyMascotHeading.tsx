import { ContextMascot } from './ContextMascot';

const headingCopy = {
  roadmap: { title: 'Lộ trình học tập', detail: 'Theo dõi từng bước tiến tới mục tiêu của em.' },
  vocabulary: { title: 'Kho từ vựng', detail: 'Xem số thẻ đến hạn và chọn bộ thẻ để ôn.' },
} as const;

export function StudyMascotHeading({ surface, roadmapImproved = false }: { surface: keyof typeof headingCopy; roadmapImproved?: boolean }) {
  const { title, detail } = headingCopy[surface];
  return (
    <div data-testid={`study-mascot-${surface}`} className="flex items-center justify-between gap-2 rounded-2xl bg-[var(--atelier-inset,#eef5fb)] pl-3 pr-1 sm:gap-5 sm:pl-5 sm:pr-3">
      <div className="min-w-0 py-3">
        <h2 className="text-lg font-extrabold leading-tight text-[var(--atelier-ink,#0d2143)] sm:text-xl">{title}</h2>
        <p className="mt-1 text-xs leading-snug text-[var(--atelier-muted,#385373)] sm:text-sm">{detail}</p>
      </div>
      <ContextMascot kind={surface === 'roadmap' ? 'roadmap' : 'study'} roadmapImproved={roadmapImproved} className="size-[100px] sm:size-[120px] lg:size-[140px]" />
    </div>
  );
}
