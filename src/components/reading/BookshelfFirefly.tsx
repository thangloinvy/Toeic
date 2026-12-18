import { useState } from 'react';
import { useMascotVisibility } from '../mascots/mascotVisibility';
import poster from '../mascots/mascot-focus-quiet.webp';
import pageTurn from './bookshelf-firefly-turn.webp';
import './bookshelfFirefly.css';

export function BookshelfFirefly() {
  const [observe, inView] = useMascotVisibility();
  const [sheetReady, setSheetReady] = useState(false);

  return (
    <span
      ref={observe}
      data-motion-visible={inView || undefined}
      aria-hidden="true"
      data-testid="reading-bookshelf-firefly"
      data-sheet-ready={sheetReady || undefined}
      className="bookshelf-firefly pointer-events-none relative block aspect-[3/4] w-[60px] shrink-0 overflow-hidden sm:w-[72px]"
    >
      <img
        className="bookshelf-firefly__poster block size-full object-contain"
        src={poster}
        width={280}
        height={280}
        alt=""
        decoding="async"
        draggable={false}
      />
      <img
        className="bookshelf-firefly__sheet"
        src={pageTurn}
        width={672}
        height={224}
        alt=""
        decoding="async"
        draggable={false}
        onLoad={() => setSheetReady(true)}
      />
    </span>
  );
}
