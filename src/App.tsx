import { useEffect, useRef, useState } from 'react';
import { FINALE, WISHES } from './data/wishes';
import { RomanticPianoEngine } from './audio/pianoEngine';
import {
  ParticleTypographyEngine,
  type EngineSnapshot,
} from './engine/particleEngine';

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
  const audioUnlockedRef = useRef(false);

  const [snapshot, setSnapshot] = useState<EngineSnapshot>(INITIAL_SNAPSHOT);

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
      onRipple: (xNorm) => {
        if (!audioUnlockedRef.current) {
          audioUnlockedRef.current = true;
          void audio.start().then((started) => {
            if (started) audio.playRippleDrop(xNorm);
          });
        } else {
          audio.playRippleDrop(xNorm);
        }
      },
    });
    engineRef.current = engine;
    void engine.start();

    // Ensure mobile audio also unlocks on any first pointer/key interaction
    const unlockAudio = () => {
      if (audioUnlockedRef.current) return;
      audioUnlockedRef.current = true;
      void audio.start();
    };
    window.addEventListener('pointerdown', unlockAudio, { passive: true, once: true });
    window.addEventListener('keydown', unlockAudio, { passive: true, once: true });

    return () => {
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
      engine.dispose();
      engineRef.current = null;
      audio.dispose();
      audioRef.current = null;
    };
  }, []);

  const isInIntro =
    snapshot.phase === 'dark' ||
    snapshot.phase === 'pulse' ||
    snapshot.phase === 'burst';
  const isInFinale =
    snapshot.phase === 'finale_converge' || snapshot.phase === 'finale_hold';

  return (
    <main className="relative h-[100dvh] w-full overflow-hidden bg-[#050505] text-white select-none touch-none">
      {/* Pure full-screen interactive lake-ripple particle typography canvas — zero buttons */}
      <canvas
        ref={canvasRef}
        className="block h-full w-full touch-none cursor-pointer"
        aria-label="Chuỗi lời chúc năm mới được tạo nên từ hàng nghìn hạt sáng — chạm để tạo gợn sóng"
      />

      {/* Screen-reader live caption */}
      <div className="sr-only" aria-live="polite">
        {isInFinale
          ? `${FINALE.headline.replace('\n', ' ')}. ${FINALE.subtitle}`
          : !isInIntro
          ? WISHES[snapshot.wishIndex]?.text.replace('\n', ' ')
          : 'A New Year, A New Wish'}
      </div>

      {/* Quiet poetic subtitle beneath the finale particle headline (no buttons) */}
      {snapshot.showFinaleUI && (
        <p
          className="animate-gentle-fade-up pointer-events-none fixed inset-x-0 bottom-[18dvh] sm:bottom-[20dvh] z-10 px-6 text-center font-refined text-[16px] sm:text-[19px] font-normal tracking-[0.02em] text-white/85 leading-relaxed"
        >
          {FINALE.subtitle}
        </p>
      )}
    </main>
  );
}
