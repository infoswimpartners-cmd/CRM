'use client';

import React, { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Plus } from 'lucide-react';
import { FAQ_ITEMS } from './content';
import { EASE_SMOOTH } from './MotionPrimitives';

/**
 * トップページ（SiteFaqSection / FaqAccordion）と完全統一したアコーディオン
 * 白ガラスカード内に 1px水平罫線（#D6EAF2）、Q. プレフィックス、#E6F4F9 円形アイコン（+ → × 回転）
 */
export function FaqAccordion() {
  const [openIds, setOpenIds] = useState<Record<string, boolean>>({
    [FAQ_ITEMS[0].id]: true,
  });
  const prefersReduced = useReducedMotion();

  const toggleItem = (id: string) => {
    setOpenIds((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  return (
    <div className="bg-white/94 rounded-2xl border border-[#D6EAF2] px-4 sm:px-6">
      <div className="divide-y divide-[#D6EAF2]">
        {FAQ_ITEMS.map((item) => {
          const isOpen = Boolean(openIds[item.id]);
          const panelId = `${item.id}-panel`;

          return (
            <div key={item.id}>
              <h3>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  onClick={() => toggleItem(item.id)}
                  className="w-full flex items-start justify-between gap-3 sm:gap-4 min-h-[56px] py-4 sm:py-5 px-2 sm:px-3 text-left cursor-pointer hover:bg-[#F4FAFC] transition-colors duration-200 rounded-xl focus-visible:outline-2 focus-visible:outline-[#0E4D64]"
                >
                  <div className="flex items-baseline gap-2.5 sm:gap-3.5 min-w-0 flex-1">
                    <span
                      aria-hidden="true"
                      className="sp-num text-sm sm:text-base font-bold text-[#0E4D64] shrink-0"
                    >
                      Q.
                    </span>
                    <span className="text-[14px] sm:text-base font-bold text-[#2D3748] leading-relaxed">
                      {item.question}
                    </span>
                  </div>
                  <span
                    aria-hidden="true"
                    className="w-7 h-7 rounded-full bg-[#E6F4F9] flex items-center justify-center shrink-0 mt-0.5 text-[#0E4D64]"
                  >
                    <Plus
                      className={`w-4 h-4 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                        isOpen ? 'rotate-45' : 'rotate-0'
                      }`}
                    />
                  </span>
                </button>
              </h3>

              <AnimatePresence initial={false}>
                {isOpen && (
                  <motion.div
                    id={panelId}
                    initial={prefersReduced ? { opacity: 1 } : { height: 0, opacity: 0 }}
                    animate={
                      prefersReduced
                        ? { opacity: 1 }
                        : { height: 'auto', opacity: 1 }
                    }
                    exit={prefersReduced ? { opacity: 0 } : { height: 0, opacity: 0 }}
                    transition={{ duration: 0.35, ease: EASE_SMOOTH }}
                    className="overflow-hidden"
                  >
                    <div className="pb-5 sm:pb-6 pt-1 pl-7 sm:pl-11 pr-2 sm:pr-3 text-sm sm:text-[15px] text-[#475569] leading-[1.8]">
                      <p className="sp-num">{item.answer}</p>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          );
        })}
      </div>
    </div>
  );
}
