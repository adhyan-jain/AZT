"use client";

import { motion, useReducedMotion } from "motion/react";

export function ActiveIndicator({ group }: { group: string }) {
  const reduce = useReducedMotion();
  return <motion.span aria-hidden className="public-active-indicator" layoutId={reduce ? undefined : group}
    transition={{ layout: { duration: 0.24, ease: [0.2, 0.8, 0.2, 1] } }} />;
}
