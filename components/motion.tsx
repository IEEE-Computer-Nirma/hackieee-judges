"use client";

import { MotionConfig } from "motion/react";

/** Movement between places on screen. Everyone who asks for less motion gets none of it. */
export function Motion({ children }: { children: React.ReactNode }) {
  return (
    <MotionConfig reducedMotion="user" transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}>
      {children}
    </MotionConfig>
  );
}
