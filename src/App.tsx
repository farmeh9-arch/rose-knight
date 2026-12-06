import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeft, Loader2, Volume2, VolumeX } from 'lucide-react';
import { audioEngine } from './audio/AudioEngine';
import { AdminPortal } from './components/AdminPortal';
import { EmberDustCanvas } from './components/EmberDustCanvas';
import { SceneBackdrop } from './components/SceneBackdrop';
import { SceneLetter3D } from './components/SceneLetter3D';
import { StoryPanel } from './components/StoryPanel';
import { requestGyroPermissionIfNeeded, useParallax } from './hooks/useParallax';
import { sanitizeField, saveLeadStep } from './services/webhook';
import { PRELOAD_SCENE_URLS, SCENE_VISUALS, SceneId } from './types/story';
import { preloadAllSceneImages } from './utils/imagePreloader';

function createSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `rk-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function normalizeDigits(raw: string): string {
  const persianDigits = '۰۱۲۳۴۵۶۷۸۹';
  const arabicDigits = '٠١٢٣٤٥٦٧٨٩';
  return raw
    .replace(/[۰-۹]/g, (d) => String(persianDigits.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(arabicDigits.indexOf(d)));
}

export default function App() {
  const [scene, setScene] = useState<SceneId>(1);
  const [sessionId, setSessionId] = useState<string>(() => createSessionId());

  const [name, setName] = useState('');
  const [birthdate, setBirthdate] = useState('');
  const [phone, setPhone] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [submittingLead, setSubmittingLead] = useState(false);

  // Scene 1 timed second dialogue reveal
  const [scene1ShowSecondBox, setScene1ShowSecondBox] = useState(false);
  const [muted, setMuted] = useState(false);
  const [audioPromptDismissed, setAudioPromptDismissed] = useState(false);

  const audioTriggeredRef = useRef(false);
  const parallax = useParallax(true);

  const triggerAudioStart = useCallback(async () => {
    if (audioTriggeredRef.current) return;
    audioTriggeredRef.current = true;
    await requestGyroPermissionIfNeeded();
    await audioEngine.unlockAndEnterSanctuary();
  }, []);

  // Preload all scene WebP paintings aggressively on mount and unlock audio on first interaction
  useEffect(() => {
    preloadAllSceneImages(PRELOAD_SCENE_URLS);

    const handleFirstInteraction = (ev: Event) => {
      if (
        ev.target instanceof Element &&
        ev.target.closest('[data-audio-toggle="true"]')
      ) {
        return;
      }
      void triggerAudioStart();
      window.removeEventListener('pointerdown', handleFirstInteraction);
      window.removeEventListener('keydown', handleFirstInteraction);
    };

    window.addEventListener('pointerdown', handleFirstInteraction, { passive: true });
    window.addEventListener('keydown', handleFirstInteraction, { passive: true });

    return () => {
      window.removeEventListener('pointerdown', handleFirstInteraction);
      window.removeEventListener('keydown', handleFirstInteraction);
      audioEngine.dispose();
    };
  }, [triggerAudioStart]);

  // Adjust audio ambience subtly per scene & preload letter voiceovers before Scene 8
  useEffect(() => {
    audioEngine.setSceneMix(scene);
    if (scene >= 6) {
      audioEngine.preloadVoiceovers();
    }
    if (scene !== 8) {
      audioEngine.setVoiceoverDucking(false);
    }
  }, [scene]);

  // Scene 1 pause before showing the second letter-style dialogue box
  useEffect(() => {
    if (scene !== 1) {
      setScene1ShowSecondBox(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setScene1ShowSecondBox(true);
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [scene]);

  const activeParticles = useMemo(() => {
    if (scene === 8) {
      return { emberIntensity: 0.45, dustIntensity: 0.75, rainVisible: false };
    }
    const cfg = SCENE_VISUALS[scene];
    return {
      emberIntensity: cfg.emberIntensity,
      dustIntensity: cfg.dustIntensity,
      rainVisible: cfg.rainVisible,
    };
  }, [scene]);

  const goToScene = (target: SceneId) => {
    setErrorMsg('');
    setScene(target);
  };

  const handleEnterSanctuary = async () => {
    await triggerAudioStart();
    goToScene(2);
  };

  const handleToggleAudio = async () => {
    const wasStarted = audioTriggeredRef.current;
    setAudioPromptDismissed(true);

    if (!wasStarted) {
      await triggerAudioStart();
      if (audioEngine.isMuted()) {
        const nextMuted = audioEngine.toggleMute();
        setMuted(nextMuted);
      } else {
        setMuted(false);
      }
      return;
    }

    const nextMuted = audioEngine.toggleMute();
    setMuted(nextMuted);
  };

  const handleRestartFromBeginning = () => {
    audioEngine.setVoiceoverDucking(false);
    setSessionId(createSessionId());
    setName('');
    setBirthdate('');
    setPhone('');
    setErrorMsg('');
    setScene(1);
  };

  const handleNameSubmit = (e: FormEvent) => {
    e.preventDefault();
    const sanitized = sanitizeField(name, 80);
    if (!sanitized) {
      setErrorMsg('لطفاً نامت را بنویس تا شوالیه تو را صدا بزند.');
      return;
    }
    setName(sanitized);
    void saveLeadStep({ sessionId, name: sanitized });
    goToScene(3);
  };

  const handleBirthdateSubmit = (e: FormEvent) => {
    e.preventDefault();
    const sanitized = sanitizeField(birthdate, 80);
    if (sanitized.length < 2) {
      setErrorMsg('لطفاً روز و ماه تولدت را بنویس.');
      return;
    }
    setBirthdate(sanitized);
    void saveLeadStep({
      sessionId,
      name: sanitizeField(name, 80),
      birthdate: sanitized,
    });
    goToScene(5);
  };

  const handlePhoneSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submittingLead) return;

    const normalizedPhone = sanitizeField(normalizeDigits(phone).replace(/[^\d+]/g, ''), 24);
    if (normalizedPhone.length < 10) {
      setErrorMsg('لطفاً شماره تماس معتبری وارد کن (مثلاً 09166275770).');
      return;
    }

    const sanitizedName = sanitizeField(name, 80);
    const sanitizedBirthdate = sanitizeField(birthdate, 80);

    setErrorMsg('');
    setSubmittingLead(true);
    setName(sanitizedName);
    setBirthdate(sanitizedBirthdate);
    setPhone(normalizedPhone);

    await saveLeadStep({
      sessionId,
      name: sanitizedName,
      birthdate: sanitizedBirthdate,
      phone: normalizedPhone,
    });

    setSubmittingLead(false);
    goToScene(7);
  };

  const handleCompleteLetter = useCallback(() => {
    void saveLeadStep({
      sessionId,
      name: name.trim(),
      birthdate: birthdate.trim(),
      phone: phone.trim(),
      completed: true,
    });
  }, [sessionId, name, birthdate, phone]);

  return (
    <main className="relative min-h-dvh w-full overflow-hidden bg-[#070506] text-[#F5E6D3]">
      {/* Baroque oil-painting parallax backdrop for Scenes 1-7 and Welcome Scene 9 */}
      {scene !== 8 && (
        <SceneBackdrop sceneId={scene as Exclude<SceneId, 8>} parallax={parallax} />
      )}

      {/* Living Canvas: Dust motes, fireplace embers, nocturnal rain */}
      <EmberDustCanvas
        emberIntensity={activeParticles.emberIntensity}
        dustIntensity={activeParticles.dustIntensity}
        rainVisible={activeParticles.rainVisible}
        parallaxX={parallax.x}
        parallaxY={parallax.y}
      />

      {/* Minimal Top Brand & Audio Control */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-30 flex items-center justify-between gap-2 px-4 pt-4 sm:px-8 sm:pt-6">
        <div className="pointer-events-auto flex shrink-0 items-center gap-2 rounded-full border border-[#C5A059]/25 bg-[#0B0708]/60 px-3.5 py-1.5 backdrop-blur-md">
          <span className="font-display text-base tracking-wide text-[#F5E6D3]">شوالیه رز</span>
        </div>

        <div data-audio-toggle="true" className="pointer-events-auto flex items-center gap-2.5">
          <AnimatePresence>
            {!audioPromptDismissed && (
              <motion.button
                key="audio-prompt-tooltip"
                type="button"
                onClick={handleToggleAudio}
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -8, transition: { duration: 0.35, ease: [0.16, 1, 0.3, 1] } }}
                transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
                className="audio-hint-breathe max-w-[188px] rounded-xl border border-[#C5A059]/30 bg-[#0B0708]/78 px-3 py-1.5 text-right font-body text-[11px] leading-[1.5] text-[#F5E6D3]/92 backdrop-blur-md cursor-pointer sm:max-w-none sm:px-3.5 sm:text-xs sm:whitespace-nowrap"
              >
                برای شنیدن صدای باران و موسیقی دکمه را لمس کنید 🎧
              </motion.button>
            )}
          </AnimatePresence>

          <button
            type="button"
            onClick={handleToggleAudio}
            aria-label={muted ? 'روشن کردن صدا' : 'بی‌صدا کردن محیط'}
            className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full border border-[#C5A059]/30 bg-[#0B0708]/65 text-[#F5E6D3] backdrop-blur-md transition-colors hover:border-[#F5E6D3]/60 cursor-pointer"
          >
            {muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
          </button>
        </div>
      </header>

      {/* Foreground Narrative Stages 1 - 7 & Final Welcome Scene 9 */}
      {scene !== 8 && (
        <div className="relative z-20 flex min-h-dvh w-full flex-col justify-end px-4 pt-20 pb-6 sm:px-6 sm:pb-10">
          <div className="mx-auto flex w-full max-w-md flex-col items-center gap-3.5">
            <AnimatePresence mode="wait">
              {scene === 1 && (
                <StoryPanel keyId="scene-1">
                  <div className="space-y-4 text-right">
                    {/* First Letter-Style Box */}
                    <div className="rounded-xl border border-[#C5A059]/25 bg-[#F5E6D3]/[0.06] px-4 py-3.5">
                      <p className="font-display text-xl leading-relaxed tracking-wide text-[#F5E6D3] sm:text-2xl">
                        به خونه خوش امدی جنگجوی خسته
                      </p>
                    </div>

                    {/* Second Text Box appearing after dramatic pause */}
                    <AnimatePresence>
                      {scene1ShowSecondBox && (
                        <motion.div
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.85, ease: [0.16, 1, 0.3, 1] }}
                          className="space-y-5"
                        >
                          <p className="font-body text-base leading-8 text-[#F5E6D3]/92 sm:text-lg">
                            چند لحظه شمشیرت رو زمین بذار... می خوام روی زخم هات مرهم بذارم
                          </p>
                          <div className="flex justify-end">
                            <button
                              type="button"
                              onClick={handleEnterSanctuary}
                              className="royal-pulse-btn inline-flex min-h-[48px] w-full items-center justify-center rounded-xl px-7 py-3 font-body text-base font-semibold cursor-pointer sm:w-auto whitespace-nowrap"
                            >
                              ورود به پناهگاه
                            </button>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                </StoryPanel>
              )}

              {scene === 2 && (
                <StoryPanel keyId="scene-2">
                  <form onSubmit={handleNameSubmit} className="space-y-5 text-right" noValidate>
                    <label
                      htmlFor="visitor-name"
                      className="block font-body text-lg leading-8 font-medium text-[#F5E6D3]"
                    >
                      دوست داری با چه اسمی صدات بزنم، دوست من؟
                    </label>

                    <div className="flex items-stretch gap-2.5">
                      <input
                        id="visitor-name"
                        type="text"
                        value={name}
                        onChange={(e) => {
                          setName(e.target.value);
                          if (errorMsg) setErrorMsg('');
                        }}
                        placeholder="نام تو..."
                        autoComplete="given-name"
                        autoFocus
                        className="min-h-[48px] w-full rounded-xl border border-[#C5A059]/35 bg-[#070506]/70 px-4 py-3 font-body text-base text-[#F5E6D3] placeholder-[#F5E6D3]/40 focus:border-[#F5E6D3] focus:outline-none"
                      />
                      <button
                        type="submit"
                        aria-label="ادامه"
                        className="royal-pulse-btn flex min-h-[48px] min-w-[54px] shrink-0 items-center justify-center rounded-xl px-4 cursor-pointer"
                      >
                        <ArrowLeft className="h-5 w-5" />
                      </button>
                    </div>

                    {errorMsg && (
                      <p role="alert" className="font-body text-sm text-[#F3B5B5]">
                        {errorMsg}
                      </p>
                    )}
                  </form>
                </StoryPanel>
              )}

              {scene === 3 && (
                <StoryPanel keyId="scene-3">
                  <div className="space-y-5 text-right">
                    <p className="font-body text-base leading-8 whitespace-pre-line text-[#F5E6D3]/95 sm:text-lg">
                      {'(آرام و زمزمه وار اسمت را تکرار می کنم)\nچه اسم با شکوهی ! تا ابد در قلب شوالیه حک شد'}
                    </p>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => goToScene(4)}
                        className="royal-pulse-btn inline-flex min-h-[48px] w-full items-center justify-center rounded-xl px-7 py-3 font-body text-base font-semibold cursor-pointer sm:w-auto whitespace-nowrap"
                      >
                        مچکرم شوالیه
                      </button>
                    </div>
                  </div>
                </StoryPanel>
              )}

              {scene === 4 && (
                <StoryPanel keyId="scene-4">
                  <form onSubmit={handleBirthdateSubmit} className="space-y-4 text-right" noValidate>
                    <label
                      htmlFor="visitor-birthdate"
                      className="block font-body text-lg leading-8 font-medium text-[#F5E6D3]"
                    >
                      چه روزی از روزهای سال با آمدنت جهان را زیباتر کردی؟
                    </label>

                    <div className="space-y-2">
                      <input
                        id="visitor-birthdate"
                        type="text"
                        dir="rtl"
                        value={birthdate}
                        onChange={(e) => {
                          setBirthdate(e.target.value);
                          if (errorMsg) setErrorMsg('');
                        }}
                        placeholder="مثال: ۳ بهمن ۱۳۹۴"
                        autoFocus
                        className="min-h-[48px] w-full rounded-xl border border-[#C5A059]/35 bg-[#070506]/70 px-4 py-3 text-right font-body text-base text-[#F5E6D3] placeholder-[#F5E6D3]/45 focus:border-[#F5E6D3] focus:outline-none"
                      />
                      <p className="font-body text-xs leading-6 text-[#F5E6D3]/70">
                        می‌توانی روز، ماه و سال تولدت را به حروف یا عدد بنویسی.
                      </p>
                    </div>

                    {errorMsg && (
                      <p role="alert" className="font-body text-sm text-[#F3B5B5]">
                        {errorMsg}
                      </p>
                    )}

                    <div className="flex justify-end pt-1">
                      <button
                        type="submit"
                        className="royal-pulse-btn inline-flex min-h-[48px] w-full items-center justify-center rounded-xl px-8 py-3 font-body text-base font-semibold cursor-pointer sm:w-auto whitespace-nowrap"
                      >
                        ادامه
                      </button>
                    </div>
                  </form>
                </StoryPanel>
              )}

              {scene === 5 && (
                <StoryPanel keyId="scene-5">
                  <div className="space-y-5 text-right">
                    <p className="font-body text-base leading-8 whitespace-pre-line text-[#F5E6D3]/95 sm:text-lg">
                      {`(پارچه سفیدی را دور زخم دستت بستم و بعد با لبخند بهت نگاه کردم)\nجهان واقعاً خوشبخته که تو رو داره، ${name}`}
                    </p>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => goToScene(6)}
                        className="royal-pulse-btn inline-flex min-h-[48px] w-full items-center justify-center rounded-xl px-8 py-3 font-body text-base font-semibold cursor-pointer sm:w-auto whitespace-nowrap"
                      >
                        ادامه
                      </button>
                    </div>
                  </div>
                </StoryPanel>
              )}

              {scene === 6 && (
                <StoryPanel keyId="scene-6">
                  <form onSubmit={handlePhoneSubmit} className="space-y-5 text-right" noValidate>
                    <label
                      htmlFor="visitor-phone"
                      className="block font-body text-lg leading-8 font-medium text-[#F5E6D3]"
                    >
                      کجا نامه‌ها را به دستت برسونم؟
                    </label>

                    <input
                      id="visitor-phone"
                      type="tel"
                      inputMode="tel"
                      dir="ltr"
                      value={phone}
                      onChange={(e) => {
                        setPhone(e.target.value);
                        if (errorMsg) setErrorMsg('');
                      }}
                      placeholder="09166275770"
                      autoComplete="tel"
                      autoFocus
                      className="min-h-[48px] w-full rounded-xl border border-[#C5A059]/35 bg-[#070506]/70 px-4 py-3 text-center font-body text-lg tracking-wider text-[#F5E6D3] placeholder-[#F5E6D3]/40 focus:border-[#F5E6D3] focus:outline-none tabular-nums"
                    />

                    {errorMsg && (
                      <p role="alert" className="font-body text-sm text-[#F3B5B5]">
                        {errorMsg}
                      </p>
                    )}

                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={submittingLead}
                        className="royal-pulse-btn inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl px-8 py-3 font-body text-base font-semibold cursor-pointer disabled:opacity-80 sm:w-auto whitespace-nowrap"
                      >
                        {submittingLead ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin text-[#4A0E17]" aria-hidden="true" />
                            <span>در حال مهر و موم نامه...</span>
                          </>
                        ) : (
                          <span>ثبت و ادامه</span>
                        )}
                      </button>
                    </div>
                  </form>
                </StoryPanel>
              )}

              {scene === 7 && (
                <StoryPanel keyId="scene-7">
                  <div className="space-y-5 text-right">
                    <p className="font-body text-base leading-8 whitespace-pre-line text-[#F5E6D3]/95 sm:text-lg">
                      {`(با احترام و اطمینان، آرام سرم را یک‌بار پایین می‌آورم و لبخند می‌زنم. کاغذ کاهی پاکت نامه ای را از جیب شنل سرخم بیرون می‌آورم و به دستت می‌سپارم)\n${name} اولین نامه‌ات همین حالا اینجاست،`}
                    </p>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => goToScene(8)}
                        className="royal-pulse-btn inline-flex min-h-[48px] w-full items-center justify-center rounded-xl px-7 py-3 font-body text-base font-semibold cursor-pointer sm:w-auto whitespace-nowrap"
                      >
                        خواندن اولین نامه ❤️
                      </button>
                    </div>
                  </div>
                </StoryPanel>
              )}
              {scene === 9 && (
                <StoryPanel keyId="scene-9">
                  <div className="space-y-6 text-center">
                    <div className="rounded-xl border border-[#C5A059]/30 bg-[#F5E6D3]/[0.07] px-5 py-4">
                      <p className="font-display text-xl leading-relaxed tracking-wide text-[#F5E6D3] sm:text-2xl">
                        {`به خانواده ی شوالیه رز خوش آمدی، ${name || 'دوست عزیز'}`}
                      </p>
                    </div>
                    <div className="flex justify-center">
                      <button
                        type="button"
                        onClick={handleRestartFromBeginning}
                        className="royal-pulse-btn inline-flex min-h-[48px] w-full items-center justify-center rounded-xl px-7 py-3 font-body text-base font-semibold cursor-pointer sm:w-auto whitespace-nowrap"
                      >
                        بازخوانی نامه از اول
                      </button>
                    </div>
                  </div>
                </StoryPanel>
              )}
            </AnimatePresence>
          </div>
        </div>
      )}

      {/* Scene 8: 3D Wax Seal Break & 3-Page Handwritten Parchment Letter */}
      <AnimatePresence>
        {scene === 8 && (
          <SceneLetter3D
            userName={name}
            parallax={parallax}
            onCompleteLetter={handleCompleteLetter}
            onProceedToWelcome={() => goToScene(9)}
          />
        )}
      </AnimatePresence>

      {/* Discreet Admin Portal (faint Rose trigger only on Scene 1) */}
      <AdminPortal isLandingScene={scene === 1} />
    </main>
  );
}
