import React, { useRef } from "react";
import { motion, useScroll, useTransform, type MotionValue } from "framer-motion";

const Word: React.FC<{ p: MotionValue<number>; range: [number, number]; children: string }> = ({ p, range, children }) => {
  const opacity = useTransform(p, range, [0.14, 1]);
  return (
    <motion.span className="srt-word" style={{ opacity }}>
      {children}{" "}
    </motion.span>
  );
};

/** Lights the sentence up word by word, scrubbed to scroll position. */
export const ScrollRevealText: React.FC<{ text: string; className?: string }> = ({ text, className }) => {
  const ref = useRef<HTMLParagraphElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 0.88", "end 0.42"] });
  const words = text.split(" ");

  return (
    <p ref={ref} className={className}>
      {words.map((w, i) => (
        <Word key={i} p={scrollYProgress} range={[i / words.length, (i + 1) / words.length]}>
          {w}
        </Word>
      ))}
    </p>
  );
};
