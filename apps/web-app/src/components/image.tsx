import type { ImgHTMLAttributes } from 'react';

/** A picture resized at build time (`import x from '~/images/x.png?…&as=img'`). */
export type Picture = { src: string; srcset: string; w: number; h: number };

type Props = Omit<
  ImgHTMLAttributes<HTMLImageElement>,
  'alt' | 'src' | 'srcSet'
> & {
  alt: string;
  /** Covers its positioned parent. */
  fill?: boolean;
  /** Above the fold: loaded at once instead of when scrolled near. */
  priority?: boolean;
  /** A resized picture, or the address of one served as it is (an SVG). */
  src: string | Picture;
};

/**
 * An image. Photos and screenshots live in src/images and are resized and
 * converted to WebP by the build (docs/agents/ui.md), so no server resizes
 * anything; give `sizes` when the picture is not as wide as the screen.
 */
export function Image({ alt, fill, priority, src, ...rest }: Props) {
  const picture =
    typeof src === 'string'
      ? { src }
      : {
          height: src.h,
          sizes: '100vw',
          src: src.src,
          srcSet: src.srcset,
          width: src.w,
        };
  return (
    <img
      alt={alt}
      decoding="async"
      fetchPriority={priority ? 'high' : undefined}
      loading={priority ? 'eager' : 'lazy'}
      style={
        fill
          ? { height: '100%', inset: 0, position: 'absolute', width: '100%' }
          : undefined
      }
      {...picture}
      {...rest}
    />
  );
}
