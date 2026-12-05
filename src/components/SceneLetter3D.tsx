import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { audioEngine, LETTER_VOICEOVER_URLS } from '../audio/AudioEngine';
import { ParallaxOffset } from '../hooks/useParallax';
import { LetterVoicePlayer } from './LetterVoicePlayer';

interface SceneLetter3DProps {
  userName: string;
  parallax: ParallaxOffset;
  onCompleteLetter: () => void;
  onProceedToWelcome: () => void;
}

type LetterStage = 'sealed' | 'breaking' | 'unfolding' | 'reading';

function RoseWaxSealSvg({ cracked = false }: { cracked?: boolean }) {
  return (
    <svg viewBox="0 0 120 120" className="h-24 w-24 drop-shadow-[0_10px_22px_rgba(0,0,0,0.65)]" aria-hidden="true">
      <defs>
        <radialGradient id="waxGrad" cx="38%" cy="32%" r="68%">
          <stop offset="0%" stopColor="#8B1D2C" />
          <stop offset="55%" stopColor="#58101A" />
          <stop offset="100%" stopColor="#2E070D" />
        </radialGradient>
      </defs>
      <path
        d="M60 8 C74 7, 88 14, 98 25 C109 37, 113 52, 110 68 C108 83, 98 98, 84 106 C70 113, 51 114, 37 107 C22 100, 12 86, 10 70 C7 54, 12 37, 23 25 C34 14, 46 9, 60 8 Z"
        fill="url(#waxGrad)"
        stroke="#360910"
        strokeWidth="2"
      />
      <circle cx="60" cy="60" r="38" fill="none" stroke="#9E2A3B" strokeWidth="1.8" opacity="0.65" />
      <circle cx="60" cy="60" r="35" fill="none" stroke="#240509" strokeWidth="1.2" opacity="0.7" />
      <g fill="none" stroke="#D9A88F" strokeWidth="1.7" strokeLinecap="round" opacity="0.82">
        <path d="M60 36c6 4 9 9.5 9 14.5 0 6-4 10.5-9 13.5-5-3-9-7.5-9-13.5 0-5 3-10.5 9-14.5Z" />
        <path d="M51 48c-4.5.8-7.5 4-7.5 8 0 5 5 9.5 16.5 13 11.5-3.5 16.5-8 16.5-13 0-4-3-7.2-7.5-8" />
        <path d="M55 47c2 3 8 3 10 0" />
        <path d="M60 69v15" />
        <path d="M60 77c-5-2-9-1-11 2" />
        <path d="M60 75c5-2 9-1 11 2" />
      </g>
      {cracked && (
        <path
          d="M57 12 L62 38 L54 58 L65 82 L58 109"
          fill="none"
          stroke="#F5E6D3"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
      )}
    </svg>
  );
}

export function SceneLetter3D({
  userName,
  parallax,
  onCompleteLetter,
  onProceedToWelcome,
}: SceneLetter3DProps) {
  const [stage, setStage] = useState<LetterStage>('sealed');
  const [page, setPage] = useState<1 | 2 | 3>(1);
  const completedSentRef = useRef(false);
  const scrollBodyRef = useRef<HTMLDivElement | null>(null);

  // Automatic 3D sequence: sealed -> wax seal breaks -> parchment unfolds -> reading Page 1
  useEffect(() => {
    audioEngine.preloadVoiceovers();

    const t1 = window.setTimeout(() => {
      setStage('breaking');
      audioEngine.playWaxBreak();
    }, 600);

    const t2 = window.setTimeout(() => {
      setStage('unfolding');
    }, 1350);

    const t3 = window.setTimeout(() => {
      setStage('reading');
    }, 2050);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      audioEngine.setVoiceoverDucking(false);
    };
  }, []);

  // Trigger completion tracking once the user reaches Page 3
  useEffect(() => {
    if (stage === 'reading' && page === 3 && !completedSentRef.current) {
      completedSentRef.current = true;
      onCompleteLetter();
    }
  }, [stage, page, onCompleteLetter]);

  // Reset scroll top immediately on page flip without blocking layout
  useEffect(() => {
    if (scrollBodyRef.current) {
      scrollBodyRef.current.scrollTop = 0;
    }
  }, [page]);

  const handleNextPage = (next: 2 | 3) => {
    audioEngine.playPageTurn();
    audioEngine.setVoiceoverDucking(false);
    setPage(next);
  };

  const handlePrevPage = (prev: 1 | 2) => {
    audioEngine.playPageTurn();
    audioEngine.setVoiceoverDucking(false);
    setPage(prev);
  };

  const handleFinishToWelcome = () => {
    audioEngine.setVoiceoverDucking(false);
    onProceedToWelcome();
  };

  const tiltX = parallax.y * -2.5;
  const tiltY = parallax.x * 3;

  return (
    <motion.section
      key="scene-8"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
      className="relative z-20 flex min-h-dvh w-full flex-col items-center justify-center px-4 py-14 sm:px-6"
    >
      {/* Warm hearth ambient backdrop behind the 3D letter */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0"
        style={{
          background:
            'radial-gradient(circle at 50% 42%, rgba(92, 22, 28, 0.42), rgba(14, 7, 9, 0.94) 68%, #070506 100%)',
        }}
      />
      <div
        aria-hidden="true"
        className="candle-glow-layer pointer-events-none fixed inset-0 z-0"
        style={{
          background:
            'radial-gradient(ellipse 60% 45% at 50% 30%, rgba(226, 149, 64, 0.2), transparent 72%)',
        }}
      />

      <div className="perspective-1400 relative z-10 w-full max-w-xl">
        <AnimatePresence mode="wait">
          {stage !== 'reading' ? (
            /* Phase A: 3D Envelope, Breaking Wax Seal & Unfolding Parchment */
            <motion.div
              key="envelope-unfold"
              initial={{ opacity: 0, scale: 0.92, rotateX: 12 }}
              animate={{
                opacity: stage === 'unfolding' ? 0 : 1,
                scale: stage === 'unfolding' ? 1.04 : 1,
                rotateX: stage === 'unfolding' ? -16 : tiltX,
                rotateY: tiltY,
              }}
              exit={{ opacity: 0, scale: 1.03 }}
              transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
              className="preserve-3d mx-auto flex max-w-md flex-col items-center justify-center"
            >
              <div className="parchment-paper relative w-full overflow-hidden rounded-xl border border-[#8A6B32]/50 p-8 sm:p-10">
                <motion.div
                  animate={{
                    rotateX: stage === 'unfolding' ? 160 : stage === 'breaking' ? 18 : 0,
                  }}
                  transition={{ duration: 0.75, ease: [0.16, 1, 0.3, 1] }}
                  style={{ transformOrigin: 'top center' }}
                  className="preserve-3d relative z-10 flex h-44 flex-col items-center justify-center border-b border-[#8A6B32]/30"
                >
                  <p className="font-handwriting text-center text-2xl text-[#4A0E17] sm:text-3xl">
                    برای {userName || 'دوست عزیز'}
                  </p>
                  <p className="mt-2 font-body text-xs tracking-wide text-[#5C3A21]/75">
                    مهر و موم شده با نشان رز سرخ
                  </p>
                </motion.div>

                <div className="relative z-20 -mt-12 flex justify-center">
                  <motion.div
                    animate={
                      stage === 'breaking' || stage === 'unfolding'
                        ? { scale: [1, 1.12, 0.88], opacity: [1, 1, 0], rotate: [0, -6, 12] }
                        : { scale: 1, opacity: 1 }
                    }
                    transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
                  >
                    <RoseWaxSealSvg cracked={stage !== 'sealed'} />
                  </motion.div>
                </div>
              </div>
            </motion.div>
          ) : (
            /* Phase B: Stationary GPU-composited Parchment Frame with Instant Page Crossfade */
            <motion.div
              key="letter-reader"
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
              className="w-full"
            >
              <article className="parchment-paper relative flex max-h-[84dvh] flex-col justify-between rounded-xl px-5 py-5 sm:px-9 sm:py-7">
                {/* Top Ornamental Header & Page Indicator */}
                <div className="mb-3 flex items-center justify-between border-b border-[#6E4927]/25 pb-2.5">
                  <div className="flex items-center gap-2 text-[#4A0E17]">
                    <svg
                      viewBox="0 0 24 24"
                      className="h-5 w-5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      aria-hidden="true"
                    >
                      <path d="M12 4c2.5 2 3.8 4.4 3.8 6.8 0 2.7-1.7 4.7-3.8 6-2.1-1.3-3.8-3.3-3.8-6C8.2 8.4 9.5 6 12 4Z" />
                      <path d="M8.5 10c-2 .4-3.2 1.8-3.2 3.6 0 2.2 2.2 4.1 6.7 5.4 4.5-1.3 6.7-3.2 6.7-5.4 0-1.8-1.2-3.2-3.2-3.6" />
                    </svg>
                    <span className="font-body text-xs font-semibold text-[#4A0E17]/85">نامه شوالیه رز</span>
                  </div>
                  <span className="font-body text-xs font-medium text-[#5B3B1E]/75 tabular-nums">
                    صفحه {page} از ۳
                  </span>
                </div>

                {/* Minimalist Voiceover Player pinned cleanly at top of each letter page */}
                <LetterVoicePlayer src={LETTER_VOICEOVER_URLS[page]} pageNumber={page} />

                {/* Fast, lag-free letter body crossfade */}
                <div ref={scrollBodyRef} className="parchment-scroll flex-1 overflow-y-auto pl-1">
                  <AnimatePresence mode="popLayout" initial={false}>
                    <motion.div
                      key={`letter-body-${page}`}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                      className="will-change-transform"
                    >
                      {page === 1 && (
                        <div className="font-handwriting space-y-4 text-right text-[1.24rem] leading-[2.3] text-[#261411] sm:text-[1.38rem] sm:leading-[2.4]">
                          <p className="font-bold text-[#4A0E17]">به دوست عزیزم؛</p>
                          <p>
                            از اعماق قلبم خوشحالم که با تو آشنا شدم. انگار سرنوشت مقدر کرده بود که یک روز، در این لحظات ما با همدیگر آشنا شویم. درهمان ثانیه ی اول محو چشم های تو شدم. نگاه عمیق و پرمعنایی داری. بعد لبخند تو. حس کردم حتی با چند ثانیه از لبخندت نوری تسکین دهنده به جهان تابیده شد. همه ی جزئیات درباره تو زیبا و به یاد ماندنی هستند؛ ولی می دانی من بیش از همه چه چیز را تحسین می کنم ؟ زخم های تو... ردهایی درخشان که روی روح و جسم برجای مانده. می پرسی مگر زخم هم زیبایی دارد ؟
                          </p>
                        </div>
                      )}

                      {page === 2 && (
                        <div className="font-handwriting space-y-5 text-right text-[1.24rem] leading-[2.3] text-[#261411] sm:text-[1.38rem] sm:leading-[2.4]">
                          <p>
                            هنر زاده ی رنج است. از شکستگی های ما نور ساطع و روح عمیق تر می شود . گواهی و نشان رسالت ما هستند . نشان اینکه در جنگ با مشکلات زندگی زخمی شدیم ولی درخشنده و قدرتمند تر از همیشه شمشیر را رو به آسمان بلند کردیم. کم نیاوردیم و تا آخرین نفس ادامه خواهیم داد . برای آرزوهایی که جانمان را برایشان می دهیم. با تمام وجودم بهت افتخار می کنم. همیشه این جمله رو با خود تکرار می کنم و باعث دلگرمی من می شود . اکنون آن را به تو هدیه می دهم:
                          </p>
                          <p className="py-2 text-center text-[1.38rem] font-bold text-[#4A0E17] sm:text-[1.58rem]">
                            {'<< از سرخیِ زخم، رز رویید >>'}
                          </p>
                        </div>
                      )}

                      {page === 3 && (
                        <div className="font-handwriting space-y-5 py-1 text-right text-[1.3rem] leading-[2.4] text-[#261411] sm:text-[1.46rem] sm:leading-[2.5]">
                          <p>
                            از این ثانیه، من، شوالیه رز، کنارت هستم و دیگر قرار نیست در مسیرت تنها باشی.
                          </p>
                          <p>شوالیه‌ت هر لحظه کنارت خواهد ماند.</p>
                          <p>با تمام روحم بهت یقین دارم</p>
                          <div className="pt-3 text-left text-[#4A0E17]">
                            <p>با احترام و محبت</p>
                            <p className="mt-1 text-[1.5rem] font-bold sm:text-[1.7rem]">شوالیه رز</p>
                          </div>
                        </div>
                      )}
                    </motion.div>
                  </AnimatePresence>
                </div>

                {/* Page Navigation Controls */}
                <div className="mt-5 flex items-center justify-between gap-3 border-t border-[#6E4927]/25 pt-3.5">
                  {page > 1 ? (
                    <button
                      type="button"
                      onClick={() => handlePrevPage((page - 1) as 1 | 2)}
                      className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-[#4A0E17]/25 px-4 py-2 font-body text-sm font-medium text-[#4A0E17] transition-colors hover:bg-[#4A0E17]/10 cursor-pointer whitespace-nowrap"
                    >
                      صفحه قبل
                    </button>
                  ) : (
                    <span />
                  )}

                  {page === 1 && (
                    <button
                      type="button"
                      onClick={() => handleNextPage(2)}
                      className="inline-flex min-h-[46px] items-center justify-center rounded-xl bg-[#4A0E17] px-7 py-2.5 font-body text-sm font-semibold text-[#F5E6D3] shadow-lg transition-transform hover:bg-[#5E121E] active:scale-[0.98] cursor-pointer whitespace-nowrap"
                    >
                      صفحه بعد
                    </button>
                  )}

                  {page === 2 && (
                    <button
                      type="button"
                      onClick={() => handleNextPage(3)}
                      className="inline-flex min-h-[46px] items-center justify-center rounded-xl bg-[#4A0E17] px-7 py-2.5 font-body text-sm font-semibold text-[#F5E6D3] shadow-lg transition-transform hover:bg-[#5E121E] active:scale-[0.98] cursor-pointer whitespace-nowrap"
                    >
                      ورق زدن
                    </button>
                  )}

                  {page === 3 && (
                    <button
                      type="button"
                      onClick={handleFinishToWelcome}
                      className="inline-flex min-h-[46px] items-center justify-center rounded-xl bg-[#4A0E17] px-6 py-2.5 font-body text-sm font-semibold text-[#F5E6D3] shadow-lg transition-transform hover:bg-[#5E121E] active:scale-[0.98] cursor-pointer whitespace-nowrap"
                    >
                      مشتاق نامه ی بعدی هستم 💌
                    </button>
                  )}
                </div>
              </article>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.section>
  );
}
