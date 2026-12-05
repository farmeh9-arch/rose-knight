import { ChangeEvent, useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { audioEngine } from '../audio/AudioEngine';

interface LetterVoicePlayerProps {
  src: string;
  pageNumber: 1 | 2 | 3;
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function LetterVoicePlayer({ src, pageNumber }: LetterVoicePlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  // Reset playback and restore ambient volume whenever the page/source changes or unmounts
  useEffect(() => {
    const audio = audioRef.current;
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    audioEngine.setVoiceoverDucking(false);

    if (audio) {
      audio.pause();
      audio.currentTime = 0;
      audio.load();
    }

    return () => {
      if (audio) {
        audio.pause();
      }
      audioEngine.setVoiceoverDucking(false);
    };
  }, [src]);

  const handleTogglePlay = async () => {
    const audio = audioRef.current;
    if (!audio) return;

    if (isPlaying) {
      audio.pause();
      return;
    }

    try {
      // Ensure background sanctuary audio context is awake so ducking applies cleanly
      await audioEngine.unlockAndEnterSanctuary();
      await audio.play();
    } catch {
      setIsPlaying(false);
      audioEngine.setVoiceoverDucking(false);
    }
  };

  const handleSeek = (e: ChangeEvent<HTMLInputElement>) => {
    const audio = audioRef.current;
    if (!audio) return;
    const nextTime = Number(e.target.value);
    if (Number.isFinite(nextTime)) {
      audio.currentTime = nextTime;
      setCurrentTime(nextTime);
    }
  };

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div
      className="mb-3.5 rounded-xl border border-[#4A0E17]/18 bg-[#4A0E17]/[0.055] px-3.5 py-2.5"
      onContextMenu={(e) => e.preventDefault()}
    >
      <p className="mb-2 text-center font-body text-xs font-medium text-[#4A0E17]/90 sm:text-[13px]">
        اگر دوست داری این صفحه را با صدای من بشنو
      </p>

      {/* Hidden native audio element with download disabled */}
      <audio
        ref={audioRef}
        src={src}
        preload="auto"
        controlsList="nodownload noplaybackrate"
        onContextMenu={(e) => e.preventDefault()}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d)) setDuration(d);
        }}
        onDurationChange={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d)) setDuration(d);
        }}
        onTimeUpdate={(e) => {
          setCurrentTime(e.currentTarget.currentTime);
        }}
        onPlay={() => {
          setIsPlaying(true);
          audioEngine.setVoiceoverDucking(true);
        }}
        onPause={() => {
          setIsPlaying(false);
          audioEngine.setVoiceoverDucking(false);
        }}
        onEnded={() => {
          setIsPlaying(false);
          setCurrentTime(0);
          audioEngine.setVoiceoverDucking(false);
        }}
        className="hidden"
      />

      <div className="flex items-center gap-3" dir="ltr">
        <button
          type="button"
          onClick={handleTogglePlay}
          aria-label={isPlaying ? `توقف صدای صفحه ${pageNumber}` : `پخش صدای صفحه ${pageNumber}`}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#4A0E17] text-[#F5E6D3] shadow-sm transition-transform hover:bg-[#5E121E] active:scale-95 cursor-pointer"
        >
          {isPlaying ? (
            <Pause className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Play className="h-4 w-4 translate-x-[1px]" aria-hidden="true" />
          )}
        </button>

        <div className="flex flex-1 flex-col gap-1">
          <div className="relative flex h-5 items-center">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#4A0E17]/15">
              <div
                className="h-full rounded-full bg-[#4A0E17] transition-[width] duration-100"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <input
              type="range"
              min={0}
              max={duration || 0}
              step={0.1}
              value={currentTime}
              onChange={handleSeek}
              aria-label="نوار پیشرفت صوت"
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            />
          </div>

          <div className="flex items-center justify-between font-body text-[11px] font-medium text-[#5B3B1E]/80 tabular-nums">
            <span>{formatTime(currentTime)}</span>
            <span>{duration > 0 ? formatTime(duration) : '--:--'}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
