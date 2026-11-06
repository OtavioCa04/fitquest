import { useEffect, useRef } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Crown, Trophy, Zap } from "lucide-react";
import type { Celebration } from "../celebrations";

const CONFETTI_COLORS = ["#00e676", "#75ff9e", "#ffdb3c", "#7fd8ff", "#ffffff", "#ff6b9a"];

function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

// Confete simples em canvas: ~160 papeis caindo por uns 3,5 segundos.
function Confetti({ burstKey }: { burstKey: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || prefersReducedMotion()) return;

    const ratio = window.devicePixelRatio || 1;
    const width = window.innerWidth;
    const height = window.innerHeight;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    ctx.scale(ratio, ratio);

    const pieces = Array.from({ length: 160 }, () => ({
      x: width / 2 + (Math.random() - 0.5) * 80,
      y: height * 0.35,
      vx: (Math.random() - 0.5) * 16,
      vy: -Math.random() * 16 - 6,
      size: Math.random() * 8 + 5,
      rotation: Math.random() * Math.PI,
      spin: (Math.random() - 0.5) * 0.4,
      color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
    }));

    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const elapsed = now - start;
      ctx.clearRect(0, 0, width, height);
      ctx.globalAlpha = Math.max(0, 1 - Math.max(0, elapsed - 2500) / 1000);
      for (const piece of pieces) {
        piece.vy += 0.45;
        piece.vx *= 0.99;
        piece.x += piece.vx;
        piece.y += piece.vy;
        piece.rotation += piece.spin;
        ctx.save();
        ctx.translate(piece.x, piece.y);
        ctx.rotate(piece.rotation);
        ctx.fillStyle = piece.color;
        ctx.fillRect(-piece.size / 2, -piece.size / 4, piece.size, piece.size / 2);
        ctx.restore();
      }
      if (elapsed < 3500) frame = requestAnimationFrame(tick);
      else ctx.clearRect(0, 0, width, height);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [burstKey]);

  return <canvas ref={canvasRef} className="pointer-events-none fixed inset-0 z-[61] h-full w-full" />;
}

export function celebrationKey(celebration: Celebration) {
  return celebration.kind === "level" ? `level-${celebration.level}` : `ach-${celebration.achievement.id}`;
}

export function CelebrationOverlay({
  celebrations,
  onNext,
}: {
  celebrations: Celebration[];
  onNext: (key: string) => void;
}) {
  const current = celebrations[0];

  return (
    <AnimatePresence>
      {current && (
        <motion.div
          key="overlay"
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/85 p-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => onNext(celebrationKey(current))}
          role="dialog"
          aria-live="polite"
        >
          <Confetti burstKey={celebrationKey(current)} />
          <AnimatePresence mode="wait">
            <motion.div
              key={celebrationKey(current)}
              className="relative z-[62] w-full max-w-sm rounded-[2rem] border border-[#00e676]/40 bg-[#161618] p-8 text-center shadow-[0_0_60px_rgba(0,230,118,0.25)]"
              initial={{ scale: 0.4, opacity: 0, rotate: -6 }}
              animate={{ scale: 1, opacity: 1, rotate: 0 }}
              exit={{ scale: 0.8, opacity: 0, transition: { duration: 0.15 } }}
              transition={{ type: "spring", stiffness: 260, damping: 16 }}
              onClick={(event) => event.stopPropagation()}
            >
              {current.kind === "level" ? (
                <>
                  <motion.div
                    className="mx-auto mb-4 flex h-24 w-24 items-center justify-center rounded-full bg-[#00e676] text-[#003318]"
                    animate={{ scale: [1, 1.12, 1] }}
                    transition={{ repeat: Infinity, duration: 1.4 }}
                  >
                    <Zap size={52} fill="currentColor" />
                  </motion.div>
                  <p className="text-sm font-black uppercase tracking-[0.3em] text-[#bacbb9]">Subiu de level!</p>
                  <p className="mt-2 text-6xl font-black text-[#00e676]">LEVEL {current.level}</p>
                  {current.newTitle ? (
                    <div className="mt-5">
                      <p className="text-xs font-black uppercase tracking-widest text-[#bacbb9]">Novo titulo</p>
                      <p className="mt-1 flex items-center justify-center gap-2 text-2xl font-black text-[#ffdb3c]">
                        <Crown size={24} fill="currentColor" /> {current.title}
                      </p>
                    </div>
                  ) : (
                    <p className="mt-4 text-lg font-bold text-[#d7ded2]">{current.title}</p>
                  )}
                </>
              ) : (
                <>
                  <motion.div
                    className="mx-auto mb-4 flex h-24 w-24 items-center justify-center rounded-full bg-[#ffdb3c] text-[#3a2f00]"
                    initial={{ rotate: -20 }}
                    animate={{ rotate: [-20, 15, -10, 5, 0] }}
                    transition={{ duration: 0.9 }}
                  >
                    <Trophy size={50} fill="currentColor" />
                  </motion.div>
                  <p className="text-sm font-black uppercase tracking-[0.3em] text-[#bacbb9]">Conquista desbloqueada</p>
                  <p className="mt-2 text-3xl font-black uppercase text-[#ffdb3c]">{current.achievement.title}</p>
                  <p className="mt-3 text-base text-[#d7ded2]">{current.achievement.description}</p>
                </>
              )}
              <button
                onClick={() => onNext(celebrationKey(current))}
                className="mt-8 h-14 w-full rounded-2xl bg-[#00e676] text-lg font-black uppercase tracking-widest text-[#003318]"
              >
                {celebrations.length > 1 ? "Proximo" : "Continuar"}
              </button>
            </motion.div>
          </AnimatePresence>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
