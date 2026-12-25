import type { ImgHTMLAttributes } from 'react';

type Props = Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'> & {
  src: string | { src: string };
  fill?: boolean;
  priority?: boolean;
  quality?: number;
  placeholder?: string;
  unoptimized?: boolean;
};

// next/image for the comparison: a plain lazy image (no resizing service).
export default function Image({
  alt,
  fill,
  priority,
  quality: _quality,
  placeholder: _placeholder,
  unoptimized: _unoptimized,
  src,
  style,
  ...rest
}: Props) {
  return (
    <img
      alt={alt}
      decoding="async"
      loading={priority ? 'eager' : 'lazy'}
      src={typeof src === 'string' ? src : src.src}
      style={
        fill
          ? {
              height: '100%',
              inset: 0,
              position: 'absolute',
              width: '100%',
              ...style,
            }
          : style
      }
      {...rest}
    />
  );
}
