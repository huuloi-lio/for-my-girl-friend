import type { WishItem } from '../data/wishes';

export type ExperiencePhase =
  | 'dark'
  | 'pulse'
  | 'burst'
  | 'converge'
  | 'hold'
  | 'dissolve'
  | 'drift'
  | 'finale_converge'
  | 'finale_hold';

export interface EngineSnapshot {
  phase: ExperiencePhase;
  wishIndex: number;
  totalWishes: number;
  /** 0..1 progress across the full sequence */
  progress: number;
  /** True once the finale title is legible and subtitle/button should appear */
  showFinaleUI: boolean;
}

export interface ParticleEngineOptions {
  canvas: HTMLCanvasElement;
  wishes: WishItem[];
  finaleHeadline: string;
  onSnapshot?: (snapshot: EngineSnapshot) => void;
  onChime?: (variant: 'burst' | 'settle' | 'finale') => void;
  onRipple?: (xNorm: number) => void;
}

interface Vec2 {
  x: number;
  y: number;
  isEdge: boolean;
}

interface TextSampleResult {
  points: Vec2[];
  boundsHeight: number;
  boundsWidth: number;
  fontSize: number;
}

interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  tx: number;
  ty: number;
  tz: number;
  /** Used when particle is an unbound drifting star around the text */
  isFree: boolean;
  /** Base optical size in CSS px */
  size: number;
  /** Base luminance (0..1) */
  alpha: number;
  /** Current rendered luminance (0..1) */
  curAlpha: number;
  /** Current spring delay (0..0.85s) so particles arrive organically */
  delay: number;
  /** Twinkle frequency and phase */
  twinkleSpeed: number;
  twinklePhase: number;
  /** Subtle silver-to-white tint index */
  tint: number;
  /** Gentle drift target angle for free-floating stars */
  orbitAngle: number;
  orbitRadius: number;
  orbitSpeed: number;
  /** Per-particle spring tuning for organic arrival */
  spring: number;
  damping: number;
  /** Extra curl direction */
  curlSign: number;
  /** Burst impulse randomness */
  burstScale: number;
}

interface AmbientStar {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  twinkleSpeed: number;
  twinklePhase: number;
}

interface ShockRing {
  radius: number;
  maxRadius: number;
  alpha: number;
  lineWidth: number;
}

interface LakeRipple {
  /** World-space origin (centered at 0,0) for particle wave displacement */
  wx: number;
  wy: number;
  /** Screen-space origin for crisp concentric water rings */
  sx: number;
  sy: number;
  /** Age in seconds */
  age: number;
  /** Total lifespan in seconds */
  duration: number;
  /** Maximum expansion radius in px */
  maxRadius: number;
  /** 1 = full tap ripple, ~0.55 = soft finger-drag wake ripple */
  strength: number;
  /** Number of concentric wave crests */
  waves: number;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function shuffleInPlace<T>(arr: T[]): void {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
}

/**
 * Pseudo-3D smooth trigonometric turbulence field (zero dependency, ultra fast)
 */
function curlNoise(x: number, y: number, t: number): { x: number; y: number } {
  const s = 0.0042;
  const nx = Math.sin(y * s + t * 0.72) + Math.cos(x * s * 1.3 - t * 0.48) * 0.5;
  const ny = Math.cos(x * s - t * 0.64) + Math.sin(y * s * 1.2 + t * 0.53) * 0.5;
  return { x: nx, y: ny };
}

function createRadialSprite(
  size: number,
  stops: Array<[number, string]>
): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  if (g) {
    const r = size / 2;
    const grad = g.createRadialGradient(r, r, 0, r, r, r);
    for (const [offset, color] of stops) {
      grad.addColorStop(offset, color);
    }
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
  }
  return c;
}

function computeParticleBudget(width: number, height: number): {
  glyphBudget: number;
  ambientCount: number;
} {
  const cores =
    typeof navigator !== 'undefined' && navigator.hardwareConcurrency
      ? navigator.hardwareConcurrency
      : 4;
  const isNarrow = width < 640;
  const isTablet = width >= 640 && width < 1024;
  const area = width * height;

  if (isNarrow) {
    const budget = cores <= 4 ? 2600 : 3200;
    return {
      glyphBudget: budget,
      ambientCount: cores <= 4 ? 85 : 110,
    };
  }
  if (isTablet) {
    return {
      glyphBudget: cores <= 4 ? 3800 : 4600,
      ambientCount: 135,
    };
  }
  // Desktop
  const areaFactor = clamp(area / (1440 * 900), 0.85, 1.2);
  const base = cores <= 4 ? 4600 : cores >= 8 ? 6800 : 5600;
  return {
    glyphBudget: Math.round(clamp(base * areaFactor, 4400, 7200)),
    ambientCount: cores <= 4 ? 140 : 185,
  };
}

export class ParticleTypographyEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private offscreen: HTMLCanvasElement;
  private offCtx: CanvasRenderingContext2D;
  private wishes: WishItem[];
  private finaleHeadline: string;
  private onSnapshot?: (snapshot: EngineSnapshot) => void;
  private onChime?: (variant: 'burst' | 'settle' | 'finale') => void;

  private width = 1280;
  private height = 720;
  private dpr = 1;
  private readonly focalLength = 680;
  private reducedMotion = false;

  // Pre-rendered monochrome luminous sprites
  private sharpWhiteSprite: HTMLCanvasElement;
  private sharpSilverSprite: HTMLCanvasElement;
  private glowSprite: HTMLCanvasElement;
  private bokehSprite: HTMLCanvasElement;

  private particles: Particle[] = [];
  private ambientStars: AmbientStar[] = [];
  private rings: ShockRing[] = [];
  private lakeRipples: LakeRipple[] = [];
  private glyphBudget = 3800;
  private ambientCount = 240;
  private onRipple?: (xNorm: number) => void;
  private lastDragRippleTime = 0;
  private lastDragRippleX = -9999;
  private lastDragRippleY = -9999;
  private isDragging = false;

  // Pointer interaction (mouse + touch)
  private pointerX = 0;
  private pointerY = 0;
  private pointerActive = false;
  private pointerStrength = 0;
  private camX = 0;
  private camY = 0;
  private targetCamX = 0;
  private targetCamY = 0;

  // Timing & Director state
  private rafId: number | null = null;
  private lastTime = 0;
  private elapsed = 0;
  private phase: ExperiencePhase = 'dark';
  private phaseTime = 0;
  private wishIndex = -1;
  private showFinaleUI = false;
  private finaleUIShown = false;
  private letterOpen = false;
  private fontsReady = false;
  private started = false;
  private disposed = false;
  private resizeTimer: number | null = null;
  private lastSnapshotKey = '';
  private currentTextBoundsH = 120;

  // Phase durations (seconds)
  private readonly DARK_DUR = 1.05;
  private readonly PULSE_DUR = 2.95;
  private readonly BURST_DUR = 1.85;
  private readonly CONVERGE_DUR = 2.05;
  private readonly DISSOLVE_DUR = 1.55;
  private readonly DRIFT_DUR = 0.72;
  private readonly FINALE_CONVERGE_DUR = 2.45;

  // Bound event listeners
  private handleResizeBound: () => void;
  private handlePointerMoveBound: (e: PointerEvent) => void;
  private handlePointerDownBound: (e: PointerEvent) => void;
  private handlePointerLeaveBound: () => void;
  private handleTouchMoveBound: (e: TouchEvent) => void;
  private handleTouchEndBound: () => void;
  private handleVisibilityBound: () => void;

  constructor(options: ParticleEngineOptions) {
    this.canvas = options.canvas;
    const context = this.canvas.getContext('2d', { alpha: false });
    if (!context) {
      throw new Error('Canvas 2D context is not available.');
    }
    this.ctx = context;

    this.offscreen = document.createElement('canvas');
    const offContext = this.offscreen.getContext('2d', {
      willReadFrequently: true,
    });
    if (!offContext) {
      throw new Error('Offscreen Canvas 2D context is not available.');
    }
    this.offCtx = offContext;

    this.wishes = options.wishes;
    this.finaleHeadline = options.finaleHeadline;
    this.onSnapshot = options.onSnapshot;
    this.onChime = options.onChime;
    this.onRipple = options.onRipple;

    this.reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Pure monochrome optical sprites with crisper pinpoint cores for razor-sharp letters
    this.sharpWhiteSprite = createRadialSprite(48, [
      [0, 'rgba(255, 255, 255, 1)'],
      [0.34, 'rgba(255, 255, 255, 0.98)'],
      [0.54, 'rgba(235, 238, 246, 0.36)'],
      [0.78, 'rgba(185, 190, 204, 0.06)'],
      [1, 'rgba(185, 190, 204, 0)'],
    ]);

    this.sharpSilverSprite = createRadialSprite(48, [
      [0, 'rgba(248, 249, 252, 0.98)'],
      [0.32, 'rgba(225, 228, 236, 0.82)'],
      [0.58, 'rgba(170, 175, 190, 0.22)'],
      [1, 'rgba(145, 150, 165, 0)'],
    ]);

    this.glowSprite = createRadialSprite(128, [
      [0, 'rgba(255, 255, 255, 1)'],
      [0.14, 'rgba(245, 247, 252, 0.78)'],
      [0.34, 'rgba(210, 214, 226, 0.24)'],
      [0.64, 'rgba(170, 175, 190, 0.06)'],
      [1, 'rgba(160, 165, 180, 0)'],
    ]);

    this.bokehSprite = createRadialSprite(64, [
      [0, 'rgba(225, 228, 238, 0.55)'],
      [0.38, 'rgba(195, 200, 214, 0.34)'],
      [0.72, 'rgba(160, 166, 180, 0.10)'],
      [1, 'rgba(150, 155, 170, 0)'],
    ]);

    this.handleResizeBound = this.onWindowResize.bind(this);
    this.handlePointerMoveBound = this.onPointerMove.bind(this);
    this.handlePointerDownBound = this.onPointerDown.bind(this);
    this.handlePointerLeaveBound = this.onPointerLeave.bind(this);
    this.handleTouchMoveBound = this.onTouchMove.bind(this);
    this.handleTouchEndBound = this.onPointerLeave.bind(this);
    this.handleVisibilityBound = this.onVisibilityChange.bind(this);

    this.updateCanvasSize();
    this.initAmbientStars();
    this.initParticles();
    this.attachEvents();
  }

  private attachEvents(): void {
    window.addEventListener('resize', this.handleResizeBound, { passive: true });
    window.addEventListener('pointermove', this.handlePointerMoveBound, {
      passive: true,
    });
    window.addEventListener('pointerdown', this.handlePointerDownBound, {
      passive: true,
    });
    window.addEventListener('pointerup', this.handlePointerLeaveBound);
    window.addEventListener('pointercancel', this.handlePointerLeaveBound);
    window.addEventListener('pointerleave', this.handlePointerLeaveBound);
    window.addEventListener('touchmove', this.handleTouchMoveBound, {
      passive: true,
    });
    window.addEventListener('touchend', this.handleTouchEndBound, {
      passive: true,
    });
    document.addEventListener('visibilitychange', this.handleVisibilityBound);
  }

  private onWindowResize(): void {
    if (this.resizeTimer !== null) {
      window.clearTimeout(this.resizeTimer);
    }
    this.resizeTimer = window.setTimeout(() => {
      if (this.disposed) return;
      this.updateCanvasSize();
      this.initAmbientStars();
      // Re-sample current text cleanly on resize so letters never clip
      if (this.phase === 'converge' || this.phase === 'hold') {
        const wish = this.wishes[this.wishIndex];
        if (wish) this.assignWishTargets(wish, false);
      } else if (this.phase === 'finale_converge' || this.phase === 'finale_hold') {
        this.assignFinaleTargets(false);
      }
    }, 160);
  }

  private spawnLakeRipple(clientX: number, clientY: number, isDrag = false): void {
    // Keep max active ripples capped for silky 60fps on mobile devices
    if (this.lakeRipples.length >= 14) {
      this.lakeRipples.shift();
    }
    const baseMax = Math.min(Math.max(this.width, this.height) * 0.42, 340);
    const ripple: LakeRipple = {
      sx: clientX,
      sy: clientY,
      wx: clientX - this.width / 2,
      wy: clientY - this.height / 2,
      age: 0,
      duration: isDrag ? 1.85 : 2.9,
      maxRadius: isDrag ? baseMax * 0.56 : baseMax * (0.9 + Math.random() * 0.16),
      strength: isDrag ? 0.52 : 1.0,
      waves: isDrag ? 2 : 3,
    };
    this.lakeRipples.push(ripple);
    this.lastDragRippleTime = performance.now();
    this.lastDragRippleX = clientX;
    this.lastDragRippleY = clientY;

    if (!isDrag) {
      this.onRipple?.(clamp(clientX / Math.max(1, this.width), 0, 1));
    }
  }

  private onPointerMove(e: PointerEvent): void {
    this.pointerX = e.clientX - this.width / 2;
    this.pointerY = e.clientY - this.height / 2;
    this.pointerActive = true;
    this.targetCamX = (e.clientX / Math.max(1, this.width) - 0.5) * 42;
    this.targetCamY = (e.clientY / Math.max(1, this.height) - 0.5) * 28;

    // Leave gentle trailing wake ripples when dragging (mouse or touch pen)
    if (this.isDragging || e.buttons === 1) {
      const now = performance.now();
      const dist = Math.hypot(e.clientX - this.lastDragRippleX, e.clientY - this.lastDragRippleY);
      if (now - this.lastDragRippleTime > 82 && dist > 26) {
        this.spawnLakeRipple(e.clientX, e.clientY, true);
      }
    }
  }

  private onPointerDown(e: PointerEvent): void {
    this.isDragging = true;
    this.pointerX = e.clientX - this.width / 2;
    this.pointerY = e.clientY - this.height / 2;
    this.pointerActive = true;
    this.pointerStrength = 1.15;
    this.spawnLakeRipple(e.clientX, e.clientY, false);
  }

  private onTouchMove(e: TouchEvent): void {
    if (e.touches.length === 0) return;
    const t = e.touches[0];
    this.pointerX = t.clientX - this.width / 2;
    this.pointerY = t.clientY - this.height / 2;
    this.pointerActive = true;
    this.targetCamX = (t.clientX / Math.max(1, this.width) - 0.5) * 32;
    this.targetCamY = (t.clientY / Math.max(1, this.height) - 0.5) * 22;

    const now = performance.now();
    const dist = Math.hypot(t.clientX - this.lastDragRippleX, t.clientY - this.lastDragRippleY);
    if (now - this.lastDragRippleTime > 76 && dist > 24) {
      this.spawnLakeRipple(t.clientX, t.clientY, true);
    }
  }

  private onPointerLeave(): void {
    this.isDragging = false;
    this.pointerActive = false;
    this.targetCamX = 0;
    this.targetCamY = 0;
  }

  private onVisibilityChange(): void {
    if (!document.hidden) {
      this.lastTime = performance.now();
    }
  }

  private updateCanvasSize(): void {
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // Fill crisp dark canvas background immediately
    this.ctx.fillStyle = '#050505';
    this.ctx.fillRect(0, 0, this.width, this.height);

    const budget = computeParticleBudget(this.width, this.height);
    this.glyphBudget = budget.glyphBudget;
    this.ambientCount = budget.ambientCount;

    if (this.particles.length > 0 && this.particles.length !== this.glyphBudget) {
      this.initParticles();
    }
  }

  private initAmbientStars(): void {
    this.ambientStars = [];
    const spreadX = Math.max(1400, this.width * 1.45);
    const spreadY = Math.max(900, this.height * 1.45);
    for (let i = 0; i < this.ambientCount; i++) {
      const z = Math.random() * 900 - 240;
      this.ambientStars.push({
        x: (Math.random() - 0.5) * spreadX,
        y: (Math.random() - 0.5) * spreadY,
        z,
        vx: (Math.random() - 0.5) * 6,
        vy: -2 - Math.random() * 7,
        size: 0.9 + Math.random() * 2.2,
        alpha: 0.07 + Math.random() * 0.2,
        twinkleSpeed: 0.6 + Math.random() * 1.9,
        twinklePhase: Math.random() * Math.PI * 2,
      });
    }
  }

  private initParticles(): void {
    this.particles = [];
    for (let i = 0; i < this.glyphBudget; i++) {
      this.particles.push({
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        tx: 0,
        ty: 0,
        tz: 0,
        isFree: true,
        size: 1.8 + Math.random() * 2.4,
        alpha: 0.55 + Math.random() * 0.45,
        curAlpha: 0,
        delay: 0,
        twinkleSpeed: 1.2 + Math.random() * 2.8,
        twinklePhase: Math.random() * Math.PI * 2,
        tint: Math.random(),
        orbitAngle: Math.random() * Math.PI * 2,
        orbitRadius: 160 + Math.random() * Math.min(this.width, this.height) * 0.52,
        orbitSpeed: (0.08 + Math.random() * 0.16) * (Math.random() > 0.5 ? 1 : -1),
        spring: 3.1 + Math.random() * 1.9,
        damping: 0.8 + Math.random() * 0.08,
        curlSign: Math.random() > 0.5 ? 1 : -1,
        burstScale: 0.35 + Math.pow(Math.random(), 0.72) * 1.45,
      });
    }
  }

  public async start(): Promise<void> {
    if (this.started || this.disposed) return;
    this.started = true;

    // Wait briefly for Google Fonts so Vietnamese diacritics sample with the exact luxury font
    if (typeof document !== 'undefined' && document.fonts) {
      try {
        await Promise.race([
          document.fonts.ready,
          new Promise((resolve) => window.setTimeout(resolve, 1800)),
        ]);
      } catch {
        // Ignore font promise rejection
      }
    }
    if (this.disposed) return;
    this.fontsReady = true;

    this.setPhase('dark');
    this.lastTime = performance.now();
    this.loop(this.lastTime);
  }

  public replay(): void {
    if (this.disposed) return;
    this.rings = [];
    this.wishIndex = -1;
    this.showFinaleUI = false;
    this.finaleUIShown = false;
    this.letterOpen = false;
    for (const p of this.particles) {
      p.x = (Math.random() - 0.5) * 8;
      p.y = (Math.random() - 0.5) * 8;
      p.z = (Math.random() - 0.5) * 8;
      p.vx = 0;
      p.vy = 0;
      p.vz = 0;
      p.curAlpha = 0;
      p.isFree = true;
    }
    this.ctx.fillStyle = '#050505';
    this.ctx.fillRect(0, 0, this.width, this.height);
    this.setPhase('dark');
  }

  public skipToNextWish(): void {
    if (this.disposed) return;
    if (this.phase === 'dark' || this.phase === 'pulse' || this.phase === 'burst') {
      this.triggerWish(0);
      return;
    }
    if (this.phase === 'finale_converge' || this.phase === 'finale_hold') {
      return;
    }
    const next = this.wishIndex + 1;
    if (next < this.wishes.length) {
      this.triggerWish(next);
    } else {
      this.triggerFinale();
    }
  }

  public jumpToFinale(): void {
    if (this.disposed) return;
    this.triggerFinale();
  }

  public setLetterOpen(open: boolean): void {
    this.letterOpen = open;
  }

  private setPhase(phase: ExperiencePhase): void {
    this.phase = phase;
    this.phaseTime = 0;
    this.emitSnapshot();
  }

  private computeProgress(): number {
    const total = this.wishes.length + 1; // wishes + finale
    if (this.phase === 'dark' || this.phase === 'pulse' || this.phase === 'burst') {
      return 0;
    }
    if (this.phase === 'finale_converge' || this.phase === 'finale_hold') {
      return 1;
    }
    const idx = Math.max(0, this.wishIndex);
    let sub = 0;
    if (this.phase === 'converge') sub = clamp(this.phaseTime / this.CONVERGE_DUR, 0, 1) * 0.25;
    else if (this.phase === 'hold') sub = 0.25 + 0.5;
    else if (this.phase === 'dissolve') sub = 0.75 + 0.15;
    else if (this.phase === 'drift') sub = 0.95;
    return clamp((idx + sub) / total, 0, 1);
  }

  private emitSnapshot(): void {
    if (!this.onSnapshot) return;
    const progress = this.computeProgress();
    const key = `${this.phase}|${this.wishIndex}|${this.showFinaleUI}|${Math.round(progress * 100)}`;
    if (key === this.lastSnapshotKey) return;
    this.lastSnapshotKey = key;

    this.onSnapshot({
      phase: this.phase,
      wishIndex: Math.max(0, this.wishIndex),
      totalWishes: this.wishes.length,
      progress,
      showFinaleUI: this.showFinaleUI,
    });
  }

  private triggerFirstBurst(): void {
    this.setPhase('burst');
    this.onChime?.('burst');

    this.rings.push(
      {
        radius: 4,
        maxRadius: Math.max(this.width, this.height) * 0.68,
        alpha: 0.48,
        lineWidth: 1.4,
      },
      {
        radius: 2,
        maxRadius: Math.max(this.width, this.height) * 0.42,
        alpha: 0.26,
        lineWidth: 0.9,
      }
    );

    const maxVel = Math.min(this.width, this.height) * (this.reducedMotion ? 0.35 : 0.78);
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const speed = maxVel * (0.14 + Math.pow(Math.random(), 0.78) * 1.15);

      p.x = (Math.random() - 0.5) * 4;
      p.y = (Math.random() - 0.5) * 4;
      p.z = (Math.random() - 0.5) * 4;
      p.vx = Math.sin(phi) * Math.cos(theta) * speed;
      p.vy = Math.sin(phi) * Math.sin(theta) * speed * 0.72;
      p.vz = Math.cos(phi) * speed * 0.9;
      p.curAlpha = 0.8 + Math.random() * 0.2;
      p.isFree = true;
    }
  }

  private wrapLines(
    ctx: CanvasRenderingContext2D,
    rawText: string,
    maxWidth: number
  ): string[] {
    const paragraphs = rawText.split('\n');
    const out: string[] = [];

    for (const para of paragraphs) {
      const trimmed = para.trim();
      if (!trimmed) continue;
      if (ctx.measureText(trimmed).width <= maxWidth) {
        out.push(trimmed);
        continue;
      }
      const words = trimmed.split(/\s+/);
      let current = '';
      for (const word of words) {
        const candidate = current ? `${current} ${word}` : word;
        if (ctx.measureText(candidate).width <= maxWidth || !current) {
          current = candidate;
        } else {
          out.push(current);
          current = word;
        }
      }
      if (current) out.push(current);
    }
    return out;
  }

  /**
   * Renders typography on an offscreen canvas and extracts luminous coordinates
   * with edge emphasis so Vietnamese diacritics and delicate serif strokes stay sharp.
   */
  private sampleText(
    text: string,
    options: {
      fontStyle: 'serif' | 'sans';
      italic?: boolean;
      scale?: number;
      yOffset?: number;
      isFinale?: boolean;
      targetCount: number;
    }
  ): TextSampleResult {
    const isMobile = this.width < 640;
    const isTablet = this.width >= 640 && this.width < 1024;
    const maxW = this.width * (isMobile ? 0.86 : isTablet ? 0.82 : 0.76);
    const maxH = this.height * (options.isFinale ? 0.44 : 0.56);

    const offW = Math.max(320, Math.floor(this.width));
    const offH = Math.max(240, Math.floor(this.height));
    this.offscreen.width = offW;
    this.offscreen.height = offH;
    const octx = this.offCtx;

    const scale = options.scale ?? 1;
    let fontSize: number;
    if (options.isFinale) {
      fontSize = isMobile
        ? clamp(this.width * 0.155, 52, 76)
        : isTablet
        ? clamp(this.width * 0.115, 72, 104)
        : clamp(this.width * 0.098, 92, 140);
    } else {
      fontSize = isMobile
        ? clamp(this.width * 0.102 * scale, 32, 58)
        : isTablet
        ? clamp(this.width * 0.076 * scale, 46, 78)
        : clamp(this.width * 0.058 * scale, 52, 92);
    }

    const fontFamily =
      options.fontStyle === 'serif'
        ? '"Cormorant Garamond", Georgia, serif'
        : '"Manrope", -apple-system, sans-serif';
    const fontWeight = options.isFinale
      ? '500'
      : options.fontStyle === 'serif'
      ? '600'
      : '500';
    const fontStyleStr =
      options.italic && options.fontStyle === 'serif' ? 'italic' : 'normal';

    const buildFont = (sz: number) =>
      `${fontStyleStr} ${fontWeight} ${Math.round(sz)}px ${fontFamily}`;

    let lines: string[] = [];
    let lineHeight = fontSize * (options.isFinale ? 1.18 : 1.48);

    // Iteratively fit text cleanly inside safe viewport margins
    for (let attempt = 0; attempt < 8; attempt++) {
      octx.font = buildFont(fontSize);
      lines = this.wrapLines(octx, text, maxW);
      lineHeight = fontSize * (options.isFinale ? 1.18 : 1.48);
      const totalH = lines.length * lineHeight;
      let widest = 0;
      for (const line of lines) {
        widest = Math.max(widest, octx.measureText(line).width);
      }
      if (widest <= maxW && totalH <= maxH) {
        break;
      }
      const wRatio = widest > 0 ? maxW / widest : 1;
      const hRatio = totalH > 0 ? maxH / totalH : 1;
      fontSize = Math.max(24, fontSize * Math.min(wRatio, hRatio, 0.92));
    }

    octx.clearRect(0, 0, offW, offH);
    octx.fillStyle = '#ffffff';
    octx.strokeStyle = '#ffffff';
    octx.lineJoin = 'round';
    octx.lineCap = 'round';
    octx.font = buildFont(fontSize);
    octx.textAlign = 'center';
    octx.textBaseline = 'middle';

    // Subtle letter spacing for clean separation of Vietnamese glyphs & finale monument
    if ('letterSpacing' in octx) {
      const spacing = options.isFinale
        ? Math.round(fontSize * 0.14)
        : Math.max(1, Math.round(fontSize * 0.025));
      (octx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing =
        `${spacing}px`;
    }

    const totalTextH = lines.length * lineHeight;
    const centerY = offH / 2 + (options.yOffset ?? 0);
    const startY = centerY - totalTextH / 2 + lineHeight / 2;

    // Gentle stroke reinforcement keeps thin accents & diacritics solid and readable
    octx.lineWidth = options.isFinale ? 1.4 : 1.0;

    lines.forEach((line, idx) => {
      const y = startY + idx * lineHeight;
      octx.fillText(line, offW / 2, y);
      octx.strokeText(line, offW / 2, y);
    });

    // Reset letterSpacing if supported
    if ('letterSpacing' in octx) {
      (octx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '0px';
    }

    const imgData = octx.getImageData(0, 0, offW, offH).data;

    // Choose sampling step adaptively to hit targetCount smoothly without clipping
    const edgePoints: Vec2[] = [];
    const fillPoints: Vec2[] = [];

    const padX = Math.max(0, Math.floor((offW - maxW) / 2 - 20));
    const padY = Math.max(0, Math.floor(centerY - totalTextH / 2 - fontSize * 0.65));
    const endX = Math.min(offW - 1, offW - padX);
    const endY = Math.min(offH - 1, Math.ceil(centerY + totalTextH / 2 + fontSize * 0.65));

    const step = 2;
    const threshold = 78;
    let minY = offH;
    let maxY = 0;
    let minX = offW;
    let maxX = 0;

    for (let y = padY; y < endY; y += step) {
      const rowOffset = y * offW;
      for (let x = padX; x < endX; x += step) {
        const idx = (rowOffset + x) * 4 + 3;
        const a = imgData[idx];
        if (a > threshold) {
          // Tiny sub-pixel jitter avoids mechanical grid while preserving razor-sharp letters
          const jx = (Math.random() - 0.5) * 0.45;
          const jy = (Math.random() - 0.5) * 0.45;
          const px = x - offW / 2 + jx;
          const py = y - offH / 2 + jy;

          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;

          // Edge detection prioritizes thin strokes & diacritic dots
          const left = x >= step ? imgData[(rowOffset + (x - step)) * 4 + 3] : 0;
          const right = x + step < offW ? imgData[(rowOffset + (x + step)) * 4 + 3] : 0;
          const up = y >= step ? imgData[((y - step) * offW + x) * 4 + 3] : 0;
          const down = y + step < offH ? imgData[((y + step) * offW + x) * 4 + 3] : 0;

          const isEdge =
            left <= threshold ||
            right <= threshold ||
            up <= threshold ||
            down <= threshold;

          if (isEdge) {
            edgePoints.push({ x: px, y: py, isEdge: true });
          } else {
            fillPoints.push({ x: px, y: py, isEdge: false });
          }
        }
      }
    }

    // Reserve 95% of particle budget for crisp typography, keeping 5% subtle wisps
    const glyphCap = Math.floor(options.targetCount * 0.95);
    const chosen: Vec2[] = [];

    shuffleInPlace(edgePoints);
    shuffleInPlace(fillPoints);

    // Balanced edge + interior fill so every letter reads solidly at a glance
    const edgeTake = Math.min(edgePoints.length, Math.floor(glyphCap * 0.58));
    for (let i = 0; i < edgeTake; i++) {
      chosen.push(edgePoints[i]);
    }

    const remaining = glyphCap - chosen.length;
    const fillTake = Math.min(fillPoints.length, remaining);
    for (let i = 0; i < fillTake; i++) {
      chosen.push(fillPoints[i]);
    }

    // Fill any remaining budget with extra edges
    if (chosen.length < glyphCap && edgeTake < edgePoints.length) {
      const extra = Math.min(edgePoints.length - edgeTake, glyphCap - chosen.length);
      for (let i = 0; i < extra; i++) {
        chosen.push(edgePoints[edgeTake + i]);
      }
    }

    // Fallback in rare empty font case: distribute subtly around center
    if (chosen.length === 0) {
      for (let i = 0; i < Math.min(600, options.targetCount); i++) {
        const ang = (i / 600) * Math.PI * 2;
        chosen.push({
          x: Math.cos(ang) * 90,
          y: Math.sin(ang) * 32,
          isEdge: true,
        });
      }
    }

    return {
      points: chosen,
      boundsHeight: Math.max(40, maxY - minY),
      boundsWidth: Math.max(40, maxX - minX),
      fontSize,
    };
  }

  private assignTargets(
    result: TextSampleResult,
    staggerDelay: boolean,
    isFinale = false
  ): void {
    const pts = result.points;
    this.currentTextBoundsH = result.boundsHeight;

    // Shuffle particles so morphing between sentences flows seamlessly from everywhere
    const indices = Array.from({ length: this.particles.length }, (_, i) => i);
    shuffleInPlace(indices);

    const boundCount = Math.min(pts.length, this.particles.length);

    for (let k = 0; k < this.particles.length; k++) {
      const p = this.particles[indices[k]];
      if (k < boundCount) {
        const pt = pts[k];
        p.tx = pt.x;
        p.ty = pt.y;
        // Very subtle 3D relief keeps letters razor-sharp while preserving parallax feel
        p.tz = Math.sin(pt.x * 0.008) * 6 + (Math.random() - 0.5) * 3;
        p.isFree = false;
        p.size = isFinale
          ? pt.isEdge
            ? 2.0 + Math.random() * 1.4
            : 1.85 + Math.random() * 1.35
          : pt.isEdge
          ? 1.7 + Math.random() * 1.05
          : 1.55 + Math.random() * 1.0;
        p.alpha = pt.isEdge
          ? 0.9 + Math.random() * 0.1
          : 0.78 + Math.random() * 0.22;
        p.spring = (isFinale ? 3.8 : 4.6) + Math.random() * 1.6;
        p.damping = 0.72 + Math.random() * 0.07;

        // Crisp organic wave arrival that settles briskly so full reading time stays clear
        if (staggerDelay) {
          const horiz = clamp((pt.x + result.boundsWidth / 2) / Math.max(1, result.boundsWidth), 0, 1);
          p.delay = horiz * 0.24 + Math.random() * 0.16;
        } else {
          p.delay = 0;
        }
      } else {
        // Quiet dim surrounding stardust wisps so they never compete with the text
        p.isFree = true;
        p.size = 1.2 + Math.random() * 1.8;
        p.alpha = 0.09 + Math.random() * 0.16;
        p.delay = 0;
        p.orbitRadius =
          Math.max(result.boundsWidth * 0.48, 190) +
          Math.random() * Math.min(this.width, this.height) * 0.34;
      }
    }
  }

  private assignWishTargets(wish: WishItem, staggerDelay: boolean): void {
    const sample = this.sampleText(wish.text, {
      fontStyle: wish.fontStyle ?? 'serif',
      italic: wish.italic,
      scale: wish.scale ?? 1,
      yOffset: 0,
      isFinale: false,
      targetCount: this.particles.length,
    });
    this.assignTargets(sample, staggerDelay, false);
  }

  private assignFinaleTargets(staggerDelay: boolean): void {
    const isMobile = this.width < 640;
    const yOffset = isMobile ? -this.height * 0.12 : -this.height * 0.11;
    const sample = this.sampleText(this.finaleHeadline, {
      fontStyle: 'sans',
      italic: false,
      scale: 1,
      yOffset,
      isFinale: true,
      targetCount: this.particles.length,
    });
    this.assignTargets(sample, staggerDelay, true);
  }

  private triggerWish(index: number): void {
    this.wishIndex = index;
    const wish = this.wishes[index];
    if (!wish) {
      this.triggerFinale();
      return;
    }

    // Pull a fraction of free/distant particles subtly inward with swirl momentum
    this.assignWishTargets(wish, true);
    this.setPhase('converge');
    this.onChime?.('settle');
  }

  private triggerDissolve(): void {
    const wish = this.wishes[this.wishIndex];
    const force = (wish?.dissolveForce ?? 1) * (this.reducedMotion ? 0.42 : 1);
    this.setPhase('dissolve');

    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      const dist = Math.hypot(p.x, p.y) || 1;
      const nx = p.x / dist;
      const ny = p.y / dist;

      // Graceful outward bloom mixed with upward drift (like lantern ash becoming starlight)
      const angle = Math.atan2(ny, nx) + (Math.random() - 0.5) * 0.85;
      const mag = (70 + Math.random() * 210) * force * p.burstScale * 0.65;

      p.vx += Math.cos(angle) * mag;
      p.vy += Math.sin(angle) * mag - (14 + Math.random() * 38) * force;
      p.vz += (Math.random() - 0.5) * 210 * force;
      p.isFree = true;
    }
  }

  private triggerFinale(): void {
    this.wishIndex = this.wishes.length;
    this.showFinaleUI = false;
    this.finaleUIShown = false;
    this.assignFinaleTargets(true);
    this.setPhase('finale_converge');
    this.onChime?.('finale');

    this.rings.push({
      radius: 28,
      maxRadius: Math.max(this.width, this.height) * 0.58,
      alpha: 0.24,
      lineWidth: 0.9,
    });
  }

  private updateDirector(dt: number): void {
    this.phaseTime += dt;

    switch (this.phase) {
      case 'dark': {
        if (this.phaseTime >= this.DARK_DUR) {
          this.setPhase('pulse');
        }
        break;
      }
      case 'pulse': {
        if (this.phaseTime >= this.PULSE_DUR) {
          this.triggerFirstBurst();
        }
        break;
      }
      case 'burst': {
        if (this.phaseTime >= this.BURST_DUR) {
          this.triggerWish(0);
        }
        break;
      }
      case 'converge': {
        if (this.phaseTime >= this.CONVERGE_DUR) {
          this.setPhase('hold');
        }
        break;
      }
      case 'hold': {
        const holdSec = (this.wishes[this.wishIndex]?.holdMs ?? 4000) / 1000;
        if (this.phaseTime >= holdSec) {
          this.triggerDissolve();
        }
        break;
      }
      case 'dissolve': {
        if (this.phaseTime >= this.DISSOLVE_DUR) {
          this.setPhase('drift');
        }
        break;
      }
      case 'drift': {
        if (this.phaseTime >= this.DRIFT_DUR) {
          const next = this.wishIndex + 1;
          if (next < this.wishes.length) {
            this.triggerWish(next);
          } else {
            this.triggerFinale();
          }
        }
        break;
      }
      case 'finale_converge': {
        if (this.phaseTime >= this.FINALE_CONVERGE_DUR * 0.72 && !this.finaleUIShown) {
          this.finaleUIShown = true;
          this.showFinaleUI = true;
          this.emitSnapshot();
        }
        if (this.phaseTime >= this.FINALE_CONVERGE_DUR) {
          this.setPhase('finale_hold');
        }
        break;
      }
      case 'finale_hold': {
        break;
      }
    }

    // Periodically refresh progress smoothly for hairline rail
    if (this.phase === 'converge' || this.phase === 'hold' || this.phase === 'dissolve') {
      this.emitSnapshot();
    }
  }

  private renderBackgroundVeil(): void {
    const ctx = this.ctx;
    let veilAlpha = 0.34;
    if (this.phase === 'dark' || this.phase === 'pulse') {
      veilAlpha = 0.38;
    } else if (this.phase === 'burst') {
      // Silky comet streaks during the big bang
      veilAlpha = 0.17;
    } else if (this.phase === 'dissolve') {
      veilAlpha = 0.22;
    } else if (this.phase === 'drift') {
      veilAlpha = 0.24;
    } else if (this.phase === 'converge' || this.phase === 'finale_converge') {
      veilAlpha = 0.27;
    } else if (this.phase === 'hold' || this.phase === 'finale_hold') {
      // High-clarity veil so every particle-formed letter pops crisp against #050505
      veilAlpha = 0.6;
    }

    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = `rgba(5, 5, 5, ${veilAlpha})`;
    ctx.fillRect(0, 0, this.width, this.height);

    // Subtle deep-space radial luminance vignette (extremely quiet #0e0f13 core)
    if (this.phase !== 'dark') {
      const cx = this.width / 2;
      const cy = this.height / 2;
      const rad = Math.max(this.width, this.height) * 0.56;
      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
      const intensity = this.phase === 'pulse' ? 0.045 : this.phase === 'finale_hold' ? 0.055 : 0.032;
      grad.addColorStop(0, `rgba(210, 215, 228, ${intensity})`);
      grad.addColorStop(0.5, 'rgba(20, 22, 28, 0.01)');
      grad.addColorStop(1, 'rgba(5, 5, 5, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, this.width, this.height);
    }
  }

  private renderAmbientStars(dt: number, cx: number, cy: number): void {
    const ctx = this.ctx;
    // Fade ambient stardust in smoothly after the dark opening
    const globalFade =
      this.phase === 'dark'
        ? clamp(this.phaseTime / this.DARK_DUR, 0, 1) * 0.22
        : this.phase === 'pulse'
        ? 0.22 + clamp(this.phaseTime / this.PULSE_DUR, 0, 1) * 0.26
        : 1;

    ctx.globalCompositeOperation = 'lighter';

    for (let i = 0; i < this.ambientStars.length; i++) {
      const s = this.ambientStars[i];
      s.x += s.vx * dt;
      s.y += s.vy * dt;

      const wrapY = Math.max(480, this.height * 0.72);
      const wrapX = Math.max(720, this.width * 0.72);
      if (s.y < -wrapY) s.y = wrapY;
      if (s.x < -wrapX) s.x = wrapX;
      if (s.x > wrapX) s.x = -wrapX;

      const depth = this.focalLength + s.z;
      if (depth <= 40) continue;
      const scale = this.focalLength / depth;

      const sx = cx + (s.x - this.camX * 0.55) * scale;
      const sy = cy + (s.y - this.camY * 0.55) * scale;
      if (sx < -20 || sx > this.width + 20 || sy < -20 || sy > this.height + 20) {
        continue;
      }

      const twinkle = 0.65 + 0.35 * Math.sin(this.elapsed * s.twinkleSpeed + s.twinklePhase);
      const alpha = s.alpha * twinkle * globalFade * clamp(scale * 0.85, 0.25, 1.15);
      if (alpha < 0.015) continue;

      const drawSize = s.size * scale * 2.8;
      ctx.globalAlpha = clamp(alpha, 0, 0.85);
      ctx.drawImage(
        s.z > 280 ? this.bokehSprite : this.sharpSilverSprite,
        sx - drawSize / 2,
        sy - drawSize / 2,
        drawSize,
        drawSize
      );
    }
    ctx.globalAlpha = 1;
  }

  private renderFirstParticle(cx: number, cy: number): void {
    const ctx = this.ctx;
    const t = clamp(this.phaseTime / this.PULSE_DUR, 0, 1);

    // Smooth ease-in growth with escalating organic heartbeat oscillation
    const ease = t * t * (3 - 2 * t);
    const freq = 3.2 + t * t * 18;
    const osc = Math.sin(this.phaseTime * freq);
    const jitter = t > 0.6 ? Math.sin(this.phaseTime * 42) * (t - 0.6) * 5.2 : 0;

    const px = cx + Math.sin(this.phaseTime * 1.9) * (2.5 * (1 - t)) + jitter * 0.5;
    const py = cy + Math.cos(this.phaseTime * 1.5) * (3.5 * (1 - t)) + osc * (2 + 3.5 * t);

    ctx.globalCompositeOperation = 'lighter';

    // Expansive soft halo growing before explosion
    const haloRadius = (16 + ease * 155) * (0.88 + 0.16 * osc);
    ctx.globalAlpha = clamp(0.18 + ease * 0.65, 0, 0.88);
    ctx.drawImage(
      this.glowSprite,
      px - haloRadius,
      py - haloRadius,
      haloRadius * 2,
      haloRadius * 2
    );

    // Delicate breathing concentric ripple rings
    const ringCount = 2;
    for (let i = 0; i < ringCount; i++) {
      const cycle = ((this.phaseTime * 0.72 + i * 0.5) % 1);
      const r = 8 + cycle * (48 + ease * 120);
      const ra = (1 - cycle) * (0.14 + ease * 0.22);
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(240, 244, 255, ${ra.toFixed(3)})`;
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }

    // Blinding pinpoint core star
    const coreSize = 8 + ease * 34 + osc * (1.8 + 3.2 * t);
    ctx.globalAlpha = clamp(0.55 + ease * 0.45, 0, 1);
    ctx.drawImage(
      this.sharpWhiteSprite,
      px - coreSize,
      py - coreSize,
      coreSize * 2,
      coreSize * 2
    );
    ctx.globalAlpha = 1;
  }

  private renderShockRings(dt: number, cx: number, cy: number): void {
    if (this.rings.length === 0) return;
    const ctx = this.ctx;
    ctx.globalCompositeOperation = 'lighter';

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.radius += (r.maxRadius - r.radius) * clamp(dt * 2.8, 0, 1) + 42 * dt;
      r.alpha *= Math.pow(0.24, dt);

      if (r.alpha < 0.008 || r.radius >= r.maxRadius) {
        this.rings.splice(i, 1);
        continue;
      }

      ctx.beginPath();
      ctx.arc(cx - this.camX * 0.25, cy - this.camY * 0.25, r.radius, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(235, 240, 250, ${r.alpha.toFixed(3)})`;
      ctx.lineWidth = r.lineWidth;
      ctx.stroke();
    }
  }

  /**
   * Renders serene concentric moonlit water ripples triggered by touching the screen.
   * Each tap emits a soft droplet glint + decelerating concentric rings with subtle
   * specular silver sheen, mimicking fingertips brushing a calm midnight lake.
   */
  private renderLakeRipples(dt: number): void {
    if (this.lakeRipples.length === 0) return;
    const ctx = this.ctx;
    ctx.globalCompositeOperation = 'lighter';

    for (let i = this.lakeRipples.length - 1; i >= 0; i--) {
      const rp = this.lakeRipples[i];
      rp.age += dt;
      if (rp.age >= rp.duration) {
        this.lakeRipples.splice(i, 1);
        continue;
      }

      // 1. Delicate star-droplet glint at the touch center (first 0.42s)
      if (rp.age < 0.42) {
        const dropT = rp.age / 0.42;
        const dropAlpha = (1 - dropT) * (1 - dropT) * 0.52 * rp.strength;
        const dropSize = (10 + dropT * 38) * (rp.strength < 0.8 ? 0.72 : 1);
        ctx.globalAlpha = dropAlpha;
        ctx.drawImage(
          this.glowSprite,
          rp.sx - dropSize,
          rp.sy - dropSize,
          dropSize * 2,
          dropSize * 2
        );
      }

      // 2. Concentric decelerating capillary wave rings
      for (let w = 0; w < rp.waves; w++) {
        const lag = w * 0.22;
        const wAge = rp.age - lag;
        if (wAge <= 0) continue;

        const wLife = rp.duration - lag;
        const norm = clamp(wAge / Math.max(0.2, wLife), 0, 1);

        // Realistic water wave deceleration (fast initial push, slows softly as it widens)
        const radius = rp.maxRadius * (1 - Math.exp(-wAge * 1.48));
        if (radius < 2) continue;

        // Smooth fade-in from center and long silky fade-out
        const fadeIn = clamp(wAge / 0.08, 0, 1);
        const fadeOut = Math.pow(1 - norm, 1.85);
        const waveDecay = w === 0 ? 1 : w === 1 ? 0.62 : 0.36;
        const alpha = fadeIn * fadeOut * waveDecay * 0.46 * rp.strength;
        if (alpha < 0.008) continue;

        // Outer soft luminous wave sheen (water meniscus blur)
        const softWidth = (w === 0 ? 9.5 : w === 1 ? 6.5 : 4.2) * (1 - norm * 0.45);
        ctx.beginPath();
        ctx.arc(rp.sx, rp.sy, radius, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(210, 218, 232, ${(alpha * 0.28).toFixed(3)})`;
        ctx.lineWidth = softWidth;
        ctx.stroke();

        // Crisp silver-white wave crest line
        const crestWidth = (w === 0 ? 1.55 : w === 1 ? 1.1 : 0.75) * (1 - norm * 0.35);
        ctx.beginPath();
        ctx.arc(rp.sx, rp.sy, radius, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(248, 250, 255, ${alpha.toFixed(3)})`;
        ctx.lineWidth = crestWidth;
        ctx.stroke();
      }
    }

    ctx.globalAlpha = 1;
  }

  private updateAndRenderParticles(dt: number, cx: number, cy: number): void {
    const ctx = this.ctx;
    const isConverging = this.phase === 'converge' || this.phase === 'finale_converge';
    const isHolding = this.phase === 'hold' || this.phase === 'finale_hold';
    const isDissolving = this.phase === 'dissolve' || this.phase === 'drift';
    const isBurst = this.phase === 'burst';

    // Gentle decay of tap/click ripple impulse
    this.pointerStrength += ((this.pointerActive && !this.letterOpen ? 1 : 0) - this.pointerStrength) * clamp(dt * 6.5, 0, 1);

    const modalDim = this.letterOpen ? 0.38 : 1;

    ctx.globalCompositeOperation = 'lighter';

    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      let rippleGlow = 0;

      if (isBurst) {
        // Free-floating 3D stardust after the first explosion
        const curl = curlNoise(p.x, p.y, this.elapsed);
        p.vx += curl.x * 16 * dt;
        p.vy += curl.y * 14 * dt;
        p.vz += Math.sin(this.elapsed * 0.7 + i * 0.13) * 9 * dt;

        const drag = Math.pow(0.28, dt);
        p.vx *= drag;
        p.vy *= drag;
        p.vz *= drag;

        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
      } else if (isDissolving) {
        // Smooth turbulent dispersion
        const curl = curlNoise(p.x * 0.85, p.y * 0.85, this.elapsed * 1.15);
        p.vx += curl.x * 46 * dt;
        p.vy += (curl.y * 38 - 10) * dt;
        p.vz += Math.cos(this.elapsed * 0.9 + p.twinklePhase) * 28 * dt;

        const drag = Math.pow(0.45, dt);
        p.vx *= drag;
        p.vy *= drag;
        p.vz *= drag;

        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
      } else if (p.isFree) {
        // Ethereal surrounding wisps orbiting gently in 3D space around the formed words
        p.orbitAngle += p.orbitSpeed * dt;
        const targetX = Math.cos(p.orbitAngle) * p.orbitRadius;
        const targetY =
          Math.sin(p.orbitAngle * 0.92 + p.twinklePhase) * (p.orbitRadius * 0.56);
        const targetZ = Math.sin(p.orbitAngle * 0.6) * 210 + 40;

        p.vx += (targetX - p.x) * 0.75 * dt;
        p.vy += (targetY - p.y) * 0.75 * dt;
        p.vz += (targetZ - p.z) * 0.65 * dt;

        const drag = Math.pow(0.18, dt);
        p.vx *= drag;
        p.vy *= drag;
        p.vz *= drag;

        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
      } else {
        // Bound typography particle (spring-damper convergence + subtle living breath)
        const delayed = isConverging && this.phaseTime < p.delay;
        if (delayed) {
          // Drift gracefully with slight swirl before receiving the call home
          const curl = curlNoise(p.x, p.y, this.elapsed);
          p.vx += curl.x * 26 * dt;
          p.vy += curl.y * 22 * dt;
          p.vx *= Math.pow(0.32, dt);
          p.vy *= Math.pow(0.32, dt);
          p.vz *= Math.pow(0.35, dt);
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.z += p.vz * dt;
        } else {
          // Subtle living shimmer during hold — small enough to keep letters crystal clear
          const breathAmp = isHolding ? (this.phase === 'finale_hold' ? 0.38 : 0.24) : 0;
          const bx = breathAmp
            ? Math.sin(this.elapsed * 1.45 + p.twinklePhase) * breathAmp
            : 0;
          const by = breathAmp
            ? Math.cos(this.elapsed * 1.25 + p.twinklePhase * 1.3) * breathAmp
            : 0;

          const dx = p.tx + bx - p.x;
          const dy = p.ty + by - p.y;
          const dz = p.tz - p.z;

          const k = this.reducedMotion ? p.spring * 2.8 : isHolding ? p.spring * 3.1 : p.spring * 2.1;
          p.vx += dx * k * dt;
          p.vy += dy * k * dt;
          p.vz += dz * k * dt;

          // Subtle orbital swirl while far from target during convergence
          if (isConverging && !this.reducedMotion) {
            const distSq = dx * dx + dy * dy;
            if (distSq > 2600) {
              const swirl = clamp(distSq / 180000, 0, 1.05) * p.curlSign * 5.2;
              p.vx += -dy * swirl * dt * 0.16;
              p.vy += dx * swirl * dt * 0.16;
            }
          }

          // Interactive lake-wave displacement: passing circular ripples gently lift & shimmer letters
          if (this.lakeRipples.length > 0 && (isHolding || isConverging)) {
            for (let ri = 0; ri < this.lakeRipples.length; ri++) {
              const rp = this.lakeRipples[ri];
              const wLife = rp.duration;
              const norm = rp.age / wLife;
              if (norm >= 1) continue;
              const fade = (1 - norm) * (1 - norm) * rp.strength;
              const waveR = rp.maxRadius * (1 - Math.exp(-rp.age * 1.48));
              const mdx = p.x - rp.wx;
              const mdy = p.y - rp.wy;
              const mDist = Math.hypot(mdx, mdy);
              const band = 32;
              const delta = mDist - waveR;
              if (Math.abs(delta) < band && mDist > 1) {
                const crest = Math.cos((delta / band) * (Math.PI / 2));
                const push = crest * crest * 420 * fade;
                p.vx += (mdx / mDist) * push * dt;
                p.vy += (mdy / mDist) * push * dt;
                p.vz += crest * 120 * fade * dt;
                rippleGlow = Math.max(rippleGlow, crest * 0.45 * fade);
              }
            }
          }

          const frameDamp = Math.pow(p.damping * 0.14, dt);
          p.vx *= frameDamp;
          p.vy *= frameDamp;
          p.vz *= frameDamp;

          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.z += p.vz * dt;
        }
      }

      // 3D perspective projection
      const depth = this.focalLength + p.z;
      if (depth <= 60) continue;
      const scale = this.focalLength / depth;

      const camMult = p.isFree ? 0.85 : 0.45;
      const sx = cx + (p.x - this.camX * camMult) * scale;
      const sy = cy + (p.y - this.camY * camMult) * scale;

      if (sx < -30 || sx > this.width + 30 || sy < -30 || sy > this.height + 30) {
        continue;
      }

      // Compute luminance target based on phase & twinkling
      const twinkle = isHolding
        ? 0.9 + 0.1 * Math.sin(this.elapsed * p.twinkleSpeed + p.twinklePhase)
        : 0.78 + 0.22 * Math.sin(this.elapsed * p.twinkleSpeed + p.twinklePhase);
      let targetAlpha = p.alpha * twinkle;

      if (isBurst) {
        targetAlpha = clamp(0.85 - (this.phaseTime / this.BURST_DUR) * 0.28, 0.25, 0.92) * twinkle;
      } else if (isDissolving) {
        const dissolveRatio =
          this.phase === 'dissolve'
            ? clamp(this.phaseTime / this.DISSOLVE_DUR, 0, 1)
            : 1;
        targetAlpha = p.alpha * (0.68 - dissolveRatio * 0.36) * twinkle;
      } else if (p.isFree) {
        targetAlpha = p.alpha * twinkle * (this.phase === 'finale_hold' ? 0.95 : 0.75);
      }

      targetAlpha = clamp(targetAlpha + rippleGlow, 0, 1) * modalDim;
      p.curAlpha += (targetAlpha - p.curAlpha) * clamp(dt * 5.2, 0, 1);

      if (p.curAlpha < 0.02) continue;

      const isDefocused = Math.abs(p.z) > 155;
      const speed = Math.abs(p.vx) + Math.abs(p.vy);
      const sizeBoost =
        (isBurst ? 1.32 : isDefocused ? 1.55 : speed > 220 ? 1.24 : 1) +
        rippleGlow * 0.55;
      const drawSize = p.size * scale * 2.25 * sizeBoost;

      const sprite = isDefocused
        ? this.bokehSprite
        : p.tint > 0.34
        ? this.sharpWhiteSprite
        : this.sharpSilverSprite;

      ctx.globalAlpha = clamp(p.curAlpha, 0, 1);
      ctx.drawImage(sprite, sx - drawSize / 2, sy - drawSize / 2, drawSize, drawSize);
    }

    ctx.globalAlpha = 1;
  }

  private renderSubtleHaloBehindFinale(cx: number, cy: number): void {
    if (this.phase !== 'finale_converge' && this.phase !== 'finale_hold') return;
    const isMobile = this.width < 640;
    const yOffset = isMobile ? -this.height * 0.12 : -this.height * 0.11;
    const strength =
      this.phase === 'finale_hold'
        ? 0.075
        : clamp(this.phaseTime / this.FINALE_CONVERGE_DUR, 0, 1) * 0.075;

    const ctx = this.ctx;
    ctx.globalCompositeOperation = 'lighter';
    const rw = Math.min(this.width * 0.48, 520);
    const rh = Math.max(this.currentTextBoundsH * 1.4, 180);
    ctx.save();
    ctx.translate(cx - this.camX * 0.25, cy + yOffset - this.camY * 0.25);
    ctx.scale(1, rh / rw);
    ctx.globalAlpha = strength * (this.letterOpen ? 0.35 : 1);
    ctx.drawImage(this.glowSprite, -rw, -rw, rw * 2, rw * 2);
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  private loop(now: number): void {
    if (this.disposed) return;

    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = clamp(rawDt, 0.001, 0.05);
    this.elapsed += dt;

    // Smooth camera parallax
    this.camX += (this.targetCamX - this.camX) * clamp(dt * 3.2, 0, 1);
    this.camY += (this.targetCamY - this.camY) * clamp(dt * 3.2, 0, 1);

    if (this.fontsReady) {
      this.updateDirector(dt);
    }

    const cx = this.width / 2;
    const cy = this.height / 2;

    this.renderBackgroundVeil();
    this.renderAmbientStars(dt, cx, cy);
    this.renderSubtleHaloBehindFinale(cx, cy);

    if (this.phase === 'pulse') {
      this.renderFirstParticle(cx, cy);
    } else if (this.phase !== 'dark') {
      this.renderShockRings(dt, cx, cy);
      this.updateAndRenderParticles(dt, cx, cy);
    }

    // Always render serene lake ripples on top during every phase (even dark intro)
    this.renderLakeRipples(dt);

    this.rafId = window.requestAnimationFrame((t) => this.loop(t));
  }

  public dispose(): void {
    this.disposed = true;
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.resizeTimer !== null) {
      window.clearTimeout(this.resizeTimer);
      this.resizeTimer = null;
    }
    window.removeEventListener('resize', this.handleResizeBound);
    window.removeEventListener('pointermove', this.handlePointerMoveBound);
    window.removeEventListener('pointerdown', this.handlePointerDownBound);
    window.removeEventListener('pointerup', this.handlePointerLeaveBound);
    window.removeEventListener('pointercancel', this.handlePointerLeaveBound);
    window.removeEventListener('pointerleave', this.handlePointerLeaveBound);
    window.removeEventListener('touchmove', this.handleTouchMoveBound);
    window.removeEventListener('touchend', this.handleTouchEndBound);
    document.removeEventListener('visibilitychange', this.handleVisibilityBound);
  }
}
