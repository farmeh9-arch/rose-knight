import { ReactNode } from 'react';
import { motion } from 'motion/react';

interface StoryPanelProps {
  children: ReactNode;
  keyId: string | number;
}

export function StoryPanel({ children, keyId }: StoryPanelProps) {
  return (
    <motion.div
      key={keyId}
      initial={{ opacity: 0, y: 22 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -12 }}
      transition={{ duration: 0.72, ease: [0.16, 1, 0.3, 1] }}
      className="glass-sanctuary relative w-full max-w-lg rounded-2xl px-6 py-6 sm:px-8 sm:py-7"
    >
      {/* Subtle tarnished gold corner filigree accents */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-2.5 right-2.5 h-3 w-3 border-t border-r border-[#C5A059]/45 rounded-tr-sm"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-2.5 left-2.5 h-3 w-3 border-t border-l border-[#C5A059]/45 rounded-tl-sm"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute bottom-2.5 right-2.5 h-3 w-3 border-b border-r border-[#C5A059]/45 rounded-br-sm"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute bottom-2.5 left-2.5 h-3 w-3 border-b border-l border-[#C5A059]/45 rounded-bl-sm"
      />

      {children}
    </motion.div>
  );
}
