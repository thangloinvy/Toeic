import React, { useState } from 'react';
import { VocabMediaType } from '../../types';
import { detectMediaTypeFromUrl } from '../../utils/vocabMedia';

interface VocabMediaPreviewProps {
  mediaUrl?: string | null;
  mediaType?: VocabMediaType | null;
  alt?: string;
  className?: string;
}

export const VocabMediaPreview: React.FC<VocabMediaPreviewProps> = ({
  mediaUrl,
  mediaType,
  alt = 'Minh họa từ vựng',
  className = 'max-h-44 w-auto rounded-xl object-contain border border-slate-200 bg-slate-50',
}) => {
  const [failed, setFailed] = useState(false);
  const cleanUrl = (mediaUrl ?? '').trim();
  if (!cleanUrl || failed) return null;

  const resolvedType: VocabMediaType = mediaType ?? detectMediaTypeFromUrl(cleanUrl);

  if (resolvedType === 'video') {
    return (
      <video
        src={cleanUrl}
        autoPlay
        loop
        muted
        playsInline
        onError={() => setFailed(true)}
        className={className}
      />
    );
  }

  return (
    <img
      src={cleanUrl}
      alt={alt}
      loading="lazy"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};
