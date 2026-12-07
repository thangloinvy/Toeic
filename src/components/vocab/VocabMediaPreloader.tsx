import React, { useEffect, useMemo } from 'react';
import { VocabCardRecord } from '../../types';
import { normalizeMediaUrl } from '../../utils/vocabMedia';

interface VocabMediaPreloaderProps {
  cards: Array<VocabCardRecord | undefined>;
  active: boolean;
}

/**
 * Tải ngầm ảnh / GIF / video (ưu tiên variant full) cho thẻ hiện tại và tối đa 3 thẻ kế tiếp.
 */
export const VocabMediaPreloader: React.FC<VocabMediaPreloaderProps> = ({
  cards,
  active,
}) => {
  const { imageUrls, videoUrls } = useMemo(() => {
    if (!active) return { imageUrls: [] as string[], videoUrls: [] as string[] };
    const imgSet = new Set<string>();
    const vidSet = new Set<string>();

    for (const card of cards) {
      if (!card?.media_url) continue;
      if (/^\s*data:/i.test(card.media_url)) continue;
      const norm = normalizeMediaUrl(card.media_url, 'full');
      if (!norm.url) continue;
      if (norm.type === 'video') {
        vidSet.add(norm.url);
      } else {
        imgSet.add(norm.url);
      }
    }

    return {
      imageUrls: Array.from(imgSet),
      videoUrls: Array.from(vidSet),
    };
  }, [active, cards]);

  useEffect(() => {
    if (!active || imageUrls.length === 0) return;
    for (const url of imageUrls) {
      const img = new Image();
      img.referrerPolicy = 'no-referrer';
      img.src = url;
    }
  }, [active, imageUrls]);

  if (!active || videoUrls.length === 0) return null;

  return (
    <>
      {videoUrls.map((vUrl) => (
        <video
          key={`preload-${vUrl}`}
          src={vUrl}
          preload="auto"
          muted
          playsInline
          className="hidden"
        />
      ))}
    </>
  );
};
