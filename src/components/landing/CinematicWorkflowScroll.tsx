import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AnimatePresence,
  motion,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useSpring,
} from 'framer-motion';
import { cn } from '@/lib/utils';
import { CheckCircle2, ChevronLeft, ChevronRight, TrendingUp } from 'lucide-react';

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

const CINEMA_EASE = [0.16, 1, 0.3, 1] as const;

export function CinematicWorkflowScroll({ steps }: CinematicWorkflowScrollProps) {
  const prefersReducedMotion = useReducedMotion();
  const [activeStep, setActiveStep] = useState<number>(steps[0]?.step ?? 1);
  const [direction, setDirection] = useState<number>(1);
  const trackRef = useRef<HTMLDivElement>(null);
  const pillStripRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const programmaticScrollUntilRef = useRef<number>(0);

  const totalSteps = steps.length;
  const activeIndex = Math.max(
    0,
    steps.findIndex((s) => s.step === activeStep)
  );
  const activeItem = steps[activeIndex] ?? steps[0];

  const { scrollYProgress } = useScroll({
    target: trackRef,
    offset: ['start start', 'end end'],
  });

  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 180,
    damping: 30,
    mass: 0.4,
  });

  // Sync active frame with scroll position while gliding through the film track
  useMotionValueEvent(scrollYProgress, 'change', (latest) => {
    if (prefersReducedMotion || totalSteps <= 1) return;
    if (Date.now() < programmaticScrollUntilRef.current) return;

    const clamped = Math.max(0, Math.min(0.9999, latest));
    const nextIndex = Math.min(totalSteps - 1, Math.floor(clamped * totalSteps));
    const nextStep = steps[nextIndex]?.step;

    if (nextStep !== undefined && nextStep !== activeStep) {
      setDirection(nextStep > activeStep ? 1 : -1);
      setActiveStep(nextStep);
    }
  });

  // Keep the active pill smoothly centered inside the horizontal strip (without moving page scroll)
  useEffect(() => {
    const strip = pillStripRef.current;
    const activeButton = tabRefs.current[activeIndex];
    if (!strip || !activeButton) return;

    const targetLeft =
      activeButton.offsetLeft - strip.clientWidth / 2 + activeButton.clientWidth / 2;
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

      setDirection(targetStep >= activeStep ? 1 : -1);
      setActiveStep(targetStep);

      if (!syncScroll || prefersReducedMotion || !trackRef.current || totalSteps <= 1) {
        return;
      }

      const track = trackRef.current;
      const trackTop = track.getBoundingClientRect().top + window.scrollY;
      const scrollableDistance = Math.max(0, track.offsetHeight - window.innerHeight);

      if (scrollableDistance > 80) {
        // Target the middle of the selected frame slice so scroll & active frame stay in sync
        const targetProgress = (targetIndex + 0.5) / totalSteps;
        const targetY = trackTop + scrollableDistance * targetProgress;
        programmaticScrollUntilRef.current = Date.now() + 750;
        window.scrollTo({ top: targetY, behavior: 'smooth' });
      }
    },
    [activeStep, prefersReducedMotion, steps, totalSteps]
  );

  const handleTabKeyDown = (event: React.KeyboardEvent, index: number) => {
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % totalSteps;
    else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + totalSteps) % totalSteps;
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
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="text-center max-w-3xl mx-auto mb-10 sm:mb-14 space-y-4">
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

        {/* Cinematic Scroll Track (collapses cleanly when prefers-reduced-motion is enabled) */}
        <div
          ref={trackRef}
          className={cn(
            'relative',
            !prefersReducedMotion && 'min-h-[250vh] min-h-[250dvh] sm:min-h-[275vh] sm:min-h-[275dvh]'
          )}
        >
          {/* Sticky Cinema Stage */}
          <div
            className={cn(
              'mx-auto max-w-5xl',
              !prefersReducedMotion && 'sticky top-[4.5rem] sm:top-24 py-2 sm:py-4'
            )}
          >
            {/* Horizontal Filmstrip Step Switcher with Soft Edge Fade */}
            <div className="relative mb-5 sm:mb-7">
              <div
                ref={pillStripRef}
                role="tablist"
                aria-label="Stappen in de Recruitment to Revenue keten"
                className="flex items-center justify-start lg:justify-center gap-2 overflow-x-auto no-scrollbar px-4 lg:px-0 py-1 [mask-image:linear-gradient(to_right,transparent,black_16px,black_calc(100%-16px),transparent)] lg:[mask-image:none]"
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
                        'inline-flex min-h-[44px] shrink-0 items-center rounded-full px-4 py-2 text-xs sm:text-sm font-medium transition-all duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background',
                        selected
                          ? 'bg-primary text-primary-foreground font-semibold shadow-md shadow-primary/15'
                          : 'bg-muted/70 text-muted-foreground border border-border/60 hover:text-foreground hover:bg-muted'
                      )}
                    >
                      {item.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Cinematic Frame Card */}
            <div className="relative mx-auto max-w-4xl">
              {/* Subtle Ambient Cinema Lighting Halo */}
              <div
                aria-hidden="true"
                className={cn(
                  'pointer-events-none absolute -inset-4 -z-10 rounded-[2.5rem] blur-3xl transition-colors duration-700 opacity-60 dark:opacity-70',
                  activeItem.glowClass
                )}
              />

              <div
                role="tabpanel"
                id={`chain-panel-${activeItem.step}`}
                aria-labelledby={`chain-tab-${activeItem.step}`}
                className="enterprise-surface relative overflow-hidden rounded-3xl"
              >
                {/* Continuous Razor-Thin Scroll Progress Hairline */}
                <div
                  aria-hidden="true"
                  className="h-[2px] w-full bg-border/50 overflow-hidden"
                >
                  {prefersReducedMotion ? (
                    <div
                      className="h-full bg-primary transition-transform duration-200 origin-left"
                      style={{
                        transform: `scaleX(${(activeIndex + 1) / totalSteps})`,
                      }}
                    />
                  ) : (
                    <motion.div
                      className="h-full bg-primary origin-left"
                      style={{ scaleX: smoothProgress }}
                    />
                  )}
                </div>

                {/* Inner Stage Content */}
                <div className="p-6 sm:p-10">
                  {/* Top Cinema Frame Metadata Row */}
                  <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
                    <span
                      className={cn(
                        'inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold border transition-colors duration-300',
                        activeItem.badgeClass
                      )}
                    >
                      {activeItem.badge}
                    </span>

                    {/* Frame Counter & Filmstrip Ticks */}
                    <div className="flex items-center gap-3">
                      <div
                        aria-hidden="true"
                        className="hidden sm:flex items-center gap-1.5"
                      >
                        {steps.map((s, idx) => (
                          <span
                            key={s.step}
                            className={cn(
                              'h-1.5 rounded-full transition-all duration-300',
                              idx === activeIndex
                                ? 'w-6 bg-primary'
                                : idx < activeIndex
                                  ? 'w-2 bg-primary/45'
                                  : 'w-2 bg-border'
                            )}
                          />
                        ))}
                      </div>
                      <span className="text-xs font-mono text-muted-foreground tabular-nums">
                        Stap {activeItem.step} / {totalSteps}
                      </span>
                    </div>
                  </div>

                  {/* Animated Film Frame Body */}
                  <div className="min-h-[220px] sm:min-h-[210px] flex flex-col justify-between">
                    <AnimatePresence mode="wait" initial={false}>
                      <motion.div
                        key={activeItem.step}
                        initial={
                          prefersReducedMotion
                            ? { opacity: 1 }
                            : {
                                opacity: 0,
                                y: direction > 0 ? 18 : -18,
                                scale: 0.988,
                              }
                        }
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={
                          prefersReducedMotion
                            ? { opacity: 1 }
                            : {
                                opacity: 0,
                                y: direction > 0 ? -14 : 14,
                                scale: 0.988,
                              }
                        }
                        transition={{
                          duration: prefersReducedMotion ? 0 : 0.36,
                          ease: CINEMA_EASE,
                        }}
                        className="space-y-4 sm:space-y-5"
                      >
                        <h3 className="text-2xl sm:text-3xl font-bold tracking-[-0.02em] text-foreground leading-tight">
                          {activeItem.title}
                        </h3>

                        <p className="text-muted-foreground text-sm sm:text-base leading-relaxed">
                          {activeItem.desc}
                        </p>

                        <div className="p-4 rounded-2xl bg-muted/40 border border-border/60 flex items-start gap-2.5 text-xs sm:text-sm text-foreground/90">
                          <CheckCircle2
                            aria-hidden="true"
                            className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5"
                          />
                          <span>{activeItem.result}</span>
                        </div>
                      </motion.div>
                    </AnimatePresence>
                  </div>

                  {/* Filmstrip Footer: Subtle Scroll Hint + Tactile Prev/Next Controls */}
                  <div className="mt-6 pt-4 border-t border-border/50 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <span
                        aria-hidden="true"
                        className={cn(
                          'h-1.5 w-1.5 rounded-full',
                          activeIndex === totalSteps - 1
                            ? 'bg-emerald-500'
                            : 'bg-primary/70'
                        )}
                      />
                      <span>
                        {activeIndex === totalSteps - 1
                          ? 'Volledige keten doorlopen'
                          : prefersReducedMotion
                            ? 'Kies een stap om verder te bekijken'
                            : 'Scroll rustig verder voor de volgende stap'}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          activeIndex > 0 && selectStep(steps[activeIndex - 1].step, true)
                        }
                        disabled={activeIndex === 0}
                        aria-label="Vorige stap"
                        className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-border/70 bg-background/70 text-foreground transition-colors hover:bg-muted disabled:opacity-35 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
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
                        className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-border/70 bg-background/70 text-foreground transition-colors hover:bg-muted disabled:opacity-35 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      >
                        <ChevronRight aria-hidden="true" className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
