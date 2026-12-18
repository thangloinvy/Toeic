import { useMascotVisibility } from './mascotVisibility';
import { useState, type ImgHTMLAttributes } from 'react';
import { MASCOT_REGISTRY, type MascotEntryMeta, type MascotCharacter, type MascotState } from './mascotRegistry';
import './mascot-motion.css';

export type MascotFileFormat = 'webp' | 'svg' | 'avif' | 'png';
interface MascotOptions extends Omit<
  ImgHTMLAttributes<HTMLImageElement>, 'src' | 'width' | 'height' | 'loading' | 'srcSet' | 'sizes'
> {
  format?: MascotFileFormat;
  basePath?: string;
  decorative?: boolean;
  priority?: boolean;
  flip?: boolean;
  animated?: boolean;
  motionClass?: string;
  withBackdrop?: boolean;
  hideOnMobile?: boolean;
  sizeClass?: string;
  wrapperClassName?: string;
}

export type MascotProps = MascotOptions & {
  [C in MascotCharacter]: { character: C; state: MascotState<C> }
}[MascotCharacter];

export function Mascot({
  character, state, format, basePath, alt, decorative = false,
  priority, flip = false, animated = true, motionClass, withBackdrop = false,
  hideOnMobile, sizeClass, className, wrapperClassName, onError, ...imageProps
}: MascotProps) {
  const entries: Readonly<Record<PropertyKey, MascotEntryMeta>> = MASCOT_REGISTRY[character];
  const meta = entries[state];
  const [failedSrc, setFailedSrc] = useState<string>();
  const src = basePath !== undefined || format !== undefined
    ? `${(basePath ?? '/assets/mascots').replace(/\/+$/, '')}/${meta.fileName}.${format ?? 'webp'}`
    : meta.src;
  const hidden = hideOnMobile ?? meta.hideOnMobile;
  const eager = priority ?? meta.eager;
  const active = animated && state !== 'favicon';
  const [observe, inView] = useMascotVisibility(active);
  const visible = hidden ? 'hidden md:inline-block' : 'inline-block';
  const failed = failedSrc === src;
  return (
    <span
      aria-hidden={decorative || undefined}
      className={[visible, 'relative shrink-0 align-middle pointer-events-none', sizeClass ?? meta.sizeClass, wrapperClassName].filter(Boolean).join(' ')}
      ref={observe}
      data-mascot-in-view={inView || undefined}
      data-mascot-entry={meta.fileName}
      style={{ aspectRatio: `${meta.width} / ${meta.height}` }}
    >
      {withBackdrop && !failed && (
        <span aria-hidden="true" className={`absolute inset-2 rounded-full blur-xl ${meta.backdropClass}`} />
      )}
      {!failed && (
        <span className="relative block size-full" style={flip ? { transform: 'scaleX(-1)' } : undefined}>
          <img
            {...imageProps}
            alt={decorative ? '' : (alt ?? meta.alt)}
            aria-hidden={decorative || undefined}
            src={src}
            width={meta.width}
            height={meta.height}
            loading={eager ? 'eager' : 'lazy'}
            fetchPriority={eager ? 'high' : 'auto'}
            decoding="async"
            draggable={false}
            onError={event => { setFailedSrc(src); onError?.(event); }}
            className={['block size-full object-contain select-none', active && 'mascot-motion-enabled',
              active && (motionClass ?? meta.motionClass), className].filter(Boolean).join(' ')}
          />
        </span>
      )}
    </span>
  );
}
