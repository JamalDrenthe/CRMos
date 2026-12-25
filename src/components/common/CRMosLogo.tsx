import React from 'react';
import { cn } from '@/lib/utils';

export interface CRMosLogoProps {
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl' | number;
  showText?: boolean;
  /** CSS-first responsive wordmark visibility: 'xs-up' (>=360px) or 'md-up' (>=768px) shows only Deel 1 on narrower screens */
  wordmarkVisibility?: 'always' | 'xs-up' | 'md-up';
  /** Deprecated: kept for call-site compatibility; old 'OPERATING SYSTEM' tagline removed per brand guidelines */
  showTagline?: boolean;
  variant?: 'vector' | 'badge' | 'monochrome';
  animated?: boolean;
  lazy?: boolean;
  className?: string;
  textClassName?: string;
}

const ICON_INTRINSIC_SIZE = 327;
const WORDMARK_INTRINSIC_WIDTH = 1011;
const WORDMARK_INTRINSIC_HEIGHT = 147;
const WORDMARK_ASPECT = WORDMARK_INTRINSIC_WIDTH / WORDMARK_INTRINSIC_HEIGHT;

const sizeMap = {
  xs: { icon: 20, wordmarkHeight: 10, gap: 4 },
  sm: { icon: 34, wordmarkHeight: 16, gap: 6 },
  md: { icon: 40, wordmarkHeight: 18, gap: 7 },
  lg: { icon: 48, wordmarkHeight: 22, gap: 9 },
  xl: { icon: 60, wordmarkHeight: 27, gap: 11 },
  '2xl': { icon: 80, wordmarkHeight: 36, gap: 14 },
} as const;

/**
 * Deel 1 — Vrijstaand CRMos.one Beeldmerk (Headset + Soundwave)
 */
export function CRMosEmblem({
  className = 'h-full w-full',
  alt = '',
  lazy = false,
}: {
  className?: string;
  alt?: string;
  lazy?: boolean;
}) {
  return (
    <img
      src="/crmos-logo-icon.png"
      alt={alt}
      aria-hidden={alt === '' ? true : undefined}
      width={ICON_INTRINSIC_SIZE}
      height={ICON_INTRINSIC_SIZE}
      loading={lazy ? 'lazy' : undefined}
      decoding="async"
      draggable={false}
      className={cn('object-contain select-none', className)}
    />
  );
}

/**
 * 2-delig CRMos.one Merklogo:
 * - Deel 1: Headset-beeldmerk (/crmos-logo-icon.png)
 * - Deel 2: Woordmerk CRMos.one met CSS-first licht/donker themaswitch
 */
export const CRMosLogo: React.FC<CRMosLogoProps> = ({
  size = 'md',
  showText = true,
  wordmarkVisibility = 'always',
  variant = 'vector',
  animated = true,
  lazy = false,
  className,
  textClassName,
}) => {
  const iconSize = typeof size === 'number' ? size : sizeMap[size]?.icon ?? 40;
  const wordmarkHeight =
    typeof size === 'number'
      ? Math.max(10, Math.round(size * 0.45))
      : sizeMap[size]?.wordmarkHeight ?? 18;
  const wordmarkWidth = Math.round(wordmarkHeight * WORDMARK_ASPECT);
  const gapPx =
    typeof size === 'number'
      ? Math.max(4, Math.round(size * 0.175))
      : sizeMap[size]?.gap ?? 7;

  return (
    <div
      style={{ gap: showText ? `${gapPx}px` : undefined }}
      className={cn('inline-flex min-w-0 items-center select-none group', className)}
    >
      <div
        style={{ width: iconSize, height: iconSize }}
        className={cn(
          'relative shrink-0 flex items-center justify-center transition-transform duration-300 group-hover:scale-[1.04]',
          variant === 'badge' &&
            'rounded-2xl p-1 bg-white/90 dark:bg-zinc-900/90 backdrop-blur-md shadow-lg shadow-black/10 border border-border/60 dark:border-white/15',
          variant === 'badge' && animated && 'crmos-anim-badge',
          variant === 'monochrome' && 'grayscale'
        )}
      >
        <CRMosEmblem
          alt={showText ? '' : 'CRMos.one'}
          lazy={lazy}
          className="h-full w-full"
        />
      </div>

      {showText && wordmarkVisibility === 'md-up' && (
        <span className="sr-only md:hidden">CRMos.one</span>
      )}
      {showText && wordmarkVisibility === 'xs-up' && (
        <span className="sr-only min-[360px]:hidden">CRMos.one</span>
      )}

      {showText && (
        <div
          className={cn(
            'shrink-0 items-center justify-center leading-none',
            wordmarkVisibility === 'md-up'
              ? 'hidden md:flex'
              : wordmarkVisibility === 'xs-up'
                ? 'hidden min-[360px]:flex'
                : 'flex',
            variant === 'monochrome' && 'grayscale',
            textClassName
          )}
        >
          <img
            src="/crmos-logo-wordmark-light.png"
            alt="CRMos.one"
            width={WORDMARK_INTRINSIC_WIDTH}
            height={WORDMARK_INTRINSIC_HEIGHT}
            loading={lazy ? 'lazy' : undefined}
            decoding="async"
            draggable={false}
            style={{ height: wordmarkHeight, width: wordmarkWidth }}
            className="block dark:hidden max-w-full object-contain select-none"
          />
          <img
            src="/crmos-logo-wordmark-dark.png"
            alt="CRMos.one"
            width={WORDMARK_INTRINSIC_WIDTH}
            height={WORDMARK_INTRINSIC_HEIGHT}
            loading={lazy ? 'lazy' : undefined}
            decoding="async"
            draggable={false}
            style={{ height: wordmarkHeight, width: wordmarkWidth }}
            className="hidden dark:block max-w-full object-contain select-none"
          />
        </div>
      )}
    </div>
  );
};
