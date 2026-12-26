import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  motion,
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
  type MotionValue,
} from 'framer-motion';
import { TACTILE_SPRING } from '@/components/motion/PublicMotion';
import { cn } from '@/lib/utils';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  TrendingUp,
} from 'lucide-react';

export interface WorkflowChainStep {
  step: number;
  shortLabel: string;
  badge: string;
  badgeClass: string;
  glowClass: string;
  title: string;
  desc: string;
  result: string;
}

interface CinematicWorkflowScrollProps {
  steps: WorkflowChainStep[];
}

const ENTRY_DWELL = 0.06;
const EXIT_DWELL = 0.94;

interface FilmFrameCardProps {
  item: WorkflowChainStep;
  index: number;
  totalSteps: number;
  isActive: boolean;
  reelIndex: MotionValue<number>;
  onSelect: () => void;
  cardRef?: (el: HTMLDivElement | null) => void;
}

function FilmFrameCard({
  item,
  index,
  totalSteps,
  isActive,
  reelIndex,
  onSelect,
  cardRef,
}: FilmFrameCardProps) {
  const scale = useTransform(reelIndex, (latest) => {
    const dist = Math.abs(latest - index);
    if (dist >= 1.5) return 0.9;
    return 1 - dist * 0.055;
  });

  const opacity = useTransform(reelIndex, (latest) => {
    const dist = Math.abs(latest - index);
    if (dist >= 1.6) return 0.24;
    return 1 - dist * 0.5;
  });

  const y = useTransform(reelIndex, (latest) => {
    const dist = Math.abs(latest - index);
    return Math.min(12, dist * 8);
  });

  const frameCode = String(item.step).padStart(2, '0');
  const totalCode = String(totalSteps).padStart(2, '0');

  return (
    <motion.div
      ref={cardRef}
      style={{ scale, opacity, y }}
      onClick={!isActive ? onSelect : undefined}
      role={isActive ? 'tabpanel' : undefined}
      id={`chain-panel-${item.step}`}
      aria-labelledby={`chain-tab-${item.step}`}
      aria-hidden={!isActive}
      className={cn(
        'relative shrink-0 w-[80%] sm:w-[70%] lg:w-[42rem] max-w-[42rem] will-change-transform select-none',
        !isActive && 'cursor-pointer'
      )}
    >
      {/* Subtle Ambient Cinema Halo on Active Center Frame */}
      <div
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute -inset-3 -z-10 rounded-[2.25rem] blur-2xl transition-opacity duration-500',
          item.glowClass,
          isActive ? 'opacity-75 dark:opacity-85' : 'opacity-0'
        )}
      />

      <article
        className={cn(
          'enterprise-surface relative h-full overflow-hidden rounded-3xl transition-colors duration-300 flex flex-col justify-between',
          isActive
            ? 'border-primary/35 shadow-xl ring-1 ring-primary/10'
            : 'border-border/50'
        )}
      >
        {/* Top Subtle 35mm Film Frame Registration Strip */}
        <div
          aria-hidden="true"
          className="flex items-center justify-between border-b border-border/45 bg-muted/30 px-5 sm:px-8 py-2 text-[10px] font-mono tracking-[0.16em] uppercase text-muted-foreground/75"
        >
          <span className="inline-flex items-center gap-2">
            <span
              className={cn(
                'h-1.5 w-1.5 rounded-full transition-colors',
                isActive ? 'bg-primary' : 'bg-muted-foreground/40'
              )}
            />
            <span>SCENE {frameCode}</span>
          </span>
          <div className="flex items-center gap-1.5">
            {Array.from({ length: 7 }).map((_, tickIdx) => (
              <span
                key={tickIdx}
                className={cn(
                  'h-1 w-2.5 rounded-[1px] transition-colors',
                  tickIdx >= 4 && 'hidden sm:inline-block',
                  isActive ? 'bg-primary/25' : 'bg-border/70'
                )}
              />
            ))}
          </div>
          <span className="tabular-nums">
            {frameCode} / {totalCode}
          </span>
        </div>

        {/* Main Film Frame Story Body */}
        <div className="p-5 sm:p-9 space-y-4 sm:space-y-5 flex-1 flex flex-col justify-between">
          <div className="space-y-3.5 sm:space-y-4">
            <div>
              <span
                className={cn(
                  'inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold border',
                  item.badgeClass
                )}
              >
                {item.badge}
              </span>
            </div>

            <h3 className="text-xl sm:text-3xl font-bold tracking-[-0.02em] text-foreground leading-tight text-balance">
              {item.title}
            </h3>

            <p className="text-muted-foreground text-sm sm:text-base leading-relaxed select-text">
              {item.desc}
            </p>
          </div>

          <div className="p-3.5 sm:p-4 rounded-2xl bg-muted/45 border border-border/60 flex items-start gap-2.5 text-xs sm:text-sm text-foreground/90 select-text">
            <CheckCircle2
              aria-hidden="true"
              className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5"
            />
            <span>{item.result}</span>
          </div>
        </div>
      </article>
    </motion.div>
  );
}

export function CinematicWorkflowScroll({
  steps,
}: CinematicWorkflowScrollProps) {
  const prefersReducedMotion = useReducedMotion();
  const [activeStep, setActiveStep] = useState<number>(steps[0]?.step ?? 1);
  const trackSectionRef = useRef<HTMLDivElement>(null);
  const stageViewportRef = useRef<HTMLDivElement>(null);
  const cardElsRef = useRef<Array<HTMLDivElement | null>>([]);
  const pillStripRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const programmaticScrollUntilRef = useRef<number>(0);

  const strideMV = useMotionValue(0);

  const totalSteps = steps.length;
  const activeIndex = Math.max(
    0,
    steps.findIndex((s) => s.step === activeStep)
  );
  const activeItem = steps[activeIndex] ?? steps[0];

  // Measure frame stride (cardWidth + gap); Frame 01 centering is handled natively via CSS padding-left
  const measureGeometry = useCallback(() => {
    const firstCard = cardElsRef.current[0];
    const secondCard = cardElsRef.current[1];
    if (!firstCard) return;

    const stride = secondCard
      ? secondCard.offsetLeft - firstCard.offsetLeft
      : firstCard.offsetWidth + 24;

    strideMV.set(stride);
  }, [strideMV]);

  useEffect(() => {
    if (prefersReducedMotion) return;
    measureGeometry();
    const viewport = stageViewportRef.current;
    const firstCard = cardElsRef.current[0];
    if (!viewport) return;

    const ro = new ResizeObserver(() => measureGeometry());
    ro.observe(viewport);
    if (firstCard) ro.observe(firstCard);
    window.addEventListener('resize', measureGeometry);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measureGeometry);
    };
  }, [measureGeometry, prefersReducedMotion, totalSteps]);

  const { scrollYProgress } = useScroll({
    target: trackSectionRef,
    offset: ['start start', 'end end'],
  });

  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 170,
    damping: 29,
    mass: 0.42,
  });

  // Map vertical scroll progress [0..1] -> continuous film frame index [0..totalSteps-1]
  const reelIndex = useTransform(smoothProgress, (p) => {
    if (totalSteps <= 1) return 0;
    if (p <= ENTRY_DWELL) return 0;
    if (p >= EXIT_DWELL) return totalSteps - 1;
    return ((p - ENTRY_DWELL) / (EXIT_DWELL - ENTRY_DWELL)) * (totalSteps - 1);
  });

  // Continuous horizontal filmstrip translation subscribed to reelIndex + strideMV
  const filmstripX = useTransform(
    [reelIndex, strideMV],
    ([idx, stride]: number[]) => -idx * stride
  );

  // Sync active step pill & ARIA state with the closest centered film frame
  useMotionValueEvent(scrollYProgress, 'change', (latest) => {
    if (prefersReducedMotion || totalSteps <= 1) return;
    if (Date.now() < programmaticScrollUntilRef.current) return;

    let rawIdx = 0;
    if (latest <= ENTRY_DWELL) rawIdx = 0;
    else if (latest >= EXIT_DWELL) rawIdx = totalSteps - 1;
    else {
      rawIdx =
        ((latest - ENTRY_DWELL) / (EXIT_DWELL - ENTRY_DWELL)) *
        (totalSteps - 1);
    }

    const nearestIndex = Math.max(
      0,
      Math.min(totalSteps - 1, Math.round(rawIdx))
    );
    const nextStep = steps[nearestIndex]?.step;

    if (nextStep !== undefined && nextStep !== activeStep) {
      setActiveStep(nextStep);
    }
  });

  // Auto-center active pill inside horizontal tablist without scrolling the document
  useEffect(() => {
    const strip = pillStripRef.current;
    const activeButton = tabRefs.current[activeIndex];
    if (!strip || !activeButton) return;

    const targetLeft =
      activeButton.offsetLeft -
      strip.clientWidth / 2 +
      activeButton.clientWidth / 2;
    const maxScroll = Math.max(0, strip.scrollWidth - strip.clientWidth);
    const clampedLeft = Math.max(0, Math.min(maxScroll, targetLeft));

    strip.scrollTo({
      left: clampedLeft,
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
    });
  }, [activeIndex, prefersReducedMotion]);

  const selectStep = useCallback(
    (targetStep: number, syncScroll = true) => {
      const targetIndex = steps.findIndex((s) => s.step === targetStep);
      if (targetIndex === -1) return;

      setActiveStep(targetStep);

      if (
        !syncScroll ||
        prefersReducedMotion ||
        !trackSectionRef.current ||
        totalSteps <= 1
      ) {
        return;
      }

      const track = trackSectionRef.current;
      const trackTop = track.getBoundingClientRect().top + window.scrollY;
      const scrollableDistance = Math.max(
        0,
        track.offsetHeight - window.innerHeight
      );

      if (scrollableDistance > 80) {
        const targetProgress =
          ENTRY_DWELL +
          (targetIndex / (totalSteps - 1)) * (EXIT_DWELL - ENTRY_DWELL);
        const targetY = trackTop + scrollableDistance * targetProgress;
        programmaticScrollUntilRef.current = Date.now() + 750;
        window.scrollTo({ top: targetY, behavior: 'smooth' });
      }
    },
    [prefersReducedMotion, steps, totalSteps]
  );

  const handleTabKeyDown = (event: React.KeyboardEvent, index: number) => {
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % totalSteps;
    else if (event.key === 'ArrowLeft')
      nextIndex = (index - 1 + totalSteps) % totalSteps;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = totalSteps - 1;

    if (nextIndex !== null) {
      event.preventDefault();
      selectStep(steps[nextIndex].step, true);
      tabRefs.current[nextIndex]?.focus();
    }
  };

  return (
    <section
      aria-labelledby="workflow-chain-heading"
      className="border-t border-border/40 py-20 sm:py-28 overflow-x-clip"
    >
      {/* Section Header */}
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-3xl mx-auto mb-10 sm:mb-12 space-y-4">
          <span className="enterprise-eyebrow">
            <TrendingUp aria-hidden="true" className="h-3.5 w-3.5 text-primary" />
            <span>The Connected Workflow</span>
          </span>
          <h2
            id="workflow-chain-heading"
            className="text-[clamp(1.75rem,1.25rem+2vw,3rem)] font-bold tracking-[-0.025em] text-foreground text-balance leading-tight"
          >
            Recruitment to Revenue Chain
          </h2>
          <p className="text-base sm:text-lg text-muted-foreground leading-relaxed">
            Van vacature tot gerealiseerde verkoop. Bekijk hoe personeelswerving en commerciële uitvoering
            direct op elkaar aansluiten in één overzichtelijke keten.
          </p>
        </div>
      </div>

      {/* Cinematic Vertical-to-Horizontal Film Scroll Track */}
      <div
        ref={trackSectionRef}
        className={cn(
          'relative',
          !prefersReducedMotion &&
            'min-h-[300vh] min-h-[300dvh] sm:min-h-[320vh] sm:min-h-[320dvh]'
        )}
      >
        <div
          className={cn(
            !prefersReducedMotion && 'sticky top-[4.25rem] sm:top-20 py-2 sm:py-4'
          )}
        >
          {/* Step Switcher Pills */}
          <div className="mx-auto max-w-5xl px-4 sm:px-6 mb-4 sm:mb-6">
            <div
              ref={pillStripRef}
              role="tablist"
              aria-label="Stappen in de Recruitment to Revenue keten"
              className="flex items-center justify-start lg:justify-center gap-2 overflow-x-auto no-scrollbar px-2 lg:px-0 py-1 [mask-image:linear-gradient(to_right,transparent,black_14px,black_calc(100%-14px),transparent)] lg:[mask-image:none]"
            >
              {steps.map((item, index) => {
                const selected = activeStep === item.step;
                return (
                  <button
                    key={item.step}
                    ref={(el) => {
                      tabRefs.current[index] = el;
                    }}
                    id={`chain-tab-${item.step}`}
                    role="tab"
                    type="button"
                    aria-selected={selected}
                    aria-controls={`chain-panel-${item.step}`}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => selectStep(item.step, true)}
                    onKeyDown={(e) => handleTabKeyDown(e, index)}
                    className={cn(
                      'relative inline-flex min-h-[44px] shrink-0 items-center rounded-full px-4 py-2 text-xs sm:text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background active:scale-[0.98]',
                      selected
                        ? 'text-primary-foreground font-semibold'
                        : 'bg-muted/70 text-muted-foreground border border-border/60 hover:text-foreground hover:bg-muted'
                    )}
                  >
                    {selected &&
                      (prefersReducedMotion ? (
                        <span
                          aria-hidden="true"
                          className="absolute inset-0 rounded-full bg-primary shadow-md shadow-primary/15"
                        />
                      ) : (
                        <motion.span
                          layoutId="workflow-cinema-pill"
                          transition={TACTILE_SPRING}
                          aria-hidden="true"
                          className="absolute inset-0 rounded-full bg-primary shadow-md shadow-primary/15"
                        />
                      ))}
                    <span className="relative z-10">{item.shortLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {prefersReducedMotion ? (
            /* Accessible Reduced-Motion View (zero sticky scroll-hijacking) */
            <div className="mx-auto max-w-4xl px-4 sm:px-6">
              <div
                role="tabpanel"
                id={`chain-panel-${activeItem.step}`}
                aria-labelledby={`chain-tab-${activeItem.step}`}
                className="enterprise-surface rounded-3xl p-6 sm:p-10 space-y-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={cn(
                      'inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold border',
                      activeItem.badgeClass
                    )}
                  >
                    {activeItem.badge}
                  </span>
                  <span className="text-xs font-mono text-muted-foreground tabular-nums">
                    Stap {activeItem.step} / {totalSteps}
                  </span>
                </div>
                <h3 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
                  {activeItem.title}
                </h3>
                <p className="text-muted-foreground text-sm sm:text-base leading-relaxed">
                  {activeItem.desc}
                </p>
                <div className="p-4 rounded-2xl bg-muted/45 border border-border/60 flex items-start gap-2.5 text-xs sm:text-sm text-foreground/90">
                  <CheckCircle2
                    aria-hidden="true"
                    className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5"
                  />
                  <span>{activeItem.result}</span>
                </div>
                <div className="pt-4 border-t border-border/50 flex items-center justify-between gap-3">
                  <span className="text-xs text-muted-foreground">
                    Kies een stap om verder te bekijken
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        activeIndex > 0 &&
                        selectStep(steps[activeIndex - 1].step, false)
                      }
                      disabled={activeIndex === 0}
                      aria-label="Vorige stap"
                      className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-border/70 bg-background text-foreground hover:bg-muted disabled:opacity-35"
                    >
                      <ChevronLeft aria-hidden="true" className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        activeIndex < totalSteps - 1 &&
                        selectStep(steps[activeIndex + 1].step, false)
                      }
                      disabled={activeIndex === totalSteps - 1}
                      aria-label="Volgende stap"
                      className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-border/70 bg-background text-foreground hover:bg-muted disabled:opacity-35"
                    >
                      <ChevronRight aria-hidden="true" className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            /* Continuous Horizontal Cinema Filmstrip Stage */
            <div className="space-y-4 sm:space-y-5">
              <div
                ref={stageViewportRef}
                className="relative mx-auto max-w-[1440px] w-full overflow-x-clip py-2 [mask-image:linear-gradient(to_right,transparent,black_4%,black_96%,transparent)] sm:[mask-image:linear-gradient(to_right,transparent,black_7%,black_93%,transparent)]"
              >
                <motion.div
                  style={{ x: filmstripX }}
                  className="flex items-stretch gap-3 sm:gap-6 pl-[10%] sm:pl-[15%] lg:pl-[calc(50%-21rem)] will-change-transform"
                >
                  {steps.map((item, index) => (
                    <FilmFrameCard
                      key={item.step}
                      item={item}
                      index={index}
                      totalSteps={totalSteps}
                      isActive={activeIndex === index}
                      reelIndex={reelIndex}
                      onSelect={() => selectStep(item.step, true)}
                      cardRef={(el) => {
                        cardElsRef.current[index] = el;
                      }}
                    />
                  ))}
                </motion.div>
              </div>

              {/* Cinema Timecode Scrubber & Prev/Next Controls */}
              <div className="mx-auto max-w-[42rem] px-4 sm:px-6">
                <div className="flex items-center justify-between gap-4 rounded-full border border-border/60 bg-background/80 backdrop-blur-md px-4 py-1.5 shadow-xs">
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <span className="text-[11px] font-mono font-semibold text-foreground tabular-nums shrink-0">
                      0{activeItem.step} / 0{totalSteps}
                    </span>

                    {/* Continuous Film Progress Scrubber */}
                    <div
                      aria-hidden="true"
                      className="relative h-[3px] flex-1 rounded-full bg-border/70 overflow-hidden"
                    >
                      <motion.div
                        style={{ scaleX: smoothProgress }}
                        className="h-full w-full origin-left rounded-full bg-primary"
                      />
                    </div>

                    <span className="hidden sm:inline text-xs text-muted-foreground truncate">
                      {activeIndex === totalSteps - 1
                        ? 'Volledige keten doorlopen'
                        : 'Scroll voor volgende scène'}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        activeIndex > 0 &&
                        selectStep(steps[activeIndex - 1].step, true)
                      }
                      disabled={activeIndex === 0}
                      aria-label="Vorige stap"
                      className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-border/70 bg-background text-foreground transition-all hover:bg-muted active:scale-95 disabled:opacity-35 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <ChevronLeft aria-hidden="true" className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        activeIndex < totalSteps - 1 &&
                        selectStep(steps[activeIndex + 1].step, true)
                      }
                      disabled={activeIndex === totalSteps - 1}
                      aria-label="Volgende stap"
                      className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-border/70 bg-background text-foreground transition-all hover:bg-muted active:scale-95 disabled:opacity-35 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <ChevronRight aria-hidden="true" className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
