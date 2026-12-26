import {
  useCallback,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
  type MouseEvent,
  type ReactNode,
} from 'react';
import {
  MotionConfig,
  motion,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
} from 'framer-motion';
import { cn } from '@/lib/utils';

export const ENTERPRISE_EASE = [0.16, 1, 0.3, 1] as const;

export const TACTILE_SPRING = {
  type: 'spring' as const,
  stiffness: 400,
  damping: 30,
  mass: 0.6,
};

export const GENTLE_SPRING = {
  type: 'spring' as const,
  stiffness: 240,
  damping: 26,
  mass: 0.7,
};

/**
 * Razor-thin GPU-compositor scroll progress bar fixed at the top of public pages.
 */
export function ScrollProgressBar() {
  const prefersReducedMotion = useReducedMotion();
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 200,
    damping: 32,
    restDelta: 0.001,
  });

  if (prefersReducedMotion) return null;

  return (
    <motion.div
      aria-hidden="true"
      style={{ scaleX }}
      className="pointer-events-none fixed inset-x-0 top-0 z-[60] h-[2px] origin-left bg-gradient-to-r from-primary/70 via-primary to-primary/80"
    />
  );
}

/**
 * Wraps public pages in MotionConfig (respecting OS reduced-motion) + top ScrollProgressBar.
 */
export function PublicPageShell({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <MotionConfig reducedMotion="user">
      <div
        className={cn(
          'adaptive-page bg-background text-foreground flex flex-col selection:bg-primary/20 selection:text-primary',
          className
        )}
      >
        <ScrollProgressBar />
        {children}
      </div>
    </MotionConfig>
  );
}

interface ScrollRevealProps {
  children: ReactNode;
  className?: string;
  delay?: number;
  y?: number;
  distance?: number;
}

/**
 * Editorial scroll-triggered reveal using compositor opacity + translateY.
 * Uses amount: 'some' so tall sections on 320px viewports never remain invisible.
 */
export function ScrollReveal({
  children,
  className,
  delay = 0,
  y,
  distance = 22,
}: ScrollRevealProps) {
  const prefersReducedMotion = useReducedMotion();
  const offset = y ?? distance;

  if (prefersReducedMotion) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: offset }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 'some' }}
      transition={{ duration: 0.55, delay, ease: ENTERPRISE_EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

interface StaggerGroupProps {
  children: ReactNode;
  className?: string;
  stagger?: number;
  delayChildren?: number;
  immediate?: boolean;
}

/**
 * Orchestrates staggered reveals for card grids and hero sequences.
 */
export function StaggerGroup({
  children,
  className,
  stagger = 0.06,
  delayChildren = 0.04,
  immediate = false,
}: StaggerGroupProps) {
  const prefersReducedMotion = useReducedMotion();

  if (prefersReducedMotion) {
    return <div className={className}>{children}</div>;
  }

  const variants = {
    hidden: {},
    visible: {
      transition: {
        staggerChildren: stagger,
        delayChildren,
      },
    },
  };

  if (immediate) {
    return (
      <motion.div
        initial="hidden"
        animate="visible"
        variants={variants}
        className={className}
      >
        {children}
      </motion.div>
    );
  }

  return (
    <motion.div
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, amount: 'some' }}
      variants={variants}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function StaggerItem({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const prefersReducedMotion = useReducedMotion();

  if (prefersReducedMotion) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      variants={{
        hidden: { opacity: 0, y: 18 },
        visible: {
          opacity: 1,
          y: 0,
          transition: { duration: 0.5, ease: ENTERPRISE_EASE },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

interface TactileCardProps extends Omit<ComponentPropsWithoutRef<'div'>, 'onAnimationStart' | 'onDrag' | 'onDragStart' | 'onDragEnd'> {
  children: ReactNode;
  className?: string;
  innerClassName?: string;
  interactive?: boolean;
  pressable?: boolean;
  sheen?: boolean;
}

/**
 * Calm enterprise surface card with subtle pointer-tracking specular sheen,
 * gentle hover lift, and optional click/tap press physics for clickable cards.
 */
export function TactileCard({
  children,
  className,
  innerClassName,
  interactive = true,
  pressable = false,
  sheen = true,
  onMouseMove,
  onMouseEnter,
  onMouseLeave,
  ...rest
}: TactileCardProps) {
  const prefersReducedMotion = useReducedMotion();
  const cardRef = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState(false);
  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);

  const spotlight = useMotionTemplate`radial-gradient(280px circle at ${pointerX}px ${pointerY}px, hsl(var(--primary) / 0.09), transparent 72%)`;

  const handleMove = useCallback(
    (e: MouseEvent<HTMLDivElement>) => {
      if (sheen && !prefersReducedMotion && cardRef.current) {
        const rect = cardRef.current.getBoundingClientRect();
        pointerX.set(e.clientX - rect.left);
        pointerY.set(e.clientY - rect.top);
      }
      onMouseMove?.(e);
    },
    [onMouseMove, pointerX, pointerY, prefersReducedMotion, sheen]
  );

  return (
    <motion.div
      ref={cardRef}
      onMouseMove={handleMove}
      onMouseEnter={(e) => {
        setHovered(true);
        onMouseEnter?.(e);
      }}
      onMouseLeave={(e) => {
        setHovered(false);
        onMouseLeave?.(e);
      }}
      whileHover={
        !prefersReducedMotion && interactive ? { y: -3 } : undefined
      }
      whileTap={
        !prefersReducedMotion && interactive && pressable ? { scale: 0.988 } : undefined
      }
      transition={GENTLE_SPRING}
      className={cn('relative', className)}
      {...rest}
    >
      {sheen && !prefersReducedMotion && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0 overflow-hidden rounded-[inherit]"
        >
          <motion.div
            className="h-full w-full transition-opacity duration-300"
            style={{
              background: spotlight,
              opacity: hovered ? 1 : 0,
            }}
          />
        </div>
      )}
      <div className={cn('relative z-10 h-full', innerClassName)}>
        {children}
      </div>
    </motion.div>
  );
}

/**
 * Tactile click/press feedback wrapper for primary/secondary buttons and links.
 */
export function TactilePress({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const prefersReducedMotion = useReducedMotion();

  if (prefersReducedMotion) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      whileHover={{ y: -1.5 }}
      whileTap={{ scale: 0.97 }}
      transition={TACTILE_SPRING}
      className={cn('inline-flex', className)}
    >
      {children}
    </motion.div>
  );
}

/**
 * Scroll-linked cinema depth frame for workspace showcases.
 * Gently rises into full scale as the showcase enters the viewport center.
 */
export function ScrollParallaxFrame({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const prefersReducedMotion = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ['start end', 'end start'],
  });

  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 160,
    damping: 28,
    mass: 0.5,
  });

  const y = useTransform(smoothProgress, [0, 0.5, 1], [24, 0, -16]);
  const scale = useTransform(smoothProgress, [0, 0.35, 0.85, 1], [0.972, 1, 1, 0.988]);

  if (prefersReducedMotion) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      ref={ref}
      style={{ y, scale }}
      className={cn('will-change-transform', className)}
    >
      {children}
    </motion.div>
  );
}
