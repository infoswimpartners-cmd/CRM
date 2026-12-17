'use client';

import React, { useRef } from 'react';
import {
  motion,
  MotionConfig,
  useReducedMotion,
  useScroll,
  useTransform,
} from 'framer-motion';

export const EASE_SMOOTH = [0.22, 1, 0.36, 1] as const;

/**
 * OSの「視差効果を減らす」設定（prefers-reduced-motion）を全体に反映するラッパー
 */
export function LpMotionProvider({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}

interface ScrollRevealProps {
  children: React.ReactNode;
  delay?: number;
  className?: string;
}

/**
 * 画面に入ったタイミングで下から18px浮き上がりながらフェードイン（トップページと同一）
 */
export function ScrollReveal({
  children,
  delay = 0,
  className = '',
}: ScrollRevealProps) {
  const prefersReduced = useReducedMotion();

  if (prefersReduced) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.05 }}
      transition={{ duration: 0.5, delay, ease: EASE_SMOOTH }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

interface StaggerContainerProps {
  children: React.ReactNode;
  className?: string;
}

export function StaggerContainer({
  children,
  className = '',
}: StaggerContainerProps) {
  const prefersReduced = useReducedMotion();

  if (prefersReduced) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      initial="hidden"
      whileInView="show"
      viewport={{ once: true, amount: 0.05 }}
      variants={{
        hidden: {},
        show: {
          transition: {
            staggerChildren: 0.09,
          },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function StaggerItem({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();

  if (prefersReduced) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      variants={{
        hidden: { opacity: 0, y: 18 },
        show: {
          opacity: 1,
          y: 0,
          transition: { duration: 0.5, ease: EASE_SMOOTH },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/**
 * 受講ステップ（STEP.1〜3）のスクロール連動プログレスライン（トップページ EnrollmentStepsFlow と統一）
 */
export function StepProgressTrack({
  children,
}: {
  children: React.ReactNode;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const prefersReduced = useReducedMotion();

  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ['start 80%', 'end 65%'],
  });

  const lineScale = useTransform(scrollYProgress, [0, 1], [0, 1]);

  return (
    <div ref={containerRef} className="relative">
      {/* PC用: 3カードを貫通する水平接続ライン */}
      <div
        aria-hidden="true"
        className="hidden md:block absolute top-[26px] left-[16%] right-[16%] h-px bg-[#D6EAF2]"
      />
      {prefersReduced ? (
        <div
          aria-hidden="true"
          className="hidden md:block absolute top-[25.5px] left-[16%] right-[16%] h-[2px] bg-[#0E4D64]"
        />
      ) : (
        <motion.div
          aria-hidden="true"
          style={{ scaleX: lineScale, transformOrigin: 'left' }}
          className="hidden md:block absolute top-[25.5px] left-[16%] right-[16%] h-[2px] bg-[#0E4D64]"
        />
      )}

      {/* モバイル用: 左側の垂直接続ライン */}
      <div
        aria-hidden="true"
        className="md:hidden absolute top-6 bottom-6 left-4 w-px bg-[#D6EAF2]"
      />
      {prefersReduced ? (
        <div
          aria-hidden="true"
          className="md:hidden absolute top-6 bottom-6 left-[15.5px] w-[2px] bg-[#0E4D64]"
        />
      ) : (
        <motion.div
          aria-hidden="true"
          style={{ scaleY: lineScale, transformOrigin: 'top' }}
          className="md:hidden absolute top-6 bottom-6 left-[15.5px] w-[2px] bg-[#0E4D64]"
        />
      )}

      {children}
    </div>
  );
}
