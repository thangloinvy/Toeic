import { useState, type ReactElement } from 'react';
import type { ReadingReference } from './readingReferenceModel';
import type { ReaderControls } from './ReferenceControls';
import { ReadingReferenceTimeline } from './ReadingReferenceTimeline';
import { ReadingFamilyTree } from './ReadingFamilyTree';

interface Props extends ReaderControls {
  reference: ReadingReference;
}

// One exhaustive dispatch for the live reader and the teacher's “Xem như Học sinh”.
export function ReferenceReader({ reference, ...controls }: Props): ReactElement {
  switch (reference.kind) {
    case 'timeline': return <ReadingReferenceTimeline timeline={reference.data} {...controls} />;
    case 'family-tree': return <ReadingFamilyTree tree={reference.data} {...controls} />;
  }
}

// Preview state lives only for this section and modal. No student session or save handler.
export function ReferencePreview(props: Pick<Props, 'reference' | 'book' | 'onBack'>) {
  const [font, setFont] = useState<ReaderControls['font']>('md');
  const [read, setRead] = useState(false);
  return <ReferenceReader {...props} preview font={font} onFont={setFont}
    read={read} saving={false} onRead={() => setRead(true)} />;
}
