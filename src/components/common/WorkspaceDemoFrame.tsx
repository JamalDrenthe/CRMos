import type { ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { CRMosLogo } from '@/components/common/CRMosLogo';
import { ENTERPRISE_EASE } from '@/components/motion/PublicMotion';
import { cn } from '@/lib/utils';

export interface WorkspaceDemoFrameProps {
  imageSrc: string;
  imageAlt: string;
  windowTitle: string;
  caption: string;
  demoLabel?: string;
  priority?: boolean;
  toolbar?: ReactNode;
  footer?: ReactNode;
  className?: string;
}

/**
 * Framed showcase for real anonymized offline CRMos workspace screenshots.
 * Smoothly cross-dissolves when switching between workspace views while
 * explicitly labeling the preview as an offline demo with synthetic data.
 */
export function WorkspaceDemoFrame({
  imageSrc,
  imageAlt,
  windowTitle,
  caption,
  demoLabel = 'Demo-weergave · Voorbeelddata',
  priority = false,
  toolbar,
  footer,
  className,
}: WorkspaceDemoFrameProps) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <figure
      className={cn(
        'enterprise-hardware-frame relative rounded-[1.5rem] sm:rounded-[2rem] p-2 sm:p-3.5 text-left text-white',
        className
      )}
    >
      {/* Window Titlebar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-2 border-b border-white/10 mb-2.5 text-xs text-neutral-300">
        <div className="flex items-center gap-2 min-w-0">
          <div className="hidden sm:flex items-center gap-1.5 shrink-0" aria-hidden="true">
            <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f56]/90 inline-block" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#ffbd2e]/90 inline-block" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#27c93f]/90 inline-block" />
          </div>
          <div className="inline-flex items-center gap-2 rounded-full bg-white/[0.06] border border-white/10 px-3 py-1 text-[11px] font-medium text-neutral-200 min-w-0">
            <CRMosLogo size="xs" showText={false} />
            <span className="truncate">{windowTitle}</span>
          </div>
        </div>

        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.08] border border-white/15 px-2.5 py-0.5 text-[11px] font-medium text-neutral-200 shrink-0">
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-sky-400" />
          <span>{demoLabel}</span>
        </span>
      </div>

      {/* Optional Interactive Tab Switcher */}
      {toolbar && <div className="px-1 pb-3">{toolbar}</div>}

      {/* Real Anonymized Workspace Screenshot with Silky Cross-Dissolve */}
      <div className="relative overflow-hidden rounded-xl sm:rounded-2xl border border-white/10 bg-[#09090b] aspect-[1360/820]">
        <AnimatePresence mode="wait" initial={false}>
          <motion.img
            key={imageSrc}
            src={imageSrc}
            alt={imageAlt}
            width={1360}
            height={820}
            loading={priority ? 'eager' : 'lazy'}
            fetchPriority={priority ? 'high' : 'auto'}
            decoding="async"
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, scale: 0.992 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, scale: 0.995 }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.28, ease: ENTERPRISE_EASE }}
            className="h-full w-full object-cover object-top select-none"
          />
        </AnimatePresence>
      </div>

      {/* Explicit Accessible Caption & Optional Context */}
      <figcaption className="mt-3 px-2 sm:px-3 pb-1 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-neutral-300">
        <span className="leading-relaxed">{caption}</span>
        <span className="text-[11px] text-neutral-400 shrink-0">
          Offline demo · geen klantgegevens
        </span>
      </figcaption>

      {footer && (
        <div className="mt-2.5 pt-2.5 border-t border-white/10 px-2 sm:px-3 pb-1">
          {footer}
        </div>
      )}
    </figure>
  );
}
