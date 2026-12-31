import { useCallback, useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { FINALE, PERSONAL_LETTER, WISHES } from './data/wishes';
import { RomanticPianoEngine } from './audio/pianoEngine';
import {
  ParticleTypographyEngine,
  type EngineSnapshot,
} from './engine/particleEngine';
import { LetterModal } from './components/LetterModal';

const INITIAL_SNAPSHOT: EngineSnapshot = {
  phase: 'dark',
  wishIndex: 0,
  totalWishes: WISHES.length,
  progress: 0,
  showFinaleUI: false,
};

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<ParticleTypographyEngine | null>(null);
  const audioRef = useRef<RomanticPianoEngine | null>(null);
  const userMutedRef = useRef(false);

  const [snapshot, setSnapshot] = useState<EngineSnapshot>(INITIAL_SNAPSHOT);
  const [isMusicPlaying, setIsMusicPlaying] = useState(false);
  const [hasInteracted, setHasInteracted] = useState(false);
  const [isLetterOpen, setIsLetterOpen] = useState(false);

  // Initialize particle engine & piano synthesizer once
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const audio = new RomanticPianoEngine();
    audioRef.current = audio;

    const engine = new ParticleTypographyEngine({
      canvas,
      wishes: WISHES,
      finaleHeadline: FINALE.headline,
      onSnapshot: (next) => setSnapshot(next),
      onChime: (variant) => {
        audio.playConvergenceChime(variant);
      },
    });
    engineRef.current = engine;
    void engine.start();

    return () => {
      engine.dispose();
      engineRef.current = null;
      audio.dispose();
      audioRef.current = null;
    };
  }, []);

  // Sync letter modal open state with canvas dimming/interaction
  useEffect(() => {
    engineRef.current?.setLetterOpen(isLetterOpen);
  }, [isLetterOpen]);

  // Start soft romantic piano on the user's first interaction (browser autoplay compliance)
  useEffect(() => {
    if (hasInteracted) return;

    const handleFirstInteraction = (e: Event) => {
      // Ignore clicks directly on the sound toggle button so it handles its own state cleanly
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-audio-toggle="true"]')) {
        setHasInteracted(true);
        return;
      }

      setHasInteracted(true);
      if (!userMutedRef.current && audioRef.current && !audioRef.current.getPlaying()) {
        void audioRef.current.start().then((started) => {
          if (started) setIsMusicPlaying(true);
        });
      }
    };

    window.addEventListener('pointerdown', handleFirstInteraction, { passive: true });
    window.addEventListener('keydown', handleFirstInteraction, { passive: true });

    return () => {
      window.removeEventListener('pointerdown', handleFirstInteraction);
      window.removeEventListener('keydown', handleFirstInteraction);
    };
  }, [hasInteracted]);

  const handleToggleMusic = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio) return;

    setHasInteracted(true);
    const playing = await audio.toggle();
    userMutedRef.current = !playing;
    setIsMusicPlaying(playing);
  }, []);

  const handleOpenLetter = useCallback(() => {
    setIsLetterOpen(true);
    // If music hasn't started yet and user didn't mute, gently begin when opening the letter
    if (!userMutedRef.current && audioRef.current && !audioRef.current.getPlaying()) {
      void audioRef.current.start().then((started) => {
        if (started) setIsMusicPlaying(true);
      });
    }
  }, []);

  const handleCloseLetter = useCallback(() => {
    setIsLetterOpen(false);
  }, []);

  const handleReplay = useCallback(() => {
    setIsLetterOpen(false);
    engineRef.current?.replay();
  }, []);

  const handleNext = useCallback(() => {
    engineRef.current?.skipToNextWish();
  }, []);

  const handleJumpFinale = useCallback(() => {
    engineRef.current?.jumpToFinale();
  }, []);

  const isInIntro =
    snapshot.phase === 'dark' ||
    snapshot.phase === 'pulse' ||
    snapshot.phase === 'burst';
  const isInFinale =
    snapshot.phase === 'finale_converge' || snapshot.phase === 'finale_hold';

  return (
    <main className="relative h-[100dvh] w-full overflow-hidden bg-[#050505] text-white select-none">
      {/* Live full-screen 3D-projected particle typography canvas */}
      <canvas
        ref={canvasRef}
        className="block h-full w-full touch-none"
        aria-label="Chuỗi lời chúc năm mới được tạo nên từ hàng nghìn hạt sáng"
      />

      {/* Screen-reader live caption for accessibility */}
      <div className="sr-only" aria-live="polite">
        {isInFinale
          ? `${FINALE.headline.replace('\n', ' ')}. ${FINALE.subtitle}`
          : !isInIntro
          ? WISHES[snapshot.wishIndex]?.text.replace('\n', ' ')
          : 'A New Year, A New Wish'}
      </div>

      {/* Minimalist floating sound control (no navigation bar) */}
      <button
        type="button"
        data-audio-toggle="true"
        onClick={() => void handleToggleMusic()}
        aria-label={isMusicPlaying ? 'Tắt nhạc piano' : 'Bật nhạc piano'}
        aria-pressed={isMusicPlaying}
        className="fixed top-5 right-5 sm:top-7 sm:right-8 z-30 flex h-11 items-center gap-2.5 px-3 text-white/75 hover:text-white transition-colors duration-300 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/70 cursor-pointer"
      >
        <span className="hidden sm:inline text-[12px] font-normal tracking-[0.16em] whitespace-nowrap shrink-0">
          {isMusicPlaying ? 'Âm thanh: Bật' : 'Âm thanh: Tắt'}
        </span>
        {isMusicPlaying ? (
          <Volume2 className="h-4 w-4 stroke-[1.4]" />
        ) : (
          <VolumeX className="h-4 w-4 stroke-[1.4]" />
        )}
      </button>

      {/* Finale subtitle + action button positioned cleanly below the particle headline */}
      {snapshot.showFinaleUI && (
        <section
          className={`fixed inset-x-0 bottom-[13dvh] sm:bottom-[15dvh] z-20 flex flex-col items-center px-6 text-center transition-opacity duration-700 ${
            isLetterOpen ? 'opacity-0 pointer-events-none' : 'opacity-100'
          }`}
          aria-label="Lời kết năm mới"
        >
          <p className="animate-gentle-fade-up font-refined text-[16px] sm:text-[19px] font-normal tracking-[0.02em] text-white/88 max-w-[480px] leading-relaxed">
            {FINALE.subtitle}
          </p>

          <button
            type="button"
            onClick={handleOpenLetter}
            style={{ animationDelay: '280ms', opacity: 0 }}
            className="animate-gentle-fade-up mt-8 sm:mt-9 min-h-[46px] px-8 py-3 border border-white/45 bg-white/[0.06] hover:bg-white/[0.14] hover:border-white/80 hover:shadow-[0_0_28px_rgba(255,255,255,0.16)] text-[12px] sm:text-[12.5px] font-medium tracking-[0.22em] text-white transition-all duration-300 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/80"
          >
            {FINALE.buttonLabel}
          </button>

          <button
            type="button"
            onClick={handleReplay}
            style={{ animationDelay: '520ms', opacity: 0 }}
            className="animate-gentle-fade-up mt-5 min-h-[38px] px-3 text-[12px] font-normal tracking-[0.16em] text-white/62 hover:text-white transition-colors duration-300 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/60"
          >
            {FINALE.replayLabel}
          </button>
        </section>
      )}

      {/* Subtle hairline progress rail & whisper controls during wishes */}
      {!isInFinale && (
        <div className="fixed inset-x-0 bottom-5 sm:bottom-7 z-20 flex flex-col items-center gap-3 px-6 pointer-events-none">
          {/* Ultra-quiet first-touch audio whisper before first interaction */}
          {!hasInteracted && snapshot.phase === 'pulse' && (
            <p className="animate-gentle-fade-up text-[12px] font-normal tracking-[0.16em] text-white/60 text-center">
              Chạm vào màn hình để bật nhạc piano
            </p>
          )}

          {!isInIntro && (
            <div className="flex items-center gap-5 pointer-events-auto">
              <button
                type="button"
                onClick={handleNext}
                className="min-h-[36px] px-2 text-[12px] font-normal tracking-[0.14em] text-white/58 hover:text-white transition-colors duration-300 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/60"
              >
                Tiếp
              </button>

              <div
                className="relative h-px w-28 sm:w-44 bg-white/20 overflow-hidden"
                aria-hidden="true"
              >
                <div
                  className="absolute inset-y-0 left-0 bg-white/80 transition-transform duration-500 ease-out origin-left"
                  style={{ transform: `scaleX(${snapshot.progress})` }}
                />
              </div>

              <button
                type="button"
                onClick={handleJumpFinale}
                className="min-h-[36px] px-2 text-[12px] font-normal tracking-[0.14em] text-white/58 hover:text-white transition-colors duration-300 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/60"
              >
                Bỏ qua
              </button>
            </div>
          )}
        </div>
      )}

      {/* Personal letter overlay */}
      <LetterModal
        isOpen={isLetterOpen}
        onClose={handleCloseLetter}
        content={PERSONAL_LETTER}
      />
    </main>
  );
}
