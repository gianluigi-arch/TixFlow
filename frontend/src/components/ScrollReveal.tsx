'use client';

import { useRef, useState, type ReactNode } from 'react';
import { motion, useInView, useReducedMotion } from 'framer-motion';

interface ScrollRevealProps {
  children: ReactNode;
  skeleton?: ReactNode;
  className?: string;
  delay?: number;
  y?: number;
  scale?: number;
  duration?: number;
  once?: boolean;
}

export function ScrollReveal({
  children,
  skeleton,
  className,
  delay = 0,
  y = 24,
  scale = 0.975,
  duration = 0.42,
  once = true,
}: ScrollRevealProps) {
  const prefersReducedMotion = useReducedMotion();
  const ref = useRef<HTMLDivElement | null>(null);
  const isInView = useInView(ref, {
    once,
    amount: 0.08,
    margin: '0px 0px 40px 0px',
  });
  const [skeletonDone, setSkeletonDone] = useState(false);

  if (prefersReducedMotion) {
    return <div className={className}>{children}</div>;
  }

  const wrapperClass = skeleton
    ? `relative ${className ?? ''}`.trim()
    : className;

  return (
    <div ref={ref} className={wrapperClass}>
      {skeleton && !skeletonDone && (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 z-10 transition-opacity duration-300 ${
            isInView ? 'opacity-0' : 'opacity-100'
          }`}
        >
          {skeleton}
        </div>
      )}
      <motion.div
        initial={{ opacity: 0, y, scale }}
        animate={isInView ? { opacity: 1, y: 0, scale: 1 } : { opacity: 0, y, scale }}
        transition={{ duration, delay, ease: [0.22, 1, 0.36, 1] }}
        onAnimationComplete={() => {
          if (isInView && skeleton) {
            setSkeletonDone(true);
          }
        }}
      >
        {children}
      </motion.div>
    </div>
  );
}
