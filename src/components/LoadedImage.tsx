import React, { useState, useEffect, useRef } from 'react';
import { Image as ImageIcon } from 'lucide-react';

interface LoadedImageProps {
  src?: string | null;
  alt: string;
  className?: string;
  wrapperClassName?: string;
  tone?: 'light' | 'dark';
  spinnerSize?: 'sm' | 'md';
  loading?: 'eager' | 'lazy';
  onReady?: () => void;
  fallbackLabel?: string;
}

export const LoadedImage: React.FC<LoadedImageProps> = ({
  src,
  alt,
  className = 'w-full h-full object-cover object-center',
  wrapperClassName = 'relative w-full h-full overflow-hidden',
  tone = 'light',
  spinnerSize = 'md',
  loading = 'eager',
  onReady,
  fallbackLabel,
}) => {
  const cleanSrc = typeof src === 'string' ? src.trim() : '';
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const [erroredSrc, setErroredSrc] = useState<string | null>(null);

  const isError = !cleanSrc || erroredSrc === cleanSrc;
  const isLoaded = Boolean(cleanSrc) && loadedSrc === cleanSrc;
  const isLoading = !isLoaded && !isError;

  useEffect(() => {
    if (!cleanSrc) {
      onReady?.();
      return;
    }

    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setLoadedSrc(cleanSrc);
      onReady?.();
    }
  }, [cleanSrc]);

  const handleLoad = () => {
    setLoadedSrc(cleanSrc);
    onReady?.();
  };

  const handleError = () => {
    setErroredSrc(cleanSrc);
    onReady?.();
  };

  const surfaceBg = tone === 'dark' ? 'bg-neutral-900' : 'bg-neutral-100';
  const spinnerClasses = spinnerSize === 'sm' ? 'w-4 h-4 border-[1.5px]' : 'w-6 h-6 border-2';
  const spinnerColor =
    tone === 'dark'
      ? 'border-neutral-700 border-t-neutral-200'
      : 'border-neutral-300 border-t-neutral-800';

  return (
    <div className={`${wrapperClassName} ${surfaceBg}`}>
      {/* Clean minimal spinner & skeleton surface shown until image finishes loading */}
      {isLoading && (
        <div
          aria-hidden="true"
          className={`absolute inset-0 z-10 flex items-center justify-center ${surfaceBg}`}
        >
          <div className="absolute inset-0 animate-pulse bg-gradient-to-b from-transparent via-black/[0.03] to-transparent pointer-events-none" />
          <div className={`${spinnerClasses} ${spinnerColor} rounded-full animate-spin`} />
        </div>
      )}

      {/* Clean minimal neutral placeholder if image URL is missing or fails to load */}
      {isError && (
        <div
          className={`absolute inset-0 z-10 flex flex-col items-center justify-center p-3 text-center ${
            tone === 'dark' ? 'bg-neutral-900 text-neutral-600' : 'bg-neutral-100 text-neutral-400'
          }`}
        >
          <ImageIcon className="w-5 h-5 opacity-45 mb-1" />
          {fallbackLabel && (
            <span className="text-[9px] font-mono uppercase tracking-widest opacity-60 line-clamp-2 max-w-[90%]">
              {fallbackLabel}
            </span>
          )}
        </div>
      )}

      {/* Actual image stays invisible until completely loaded */}
      {cleanSrc && !isError && (
        <img
          ref={imgRef}
          src={cleanSrc}
          alt={alt}
          referrerPolicy="no-referrer"
          loading={loading}
          decoding="async"
          onLoad={handleLoad}
          onError={handleError}
          className={`${className} transition-opacity duration-300 ease-out ${
            isLoaded ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}
    </div>
  );
};
