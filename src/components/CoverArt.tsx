import React, { useEffect, useState } from 'react';
import { Disc3 } from 'lucide-react';
import type { AdaptivePalette } from '../types';
import { DEFAULT_PALETTE } from '../utils/colorExtract';

interface CoverArtProps {
  src?: string;
  alt: string;
  size?: number | string;
  radius?: number;
  palette?: AdaptivePalette;
  spin?: boolean;
  className?: string;
}

export const CoverArt: React.FC<CoverArtProps> = ({
  src,
  alt,
  size = 44,
  radius = 10,
  palette = DEFAULT_PALETTE,
  spin = false,
  className = '',
}) => {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [src]);

  const dim = typeof size === 'number' ? `${size}px` : size;
  const iconSize = typeof size === 'number' ? Math.max(16, Math.round(size * 0.42)) : 48;

  return (
    <div
      className={`cover-art-box ${className}`}
      style={{
        width: dim,
        height: dim,
        borderRadius: `${radius}px`,
      }}
    >
      {src && !imgError ? (
        <img src={src} alt={alt} draggable={false} onError={() => setImgError(true)} />
      ) : (
        <div
          className="cover-art-fallback"
          style={{
            background: `linear-gradient(135deg, ${palette.primary}, ${palette.secondary} 62%, ${palette.tertiary})`,
          }}
        >
          <Disc3
            size={iconSize}
            style={{
              opacity: 0.9,
              animation: spin ? 'spinSlow 10s linear infinite' : undefined,
            }}
          />
        </div>
      )}
    </div>
  );
};
