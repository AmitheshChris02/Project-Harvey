import React from "react";
import { motion } from "framer-motion";

const E: [number, number, number, number] = [0.16, 1, 0.3, 1];

const Line: React.FC<{ text: string; delay: number; gold?: boolean }> = ({ text, delay, gold }) => {
  let n = 0;
  return (
    <span className={`kl-line${gold ? " kl-gold" : ""}`} aria-hidden="true">
      {text.split(" ").map((word, w, words) => (
        <React.Fragment key={w}>
          <span className="kl-word">
            {word.split("").map((ch) => {
              const i = n++;
              return (
                <motion.span
                  key={i}
                  className="kl-char"
                  initial={{ y: "105%", rotateX: -85, opacity: 0 }}
                  animate={{ y: "0%", rotateX: 0, opacity: 1 }}
                  transition={{ delay: delay + i * 0.028, duration: 0.95, ease: E }}
                  style={{ transformPerspective: 700, transformOrigin: "50% 100%" }}
                >
                  {ch}
                </motion.span>
              );
            })}
          </span>
          {w < words.length - 1 && " "}
        </React.Fragment>
      ))}
    </span>
  );
};

/** Letters flip up out of a mask; the second line is gold with a slow light sweep. */
export const KineticHeadline: React.FC<{ lines: [string, string] }> = ({ lines }) => (
  <h1 aria-label={lines.join(" ")}>
    <Line text={lines[0]} delay={0.15} />
    <Line text={lines[1]} delay={0.55} gold />
  </h1>
);
