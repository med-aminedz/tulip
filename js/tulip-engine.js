(function (global) {
  'use strict';

  const Studio = (global.TulipStudio = global.TulipStudio || {});
  const P = Studio.Palettes;

  // Deterministic pseudo-random helper for consistent botanical detail
  function seeded(seed) {
    const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
    return x - Math.floor(x);
  }

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function smoothstep(edge0, edge1, x) {
    const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function easeOutCubic(t) {
    const x = clamp(t, 0, 1);
    return 1 - Math.pow(1 - x, 3);
  }

  function easeOutQuart(t) {
    const x = clamp(t, 0, 1);
    return 1 - Math.pow(1 - x, 4);
  }

  function easeInOutCubic(t) {
    const x = clamp(t, 0, 1);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  }

  // Generate subtle paper grain tile once for archival parchment mode
  function createPaperGrainPattern(ctx) {
    const size = 140;
    const off = document.createElement('canvas');
    off.width = size;
    off.height = size;
    const octx = off.getContext('2d');
    const img = octx.createImageData(size, size);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const idx = i / 4;
      const n = seeded(idx * 0.73 + 11.4);
      const val = n > 0.5 ? 168 : 118;
      d[i] = val;
      d[i + 1] = val - 6;
      d[i + 2] = val - 16;
      d[i + 3] = Math.floor(n * 11);
    }
    octx.putImageData(img, 0, 0);
    return ctx.createPattern(off, 'repeat');
  }

  class TulipEngine {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d', { alpha: false });
      this.dpr = Math.min(global.devicePixelRatio || 1, 2.5);
      this.width = 1280;
      this.height = 800;

      this.paperPattern = createPaperGrainPattern(this.ctx);

      // Visual & Botanical Configuration
      this.config = {
        cultivar: 'crimson',
        style: 'realistic', // 'realistic' | 'ink' | 'luminous'
        theme: 'dark', // 'dark' | 'parchment'
        arrangement: 'single', // 'single' | 'bouquet'
        bloom: 0.56,
        wind: 0.55,
        dewDrops: true,
        showGuides: false,
        showMotes: true,
        stageShiftX: 0, // Optical horizontal centering offset when UI panel is open
        stageBottomReserve: 0, // Bottom clearance on mobile portrait screens
      };

      // Smoothly interpolated live parameters
      this.currentPalette = P.clonePalette(P.CULTIVARS.crimson);
      this.fromPalette = P.clonePalette(P.CULTIVARS.crimson);
      this.targetPalette = P.CULTIVARS.crimson;
      this.paletteLerp = 1;

      this.smoothBloom = this.config.bloom;
      this.smoothWind = this.config.wind;
      this.smoothShiftX = 0;
      this.smoothBottomReserve = 0;

      // Pointer interaction (subtle living physics)
      this.pointer = { x: 0, y: 0, active: false, smoothX: 0, smoothY: 0 };
      this.bloomPulse = 0;

      // Drawing choreography timeline (seconds)
      this.drawDuration = 6.0;
      this.drawElapsed = 0;
      this.isDrawing = true;
      this.onPhaseChange = null;
      this._lastPhaseKey = '';

      // Ambient drifting pollen & light motes
      this.motes = [];
      this._initMotes(54);

      // Click sparkle burst particles
      this.bursts = [];

      // Timekeeping
      this.time = 0;
      this._lastTimestamp = 0;
      this._rafId = null;

      this.resize();
    }

    _initMotes(count) {
      this.motes = [];
      for (let i = 0; i < count; i++) {
        this.motes.push({
          x: Math.random(),
          y: Math.random(),
          r: 0.9 + Math.random() * 2.4,
          speedY: 0.008 + Math.random() * 0.018,
          driftAmp: 0.012 + Math.random() * 0.025,
          phase: Math.random() * Math.PI * 2,
          alpha: 0.16 + Math.random() * 0.5,
          warmth: Math.random(),
        });
      }
    }

    resize() {
      const rect = this.canvas.getBoundingClientRect();
      this.width = Math.max(320, rect.width || global.innerWidth);
      this.height = Math.max(320, rect.height || global.innerHeight);
      this.dpr = Math.min(global.devicePixelRatio || 1, 2.5);
      this.canvas.width = Math.round(this.width * this.dpr);
      this.canvas.height = Math.round(this.height * this.dpr);
    }

    setCultivar(id) {
      if (!P.CULTIVARS[id]) return;
      this.config.cultivar = id;
      this.fromPalette = P.clonePalette(this.currentPalette);
      this.targetPalette = P.CULTIVARS[id];
      this.paletteLerp = 0;
    }

    setConfig(partial) {
      if (partial.cultivar && partial.cultivar !== this.config.cultivar) {
        this.setCultivar(partial.cultivar);
      }
      Object.assign(this.config, partial);
    }

    replayDrawing() {
      this.drawElapsed = 0;
      this.isDrawing = true;
      this._lastPhaseKey = '';
      this._emitPhase();
    }

    finishDrawingNow() {
      this.drawElapsed = this.drawDuration + 1;
      this.isDrawing = false;
      this._emitPhase();
    }

    setPointer(normX, normY, active) {
      this.pointer.x = clamp(normX, -1, 1);
      this.pointer.y = clamp(normY, -1, 1);
      this.pointer.active = active;
    }

    triggerBloomSparkle(clientX, clientY) {
      this.bloomPulse = 1;
      for (let i = 0; i < 16; i++) {
        const angle = (Math.PI * 2 * i) / 16 + (Math.random() - 0.5) * 0.35;
        const speed = 22 + Math.random() * 68;
        this.bursts.push({
          x: clientX,
          y: clientY,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 22,
          life: 1,
          decay: 0.7 + Math.random() * 0.65,
          r: 1.4 + Math.random() * 2.6,
        });
      }
    }

    start() {
      if (this._rafId) return;
      this._lastTimestamp = performance.now();
      const loop = (now) => {
        const dt = Math.min(0.05, Math.max(0.001, (now - this._lastTimestamp) / 1000));
        this._lastTimestamp = now;
        this.update(dt);
        this.render(this.ctx, this.width, this.height, this.dpr);
        this._rafId = requestAnimationFrame(loop);
      };
      this._rafId = requestAnimationFrame(loop);
    }

    stop() {
      if (this._rafId) {
        cancelAnimationFrame(this._rafId);
        this._rafId = null;
      }
    }

    _getPhaseInfo() {
      const progress = clamp(this.drawElapsed / this.drawDuration, 0, 1);
      if (progress < 1) {
        return { key: 'drawing', label: 'جارٍ الرسم...', progress };
      }
      return { key: 'complete', label: 'مكتمل', progress: 1 };
    }

    _emitPhase() {
      if (!this.onPhaseChange) return;
      const info = this._getPhaseInfo();
      if (info.key !== this._lastPhaseKey || info.progress < 1) {
        this._lastPhaseKey = info.key;
        this.onPhaseChange(info);
      }
    }

    update(dt) {
      this.time += dt;

      if (this.isDrawing) {
        this.drawElapsed += dt;
        if (this.drawElapsed >= this.drawDuration) {
          this.isDrawing = false;
        }
        this._emitPhase();
      }

      // Smooth palette morphing
      if (this.paletteLerp < 1) {
        this.paletteLerp = Math.min(1, this.paletteLerp + dt * 2.4);
        const eased = easeInOutCubic(this.paletteLerp);
        this.currentPalette = P.lerpPalette(this.fromPalette, this.targetPalette, eased);
      }

      // Smooth parameter damping
      const damp = 1 - Math.exp(-dt * 6.5);
      this.smoothBloom += (this.config.bloom - this.smoothBloom) * damp;
      this.smoothWind += (this.config.wind - this.smoothWind) * damp;
      this.smoothShiftX += (this.config.stageShiftX - this.smoothShiftX) * (1 - Math.exp(-dt * 5.0));
      this.smoothBottomReserve += (this.config.stageBottomReserve - this.smoothBottomReserve) * (1 - Math.exp(-dt * 6.0));

      // Pointer damping
      const pTargetX = this.pointer.active ? this.pointer.x : 0;
      const pTargetY = this.pointer.active ? this.pointer.y : 0;
      const pDamp = 1 - Math.exp(-dt * 3.5);
      this.pointer.smoothX += (pTargetX - this.pointer.smoothX) * pDamp;
      this.pointer.smoothY += (pTargetY - this.pointer.smoothY) * pDamp;

      // Decay bloom pulse
      if (this.bloomPulse > 0.001) {
        this.bloomPulse *= Math.exp(-dt * 2.8);
      } else {
        this.bloomPulse = 0;
      }

      // Update ambient motes
      const windPush = this.smoothWind * 0.015;
      for (let i = 0; i < this.motes.length; i++) {
        const m = this.motes[i];
        m.y -= m.speedY * dt;
        m.x += (Math.sin(this.time * 0.7 + m.phase) * m.driftAmp + windPush) * dt;
        if (m.y < -0.04) {
          m.y = 1.04;
          m.x = Math.random();
        }
        if (m.x > 1.05) m.x = -0.05;
        if (m.x < -0.05) m.x = 1.05;
      }

      // Update sparkle bursts
      for (let i = this.bursts.length - 1; i >= 0; i--) {
        const b = this.bursts[i];
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.vx *= Math.exp(-dt * 2.2);
        b.vy *= Math.exp(-dt * 1.8);
        b.life -= b.decay * dt;
        if (b.life <= 0) this.bursts.splice(i, 1);
      }
    }

    // Main render entry point (used for live canvas AND high-res PNG export)
    render(ctx, w, h, dpr, exportOptions) {
      const isExport = Boolean(exportOptions);
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const pal = this.currentPalette;
      const style = this.config.style;
      const theme = style === 'luminous' ? 'dark' : this.config.theme;
      const shiftX = isExport ? 0 : this.smoothShiftX;
      const centerX = w * 0.5 + shiftX;

      // 1. Atmospheric Gallery Backdrop
      this._drawBackground(ctx, w, h, centerX, pal, theme, style);

      // Compute choreographed drawing progress parameters
      const t = isExport ? this.drawDuration + 1 : this.drawElapsed;
      const pGuide = this.config.showGuides || style === 'ink'
        ? Math.max(smoothstep(0.0, 0.9, t), style === 'ink' ? 0.92 : 0.75)
        : smoothstep(0.0, 0.65, t) * (1 - smoothstep(3.9, 5.4, t));
      const pStem = easeOutCubic(clamp((t - 0.65) / 1.35, 0, 1));
      const pLeaves = easeOutCubic(clamp((t - 1.3) / 1.55, 0, 1));
      const pPetals = clamp((t - 2.1) / 2.45, 0, 1);
      const pDetails = smoothstep(3.8, 5.4, t);

      // Calculate harmonious scene sizing (desktop landscape & mobile portrait aware)
      const bottomReserve = isExport ? 0 : this.smoothBottomReserve;
      const usableH = Math.max(260, h - bottomReserve);
      const isPortrait = w < usableH;
      const availableW = Math.max(280, w - Math.abs(shiftX) * 1.65);
      const baseH = isPortrait
        ? Math.min(usableH * 0.75, w * (this.config.arrangement === 'bouquet' ? 0.96 : 1.09))
        : Math.min(usableH * 0.81, availableW * (this.config.arrangement === 'bouquet' ? 0.95 : 1.18));
      const baseY = isPortrait ? usableH * 0.925 : usableH * 0.915;

      // Build tulip specimen specs
      const specimens = this._getSpecimens(centerX, baseY, baseH, isPortrait);

      // 2. Optional subtle golden-ratio architectural construction blueprint behind hero
      if (pGuide > 0.01) {
        const hero = specimens[specimens.length - 1];
        this._drawConstructionGuides(ctx, hero, pGuide, theme, style, pal);
      }

      // 3. Soft grounding ambient shadow at stem base
      if (pStem > 0.05) {
        this._drawGroundShadow(ctx, centerX, baseY, baseH, pStem, theme, style);
      }

      // 4. Draw each tulip specimen in depth order
      for (let i = 0; i < specimens.length; i++) {
        const spec = specimens[i];
        // Slight stagger for bouquet flowers during live drawing
        const stagger = i === specimens.length - 1 ? 0 : 0.14 * (specimens.length - 1 - i);
        const sStem = clamp((pStem - stagger * 0.5) / (1 - stagger * 0.5), 0, 1);
        const sLeaves = clamp((pLeaves - stagger * 0.6) / (1 - stagger * 0.6), 0, 1);
        const sPetals = clamp((pPetals - stagger * 0.5) / (1 - stagger * 0.5), 0, 1);
        const sDetails = clamp((pDetails - stagger * 0.4) / (1 - stagger * 0.4), 0, 1);

        this._drawTulipSpecimen(ctx, spec, {
          pStem: sStem,
          pLeaves: sLeaves,
          pPetals: sPetals,
          pDetails: sDetails,
          pal,
          theme,
          style,
          isHero: i === specimens.length - 1,
        });
      }

      // 5. Floating sunlit pollen & atmospheric motes
      if (this.config.showMotes && !isExport) {
        this._drawMotes(ctx, w, h, pal, theme, style, Math.max(0.25, pDetails));
      } else if (this.config.showMotes && isExport) {
        this._drawMotes(ctx, w, h, pal, theme, style, 0.75);
      }

      // 6. Interactive sparkle bursts
      if (!isExport && this.bursts.length > 0) {
        this._drawBursts(ctx, pal, theme);
      }

      // 7. Archival museum signature on exported artwork
      if (isExport) {
        this._drawExportCaption(ctx, w, h, pal, theme);
      }

      ctx.restore();
    }

    _getSpecimens(centerX, baseY, H, isPortrait) {
      const windAmp = this.smoothWind * 0.055;
      const pointerPull = this.pointer.smoothX * 0.042;
      const liveBloom = clamp(this.smoothBloom + this.bloomPulse * 0.14, 0, 1);

      const computeWind = (phase) => {
        const w1 = Math.sin(this.time * 0.92 + phase) * 0.58;
        const w2 = Math.sin(this.time * 1.85 + phase * 1.7 + 1.1) * 0.24;
        const w3 = Math.sin(this.time * 0.41 + phase * 0.6) * 0.28;
        return (w1 + w2 + w3) * windAmp + pointerPull;
      };

      if (this.config.arrangement === 'bouquet') {
        const bH = H * 0.94;
        const sideLean = isPortrait ? 0.27 : 0.34;
        return [
          {
            baseX: centerX - bH * 0.036,
            baseY: baseY + bH * 0.012,
            H: bH * 0.90,
            headScale: 0.90,
            naturalLean: -sideLean,
            sCurve: -0.05,
            bloom: clamp(liveBloom - 0.16, 0.05, 0.95),
            sway: computeWind(1.3),
            brightness: 0.87,
            seedOffset: 101,
            leafMirror: false,
            leafMode: 'outerLeft',
            hasDew: false,
          },
          {
            baseX: centerX + bH * 0.034,
            baseY: baseY + bH * 0.014,
            H: bH * 0.81,
            headScale: 0.87,
            naturalLean: sideLean + 0.02,
            sCurve: 0.05,
            bloom: clamp(liveBloom + 0.12, 0.08, 1.0),
            sway: computeWind(2.7),
            brightness: 0.91,
            seedOffset: 207,
            leafMirror: true,
            leafMode: 'outerRight',
            hasDew: false,
          },
          {
            baseX: centerX,
            baseY: baseY,
            H: bH * 1.0,
            headScale: 1.0,
            naturalLean: 0.022,
            sCurve: -0.034,
            bloom: liveBloom,
            sway: computeWind(0.0),
            brightness: 1.0,
            seedOffset: 17,
            leafMirror: false,
            leafMode: 'full',
            hasDew: true,
          },
        ];
      }

      return [
        {
          baseX: centerX,
          baseY: baseY,
          H: H,
          headScale: 1.0,
          naturalLean: isPortrait ? 0.038 : 0.062,
          sCurve: isPortrait ? -0.038 : -0.048,
          bloom: liveBloom,
          sway: computeWind(0.0),
          brightness: 1.0,
          seedOffset: 17,
          leafMirror: false,
          leafMode: 'full',
          hasDew: true,
        },
      ];
    }

    _drawBackground(ctx, w, h, centerX, pal, theme, style) {
      if (theme === 'parchment') {
        const bg = ctx.createRadialGradient(centerX, h * 0.36, 20, centerX, h * 0.5, Math.max(w, h) * 0.85);
        bg.addColorStop(0, '#fdfaf3');
        bg.addColorStop(0.55, '#f3ecdd');
        bg.addColorStop(1, '#e3d6be');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        // Subtle botanical paper grain
        if (this.paperPattern) {
          ctx.fillStyle = this.paperPattern;
          ctx.fillRect(0, 0, w, h);
        }

        // Faint warm tinted glow behind flower head
        const halo = ctx.createRadialGradient(centerX, h * 0.36, 10, centerX, h * 0.36, Math.min(w, h) * 0.44);
        halo.addColorStop(0, P.rgba(pal.upper, 0.09));
        halo.addColorStop(0.55, P.rgba(pal.tip, 0.035));
        halo.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = halo;
        ctx.fillRect(0, 0, w, h);

        // Archival double hairline frame
        const m = Math.min(w, h) * 0.024;
        ctx.save();
        ctx.strokeStyle = 'rgba(110, 92, 68, 0.16)';
        ctx.lineWidth = 1;
        ctx.strokeRect(m, m, w - m * 2, h - m * 2);
        ctx.strokeStyle = 'rgba(110, 92, 68, 0.08)';
        ctx.strokeRect(m + 5, m + 5, w - (m + 5) * 2, h - (m + 5) * 2);
        ctx.restore();
      } else {
        // Deep Dutch Still-Life Midnight Studio
        const bg = ctx.createRadialGradient(centerX, h * 0.34, 15, centerX, h * 0.52, Math.max(w, h) * 0.88);
        if (style === 'luminous') {
          bg.addColorStop(0, '#11162a');
          bg.addColorStop(0.52, '#080b16');
          bg.addColorStop(1, '#03050a');
        } else {
          bg.addColorStop(0, '#171c26');
          bg.addColorStop(0.52, '#0c1017');
          bg.addColorStop(1, '#05070b');
        }
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        // Volumetric studio spotlight softly tinted by active cultivar
        const glowRadius = Math.min(w, h) * (style === 'luminous' ? 0.52 : 0.46);
        const halo = ctx.createRadialGradient(centerX, h * 0.35, 8, centerX, h * 0.35, glowRadius);
        const haloAlpha = style === 'luminous' ? 0.24 : 0.13;
        halo.addColorStop(0, P.rgba(pal.glowHex, haloAlpha));
        halo.addColorStop(0.45, P.rgba(pal.mid, haloAlpha * 0.42));
        halo.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = halo;
        ctx.fillRect(0, 0, w, h);

        // Subtle warm studio floor falloff
        const floorGrad = ctx.createLinearGradient(0, h * 0.80, 0, h);
        floorGrad.addColorStop(0, 'rgba(0,0,0,0)');
        floorGrad.addColorStop(1, 'rgba(2,3,6,0.62)');
        ctx.fillStyle = floorGrad;
        ctx.fillRect(0, h * 0.80, w, h * 0.20);

        // Gentle photographic edge vignette
        const vig = ctx.createRadialGradient(centerX, h * 0.45, Math.min(w, h) * 0.28, centerX, h * 0.48, Math.max(w, h) * 0.85);
        vig.addColorStop(0, 'rgba(0,0,0,0)');
        vig.addColorStop(1, 'rgba(2,3,6,0.34)');
        ctx.fillStyle = vig;
        ctx.fillRect(0, 0, w, h);
      }
    }

    _drawGroundShadow(ctx, centerX, baseY, H, pStem, theme, style) {
      ctx.save();
      const spread = H * (this.config.arrangement === 'bouquet' ? 0.22 : 0.14) * pStem;
      const g = ctx.createRadialGradient(centerX, baseY + 4, 2, centerX, baseY + 4, spread);
      if (theme === 'parchment') {
        g.addColorStop(0, `rgba(68, 56, 40, ${0.18 * pStem})`);
        g.addColorStop(0.6, `rgba(68, 56, 40, ${0.06 * pStem})`);
        g.addColorStop(1, 'rgba(68, 56, 40, 0)');
      } else {
        g.addColorStop(0, `rgba(0, 0, 0, ${0.55 * pStem})`);
        g.addColorStop(0.65, `rgba(0, 0, 0, ${0.18 * pStem})`);
        g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      }
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(centerX, baseY + 5, spread, spread * 0.22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Evaluate a point and tangent along the gracefully curved cantilever stem
    _sampleStem(spec, u) {
      const H = spec.H;
      const stemH = H * 0.61;
      const totalBend = spec.naturalLean + spec.sway;
      // Smooth cantilever deflection + delicate botanical S-curve
      const x =
        spec.baseX +
        totalBend * stemH * Math.pow(u, 1.62) +
        Math.sin(u * Math.PI) * spec.sCurve * stemH;
      // Preserve arc-length subtly as stem bends
      const bendDrop = 0.26 * totalBend * totalBend * stemH * u * u;
      const y = spec.baseY - stemH * u + bendDrop;
      return { x, y };
    }

    _getStemTangent(spec, u) {
      const eps = 0.006;
      const p0 = this._sampleStem(spec, Math.max(0, u - eps));
      const p1 = this._sampleStem(spec, Math.min(1, u + eps));
      const dx = p1.x - p0.x;
      const dy = p1.y - p0.y;
      const len = Math.hypot(dx, dy) || 1;
      return { tx: dx / len, ty: dy / len, nx: -dy / len, ny: dx / len };
    }

    _drawConstructionGuides(ctx, hero, pGuide, theme, style, pal) {
      ctx.save();
      const head = this._sampleStem(hero, 1);
      const tang = this._getStemTangent(hero, 1);
      const headAngle = Math.atan2(tang.tx, -tang.ty) * 0.88;
      const H = hero.H;
      const cupH = H * 0.345;
      const cupW = H * (0.145 + hero.bloom * 0.085);

      const strokeBase =
        theme === 'parchment'
          ? `rgba(116, 94, 65, ${0.34 * pGuide})`
          : style === 'luminous'
            ? P.rgba(pal.tip, 0.25 * pGuide)
            : `rgba(218, 198, 162, ${0.26 * pGuide})`;

      const accentStroke =
        theme === 'parchment'
          ? `rgba(150, 92, 62, ${0.42 * pGuide})`
          : `rgba(238, 198, 128, ${0.34 * pGuide})`;

      ctx.lineWidth = 0.9;
      ctx.strokeStyle = strokeBase;

      // Vertical botanical plumb line & baseline
      ctx.setLineDash([5, 6]);
      ctx.beginPath();
      ctx.moveTo(hero.baseX, hero.baseY + H * 0.03);
      ctx.lineTo(hero.baseX, head.y - cupH * 1.15);
      ctx.stroke();

      // Ground datum line
      ctx.beginPath();
      ctx.moveTo(hero.baseX - H * 0.26 * pGuide, hero.baseY);
      ctx.lineTo(hero.baseX + H * 0.26 * pGuide, hero.baseY);
      ctx.stroke();

      // Flower chalice golden proportion circles & envelope guides
      ctx.save();
      ctx.translate(head.x, head.y);
      ctx.rotate(headAngle);

      const cupCenterY = -cupH * 0.48;
      const radiusOuter = cupH * 0.56;
      const radiusInner = radiusOuter / 1.618;

      // Outer golden circle
      ctx.strokeStyle = accentStroke;
      ctx.setLineDash([4, 5]);
      ctx.beginPath();
      ctx.arc(0, cupCenterY, radiusOuter, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * pGuide);
      ctx.stroke();

      // Inner phi circle
      ctx.strokeStyle = strokeBase;
      ctx.setLineDash([2, 4]);
      ctx.beginPath();
      ctx.arc(0, cupCenterY + cupH * 0.06, radiusInner, 0, Math.PI * 2 * pGuide);
      ctx.stroke();

      // Chalice tangent bounding envelope lines
      ctx.setLineDash([3, 6]);
      ctx.beginPath();
      ctx.moveTo(-cupW * 1.25, -cupH * 0.02);
      ctx.lineTo(cupW * 1.25, -cupH * 0.02);
      ctx.moveTo(-cupW * 1.25, -cupH * 0.98);
      ctx.lineTo(cupW * 1.25, -cupH * 0.98);
      ctx.stroke();

      // Small architectural crosshairs
      ctx.setLineDash([]);
      ctx.strokeStyle = accentStroke;
      const markPts = [
        [0, 0],
        [0, -cupH],
        [-cupW, cupCenterY],
        [cupW, cupCenterY],
      ];
      markPts.forEach(([mx, my]) => {
        ctx.beginPath();
        ctx.moveTo(mx - 4, my);
        ctx.lineTo(mx + 4, my);
        ctx.moveTo(mx, my - 4);
        ctx.lineTo(mx, my + 4);
        ctx.stroke();
      });

      // Subtle botanical blueprint labels (visible in Ink mode or when guides toggled)
      if (pGuide > 0.35 && (style === 'ink' || this.config.showGuides)) {
        ctx.fillStyle =
          theme === 'parchment'
            ? `rgba(92, 74, 52, ${0.62 * pGuide})`
            : `rgba(225, 206, 172, ${0.52 * pGuide})`;
        ctx.font = 'italic 11px "Amiri", Georgia, serif';
        ctx.textAlign = 'left';

        // Callout: Tepalum (Upper Rim)
        const lx = cupW + 18;
        ctx.beginPath();
        ctx.moveTo(cupW * 0.82, -cupH * 0.78);
        ctx.lineTo(lx + 24, -cupH * 0.86);
        ctx.stroke();
        ctx.fillText('Tepalum  •  φ 1.618', lx + 28, -cupH * 0.84);

        // Callout: Receptaculum (Calyx base)
        ctx.beginPath();
        ctx.moveTo(14, -4);
        ctx.lineTo(lx + 18, 12);
        ctx.stroke();
        ctx.fillText('Receptaculum', lx + 22, 15);
      }

      ctx.restore();
      ctx.restore();
    }

    _drawTulipSpecimen(ctx, spec, state) {
      const { pStem, pLeaves, pPetals, pDetails, pal, theme, style, isHero } = state;
      const foliage = P.FOLIAGE[theme];

      const leafMode = spec.leafMode || 'full';

      // 1. Rear clasping leaf (behind stem — tall graceful curving upright blade)
      if (pLeaves > 0.01 && leafMode === 'full') {
        const rearP = easeOutCubic(clamp(pLeaves / 0.82, 0, 1));
        this._drawLeaf(ctx, spec, {
          side: spec.leafMirror ? 1 : -1,
          attachU: 0.03,
          lengthRatio: 0.49,
          widthRatio: 0.068,
          spread: 0.26,
          arch: 0.42,
          tipCurl: 0.26,
          progress: rearP,
          foliage,
          theme,
          style,
          depthTone: 0.74 * spec.brightness,
          isRear: true,
          seed: spec.seedOffset + 3,
          hasDew: false,
          pDetails,
        });
      }

      // 2. Sculpted tapered stem
      if (pStem > 0.005) {
        this._drawStem(ctx, spec, pStem, foliage, pal, theme, style);
      }

      // 3. Foreground clasping lanceolate leaves (sinuous arching S-curves)
      if (pLeaves > 0.05) {
        const leftP = easeOutCubic(clamp((pLeaves - 0.06) / 0.84, 0, 1));
        const rightP = easeOutCubic(clamp((pLeaves - 0.18) / 0.82, 0, 1));

        if (leafMode === 'full' || leafMode === 'outerLeft') {
          // Primary sweeping broad tulip leaf (arches outward & drapes gracefully at the tip!)
          this._drawLeaf(ctx, spec, {
            side: leafMode === 'outerLeft' ? -1 : spec.leafMirror ? 1 : -1,
            attachU: 0.0,
            lengthRatio: leafMode === 'full' ? 0.56 : 0.50,
            widthRatio: leafMode === 'full' ? 0.094 : 0.078,
            spread: leafMode === 'full' ? 0.58 : 0.62,
            arch: leafMode === 'full' ? 0.66 : 0.62,
            tipCurl: leafMode === 'full' ? 0.44 : 0.42,
            progress: leftP,
            foliage,
            theme,
            style,
            depthTone: 1.0 * spec.brightness,
            isRear: false,
            seed: spec.seedOffset + 11,
            hasDew: isHero && spec.hasDew && this.config.dewDrops,
            pDetails,
          });
        }

        if (leafMode === 'full' || leafMode === 'outerRight') {
          // Secondary graceful opposing leaf curving smoothly outward with natural droop
          this._drawLeaf(ctx, spec, {
            side: leafMode === 'outerRight' ? 1 : spec.leafMirror ? -1 : 1,
            attachU: 0.015,
            lengthRatio: leafMode === 'full' ? 0.52 : 0.46,
            widthRatio: leafMode === 'full' ? 0.084 : 0.074,
            spread: leafMode === 'full' ? 0.50 : 0.56,
            arch: leafMode === 'full' ? 0.52 : 0.56,
            tipCurl: leafMode === 'full' ? 0.36 : 0.38,
            progress: rightP,
            foliage,
            theme,
            style,
            depthTone: 0.94 * spec.brightness,
            isRear: false,
            seed: spec.seedOffset + 23,
            hasDew: false,
            pDetails,
          });
        }
      }

      // 4. Tulip Chalice Flower Head (6 Layered Tepals + Stamens + Pistil + Dew)
      if (pPetals > 0.005) {
        this._drawTulipHead(ctx, spec, {
          pPetals,
          pDetails,
          pal,
          foliage,
          theme,
          style,
          isHero,
        });
      }
    }

    _drawStem(ctx, spec, progress, foliage, pal, theme, style) {
      const steps = 36;
      const maxU = progress;
      const H = spec.H;
      const leftPts = [];
      const rightPts = [];
      const spinePts = [];

      for (let i = 0; i <= steps; i++) {
        const u = (i / steps) * maxU;
        const p = this._sampleStem(spec, u);
        const t = this._getStemTangent(spec, u);
        // Natural taper from plump base to slender neck, slight flare right at receptacle
        const flare = u > 0.9 ? smoothstep(0.9, 1.0, u) * 0.0045 * H : 0;
        const tipPinch = i === steps && progress < 0.99 ? 0.55 : 1.0;
        const basePinch = i === 0 ? 0.82 : 1.0;
        const halfW = (H * (0.0145 - u * 0.0042) + flare) * tipPinch * basePinch;

        spinePts.push(p);
        leftPts.push({ x: p.x + t.nx * halfW, y: p.y + t.ny * halfW });
        rightPts.push({ x: p.x - t.nx * halfW, y: p.y - t.ny * halfW });
      }

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(leftPts[0].x, leftPts[0].y);
      for (let i = 1; i < leftPts.length; i++) {
        ctx.lineTo(leftPts[i].x, leftPts[i].y);
      }
      // Rounded receptacle cap
      const topLeft = leftPts[leftPts.length - 1];
      const topRight = rightPts[rightPts.length - 1];
      const topCenter = spinePts[spinePts.length - 1];
      ctx.quadraticCurveTo(topCenter.x, topCenter.y - H * 0.006, topRight.x, topRight.y);
      for (let i = rightPts.length - 2; i >= 0; i--) {
        ctx.lineTo(rightPts[i].x, rightPts[i].y);
      }
      ctx.quadraticCurveTo(spinePts[0].x, spinePts[0].y + H * 0.005, leftPts[0].x, leftPts[0].y);
      ctx.closePath();

      const midIdx = Math.floor(steps * 0.5);
      const midL = leftPts[midIdx];
      const midR = rightPts[midIdx];

      if (style === 'ink') {
        const inkColor = theme === 'parchment' ? 'rgba(42, 34, 28, 0.86)' : 'rgba(234, 224, 204, 0.85)';
        ctx.fillStyle = P.rgba(foliage.mid, theme === 'parchment' ? 0.14 : 0.12);
        ctx.fill();
        ctx.strokeStyle = inkColor;
        ctx.lineWidth = 1.35;
        ctx.stroke();

        // Fine engraving hatch strokes along shadow side of stem
        ctx.save();
        ctx.clip();
        ctx.strokeStyle = theme === 'parchment' ? 'rgba(42, 34, 28, 0.36)' : 'rgba(234, 224, 204, 0.30)';
        ctx.lineWidth = 0.7;
        for (let i = 1; i < steps; i += 2) {
          const lp = leftPts[i];
          const cp = spinePts[i];
          ctx.beginPath();
          ctx.moveTo(lp.x, lp.y);
          ctx.lineTo(cp.x + (lp.x - cp.x) * 0.12, cp.y + 3);
          ctx.stroke();
        }
        ctx.restore();
      } else if (style === 'luminous') {
        const stemGrad = ctx.createLinearGradient(midL.x, midL.y, midR.x, midR.y);
        stemGrad.addColorStop(0, P.rgba(foliage.shadow, 0.55));
        stemGrad.addColorStop(0.55, P.rgba(foliage.light, 0.65));
        stemGrad.addColorStop(1, P.rgba(foliage.rim, 0.95));
        ctx.fillStyle = stemGrad;
        ctx.fill();

        ctx.strokeStyle = P.rgba(foliage.rim, 0.72);
        ctx.lineWidth = 1.25;
        ctx.stroke();
      } else {
        // Botanical cylindrical 3D stem gradient (shadow left -> luminous waxy celadon right)
        const cylGrad = ctx.createLinearGradient(midL.x, midL.y, midR.x, midR.y);
        cylGrad.addColorStop(0, P.rgbCss(foliage.shadow));
        cylGrad.addColorStop(0.28, P.rgbCss(foliage.deep));
        cylGrad.addColorStop(0.62, P.rgbCss(foliage.mid));
        cylGrad.addColorStop(0.86, P.rgbCss(foliage.light));
        cylGrad.addColorStop(1, P.rgbCss(foliage.highlight));
        ctx.fillStyle = cylGrad;
        ctx.fill();

        // Subtle botanical blush near receptacle & shadowed base
        ctx.save();
        ctx.clip();
        const basePt = spinePts[0];
        const vertGrad = ctx.createLinearGradient(basePt.x, basePt.y, topCenter.x, topCenter.y);
        vertGrad.addColorStop(0, P.rgba(foliage.shadow, 0.72));
        vertGrad.addColorStop(0.18, 'rgba(0,0,0,0)');
        vertGrad.addColorStop(0.84, 'rgba(0,0,0,0)');
        vertGrad.addColorStop(1, P.rgba(pal.stemTint, 0.42));
        ctx.fillStyle = vertGrad;
        ctx.fill();

        // Specular waxy highlight streak along sunlit right side
        ctx.beginPath();
        for (let i = 0; i < spinePts.length; i++) {
          const rx = spinePts[i].x * 0.32 + rightPts[i].x * 0.68;
          const ry = spinePts[i].y * 0.32 + rightPts[i].y * 0.68;
          if (i === 0) ctx.moveTo(rx, ry);
          else ctx.lineTo(rx, ry);
        }
        ctx.strokeStyle = P.rgba(foliage.rim, 0.36);
        ctx.lineWidth = Math.max(1.2, H * 0.0036);
        ctx.lineCap = 'round';
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    }

    _drawLeaf(ctx, spec, opts) {
      const {
        side,
        attachU,
        lengthRatio,
        widthRatio,
        spread,
        arch,
        tipCurl,
        progress,
        foliage,
        theme,
        style,
        depthTone,
        isRear,
        seed,
        hasDew,
        pDetails,
      } = opts;

      const H = spec.H;
      const attach = this._sampleStem(spec, attachU);
      const leafLen = H * lengthRatio * progress;
      const maxHalfW = H * widthRatio * (0.45 + 0.55 * progress);
      if (leafLen < 4) return;

      const windBend = spec.sway * 0.65;
      const segs = 32;

      const spine = [];
      const outerEdge = [];
      const innerEdge = [];

      // Construct sinuous botanical lanceolate blade spine: clasps stem lower down, then arches gracefully outward with a soft natural tip droop
      for (let i = 0; i <= segs; i++) {
        const s = i / segs; // 0 = base clasping stem, 1 = pointed tip
        const outwardEase = Math.pow(s, 1.55);
        const upperSweep = Math.pow(Math.max(0, s - 0.42), 2.15) * 1.55;
        const lateral =
          side * leafLen * (spread * outwardEase + tipCurl * upperSweep) +
          windBend * leafLen * Math.pow(s, 1.5);
        // Rises briskly hugging the stem, then curves over gracefully under botanical gravity
        const droop = arch * Math.pow(Math.max(0, s - 0.38), 2.25) * 1.15;
        const vertical = -leafLen * (Math.pow(s, 0.84) * 1.02 - droop);

        const px = attach.x + lateral;
        const py = attach.y + vertical;
        spine.push({ x: px, y: py, s });
      }

      for (let i = 0; i <= segs; i++) {
        const s = i / segs;
        const pPrev = spine[Math.max(0, i - 1)];
        const pNext = spine[Math.min(segs, i + 1)];
        const dx = pNext.x - pPrev.x;
        const dy = pNext.y - pPrev.y;
        const len = Math.hypot(dx, dy) || 1;
        // Normal pointing outward from stem
        let nx = (-dy / len) * side;
        let ny = (dx / len) * side;

        // Classic tulip lanceolate leaf profile: clasps stem at base, broad fleshy belly around s=0.32, graceful tapering lance tip
        const baseClasp = Math.pow(Math.sin(Math.min(1, s * 1.05) * Math.PI * 0.5), 0.58);
        const tipTaper = Math.pow(1 - s, 0.78);
        const undulation = 1 + Math.sin(s * Math.PI * 2.5 + seed) * 0.075;
        const wFactor = clamp(baseClasp * tipTaper * 1.72, 0, 1.08) * undulation;

        // Asymmetric blade width simulates realistic 3D curled/folded tulip leaf channel!
        const wOut = maxHalfW * wFactor * (0.68 + 0.14 * Math.sin(s * Math.PI));
        const wIn = maxHalfW * wFactor * (0.42 - 0.08 * Math.pow(s, 1.5));

        outerEdge.push({ x: spine[i].x + nx * wOut, y: spine[i].y + ny * wOut });
        innerEdge.push({ x: spine[i].x - nx * wIn, y: spine[i].y - ny * wIn });
      }

      const tip = spine[segs];
      const base = spine[0];

      // Helper to trace full leaf silhouette
      const traceFullLeaf = () => {
        ctx.beginPath();
        ctx.moveTo(base.x, base.y + H * 0.01);
        for (let i = 0; i <= segs; i++) ctx.lineTo(outerEdge[i].x, outerEdge[i].y);
        for (let i = segs; i >= 0; i--) ctx.lineTo(innerEdge[i].x, innerEdge[i].y);
        ctx.closePath();
      };

      // Helper to trace outer folded half (for 3D channel shading!)
      const traceOuterHalf = () => {
        ctx.beginPath();
        ctx.moveTo(base.x, base.y);
        for (let i = 0; i <= segs; i++) ctx.lineTo(outerEdge[i].x, outerEdge[i].y);
        for (let i = segs; i >= 0; i--) ctx.lineTo(spine[i].x, spine[i].y);
        ctx.closePath();
      };

      ctx.save();

      if (style === 'ink') {
        const inkCol = theme === 'parchment' ? 'rgba(38, 32, 26, 0.85)' : 'rgba(232, 222, 200, 0.82)';
        traceFullLeaf();
        ctx.fillStyle = P.rgba(foliage.mid, (isRear ? 0.08 : 0.14) * depthTone);
        ctx.fill();
        ctx.strokeStyle = inkCol;
        ctx.lineWidth = isRear ? 1.0 : 1.3;
        ctx.stroke();

        // Midrib ink line
        ctx.beginPath();
        for (let i = 0; i <= segs; i++) {
          if (i === 0) ctx.moveTo(spine[i].x, spine[i].y);
          else ctx.lineTo(spine[i].x, spine[i].y);
        }
        ctx.strokeStyle = theme === 'parchment' ? 'rgba(38, 32, 26, 0.55)' : 'rgba(232, 222, 200, 0.5)';
        ctx.lineWidth = 0.85;
        ctx.stroke();

        // Delicate parallel botanical engraving lines inside leaf
        ctx.save();
        traceFullLeaf();
        ctx.clip();
        ctx.strokeStyle = theme === 'parchment' ? 'rgba(38, 32, 26, 0.25)' : 'rgba(232, 222, 200, 0.22)';
        ctx.lineWidth = 0.6;
        for (let v = 1; v <= 5; v++) {
          const frac = v / 6;
          ctx.beginPath();
          for (let i = 0; i <= segs; i++) {
            const px = spine[i].x * (1 - frac) + outerEdge[i].x * frac;
            const py = spine[i].y * (1 - frac) + outerEdge[i].y * frac;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();
        }
        ctx.restore();
      } else if (style === 'luminous') {
        traceFullLeaf();
        const g = ctx.createLinearGradient(base.x, base.y, tip.x, tip.y);
        g.addColorStop(0, P.rgba(foliage.shadow, 0.35));
        g.addColorStop(0.55, P.rgba(foliage.mid, 0.45 * depthTone));
        g.addColorStop(1, P.rgba(foliage.rim, 0.65 * depthTone));
        ctx.fillStyle = g;
        ctx.fill();

        ctx.strokeStyle = P.rgba(foliage.rim, 0.65 * depthTone);
        ctx.lineWidth = 1.15;
        ctx.stroke();

        // Glowing midrib & parallel veins
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = P.rgba(foliage.highlight, 0.28 * depthTone);
        ctx.lineWidth = 0.85;
        for (const f of [-0.45, 0, 0.45]) {
          ctx.beginPath();
          for (let i = 0; i <= segs; i++) {
            const edge = f >= 0 ? outerEdge[i] : innerEdge[i];
            const af = Math.abs(f);
            const vx = spine[i].x * (1 - af) + edge.x * af;
            const vy = spine[i].y * (1 - af) + edge.y * af;
            if (i === 0) ctx.moveTo(vx, vy);
            else ctx.lineTo(vx, vy);
          }
          ctx.stroke();
        }
        ctx.restore();
      } else {
        // Botanical Masterpiece Realistic Glaucous Leaf
        if (!isRear) {
          ctx.shadowColor = theme === 'parchment' ? 'rgba(32, 46, 36, 0.16)' : 'rgba(0, 0, 0, 0.42)';
          ctx.shadowBlur = 14;
          ctx.shadowOffsetX = -side * 3;
          ctx.shadowOffsetY = 5;
        }

        traceFullLeaf();
        const baseGrad = ctx.createLinearGradient(base.x, base.y, tip.x, tip.y);
        if (isRear) {
          baseGrad.addColorStop(0, P.rgbCss(foliage.shadow));
          baseGrad.addColorStop(0.5, P.rgbCss(foliage.deep));
          baseGrad.addColorStop(1, P.rgbCss(foliage.mid));
        } else {
          baseGrad.addColorStop(0, P.rgbCss(foliage.shadow));
          baseGrad.addColorStop(0.28, P.rgbCss(foliage.deep));
          baseGrad.addColorStop(0.68, P.rgbCss(foliage.mid));
          baseGrad.addColorStop(0.92, P.rgbCss(foliage.light));
          baseGrad.addColorStop(1, P.rgbCss(foliage.highlight));
        }
        ctx.fillStyle = baseGrad;
        ctx.fill();

        // Clear shadow for interior shading passes
        ctx.shadowColor = 'transparent';
        ctx.shadowBlur = 0;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 0;

        ctx.save();
        traceFullLeaf();
        ctx.clip();

        // 3D Folded Blade Channel (outer half catches brighter sky/studio light than inner shaded trough!)
        traceOuterHalf();
        const foldGrad = ctx.createLinearGradient(base.x, base.y, tip.x, tip.y);
        if (side > 0) {
          // Right leaf catches direct sunlit specular sheen
          foldGrad.addColorStop(0, 'rgba(255,255,255,0.03)');
          foldGrad.addColorStop(0.45, P.rgba(foliage.highlight, 0.24 * depthTone));
          foldGrad.addColorStop(1, P.rgba(foliage.rim, 0.28 * depthTone));
        } else {
          // Left leaf outer fold catches gentle cool rim sheen
          foldGrad.addColorStop(0, 'rgba(0,0,0,0.16)');
          foldGrad.addColorStop(0.42, P.rgba(foliage.light, 0.17 * depthTone));
          foldGrad.addColorStop(1, P.rgba(foliage.highlight, 0.22 * depthTone));
        }
        ctx.fillStyle = foldGrad;
        ctx.fill();

        // Parallel longitudinal botanical veins (signature monocot venation of tulips!)
        const veinFracs = [-0.68, -0.36, 0, 0.24, 0.48, 0.72, 0.88];
        for (let vi = 0; vi < veinFracs.length; vi++) {
          const f = veinFracs[vi];
          const isMidrib = f === 0;
          ctx.beginPath();
          for (let i = 0; i <= segs; i++) {
            const edge = f >= 0 ? outerEdge[i] : innerEdge[i];
            const af = Math.abs(f);
            const vx = spine[i].x * (1 - af) + edge.x * af;
            const vy = spine[i].y * (1 - af) + edge.y * af;
            if (i === 0) ctx.moveTo(vx, vy);
            else ctx.lineTo(vx, vy);
          }
          ctx.strokeStyle = isMidrib
            ? P.rgba(foliage.rim, 0.28 * depthTone)
            : vi % 2 === 0
              ? P.rgba(foliage.vein, 0.14 * depthTone)
              : P.rgba(foliage.veinDark, 0.16);
          ctx.lineWidth = isMidrib ? 1.4 : 0.75;
          ctx.stroke();
        }

        // Deep stem-clasp ambient occlusion at base
        const claspGrad = ctx.createRadialGradient(base.x, base.y, 2, base.x, base.y, H * 0.13);
        claspGrad.addColorStop(0, P.rgba(foliage.shadow, 0.65));
        claspGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = claspGrad;
        ctx.fillRect(base.x - H * 0.2, base.y - H * 0.2, H * 0.4, H * 0.3);

        ctx.restore();

        // Crisp waxy translucent rim along sunlit edge of leaf
        ctx.beginPath();
        for (let i = 3; i <= segs; i++) {
          const p = side > 0 ? outerEdge[i] : innerEdge[i];
          if (i === 3) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        }
        ctx.strokeStyle = P.rgba(foliage.rim, (isRear ? 0.16 : 0.38) * depthTone);
        ctx.lineWidth = 1.15;
        ctx.stroke();
      }

      // Shimmering dew drop resting gracefully on the sweeping hero leaf!
      if (hasDew && pDetails > 0.05 && style !== 'ink') {
        const dropIdx = Math.floor(segs * 0.56);
        const dp = {
          x: spine[dropIdx].x * 0.42 + outerEdge[dropIdx].x * 0.58,
          y: spine[dropIdx].y * 0.42 + outerEdge[dropIdx].y * 0.58,
        };
        const dropR = H * 0.0085 * easeOutCubic(pDetails);
        this._drawDewDrop(ctx, dp.x, dp.y, dropR, 0.25, theme);
      }

      ctx.restore();
    }

    // Build closed cubic Bezier path for a single sculpted tulip petal in petal-local space
    _tracePetalPath(ctx, geom) {
      const { L, wLeft, wRight, baseW, bellyY, tipX, tipSharpness } = geom;
      const shoulderFactor = 0.35 - tipSharpness * 0.13;

      ctx.beginPath();
      ctx.moveTo(-baseW, 0);

      // Left lower plump belly
      ctx.bezierCurveTo(
        -baseW - wLeft * 0.44,
        -bellyY * 0.2,
        -wLeft * 1.07,
        -bellyY * 0.64,
        -wLeft,
        -bellyY
      );

      // Left upper goblet curve to apex
      ctx.bezierCurveTo(
        -wLeft * 0.94,
        -L * 0.74,
        tipX - wLeft * shoulderFactor,
        -L * 0.94,
        tipX,
        -L
      );

      // Right upper goblet curve from apex
      ctx.bezierCurveTo(
        tipX + wRight * shoulderFactor,
        -L * 0.94,
        wRight * 0.94,
        -L * 0.74,
        wRight,
        -bellyY
      );

      // Right lower plump belly to base
      ctx.bezierCurveTo(
        wRight * 1.07,
        -bellyY * 0.64,
        baseW + wRight * 0.44,
        -bellyY * 0.2,
        baseW,
        0
      );

      // Smooth rounded basal heel hugging the receptacle
      ctx.quadraticCurveTo(0, baseW * 0.42, -baseW, 0);
      ctx.closePath();
    }

    _drawTulipHead(ctx, spec, state) {
      const { pPetals, pDetails, pal, foliage, theme, style, isHero } = state;
      const head = this._sampleStem(spec, 1.0);
      const tang = this._getStemTangent(spec, 1.0);
      const headAngle = Math.atan2(tang.tx, -tang.ty) * 0.88;

      const H = spec.H;
      const hs = spec.headScale || 1.0;
      const cupH = H * 0.368 * hs;
      const cupW = H * 0.119 * hs;

      // Progressive bloom animation during live drawing!
      // Starts as tight emerging bud and gently unfurls to the target bloom
      const unfurl = easeOutQuart(pPetals);
      const b = spec.bloom * (0.28 + 0.72 * smoothstep(0.18, 1.0, pPetals));

      ctx.save();
      ctx.translate(head.x, head.y);
      ctx.rotate(headAngle);

      // Subtle botanical calyx collar (seamless organic bridge from stem to petals)
      const calyxScale = easeOutCubic(clamp(pPetals * 2.2, 0, 1));
      if (style !== 'ink' && calyxScale > 0.01) {
        ctx.save();
        const cg = ctx.createRadialGradient(0, 2, 1, 0, 2, cupW * 0.45 * calyxScale);
        cg.addColorStop(0, P.rgbCss(foliage.mid));
        cg.addColorStop(0.65, P.rgbCss(foliage.deep));
        cg.addColorStop(1, P.rgba(foliage.shadow, 0));
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.ellipse(0, 3, cupW * 0.34 * calyxScale, cupW * 0.17 * calyxScale, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Layer growth staggered smoothly for mesmerizing progressive petal painting
      const pBack = easeOutCubic(clamp(pPetals / 0.52, 0, 1));
      const pInner = easeOutCubic(clamp((pPetals - 0.12) / 0.56, 0, 1));
      const pCore = easeOutCubic(clamp((pPetals - 0.28) / 0.55, 0, 1));
      const pSide = easeOutCubic(clamp((pPetals - 0.24) / 0.58, 0, 1));
      const pFront = easeOutCubic(clamp((pPetals - 0.38) / 0.62, 0, 1));

      // --- LAYER 0: Back Center Outer Tepal ---
      if (pBack > 0.01) {
        this._renderPetal(ctx, {
          x: 0,
          y: -cupH * 0.035,
          angle: 0,
          L: cupH * (0.96 + b * 0.05) * pBack,
          wLeft: cupW * 0.86 * (0.55 + 0.45 * pBack),
          wRight: cupW * 0.86 * (0.55 + 0.45 * pBack),
          baseW: cupW * 0.24,
          bellyY: cupH * 0.44 * pBack,
          tipX: 0,
          tipSharpness: 0.48,
          role: 'back',
          shade: 0.72 * spec.brightness,
          seed: spec.seedOffset + 1,
          pal,
          theme,
          style,
          pDetails,
          bloom: b,
        });
      }

      // --- LAYER 1: Back-Left & Back-Right Inner Petals ---
      if (pInner > 0.01) {
        const innerSpread = 0.09 + b * 0.24;
        const innerTipIn = cupW * (0.22 - b * 0.22);

        // Back-Left Inner Petal
        this._renderPetal(ctx, {
          x: -cupW * (0.15 + b * 0.08),
          y: -cupH * 0.02,
          angle: -innerSpread,
          L: cupH * (0.97 + b * 0.03) * pInner,
          wLeft: cupW * 0.84 * (0.5 + 0.5 * pInner),
          wRight: cupW * 0.76 * (0.5 + 0.5 * pInner),
          baseW: cupW * 0.22,
          bellyY: cupH * 0.44 * pInner,
          tipX: innerTipIn * pInner,
          tipSharpness: 0.26,
          role: 'innerLeft',
          shade: 0.83 * spec.brightness,
          seed: spec.seedOffset + 2,
          pal,
          theme,
          style,
          pDetails,
          bloom: b,
        });

        // Back-Right Inner Petal
        this._renderPetal(ctx, {
          x: cupW * (0.15 + b * 0.08),
          y: -cupH * 0.02,
          angle: innerSpread * 1.03,
          L: cupH * (0.96 + b * 0.035) * pInner,
          wLeft: cupW * 0.76 * (0.5 + 0.5 * pInner),
          wRight: cupW * 0.84 * (0.5 + 0.5 * pInner),
          baseW: cupW * 0.22,
          bellyY: cupH * 0.44 * pInner,
          tipX: -innerTipIn * pInner,
          tipSharpness: 0.28,
          role: 'innerRight',
          shade: 0.92 * spec.brightness,
          seed: spec.seedOffset + 3,
          pal,
          theme,
          style,
          pDetails,
          bloom: b,
        });
      }

      // --- LAYER 2: Botanical Heart (Inner Chalice Warmth + 6 Stamens + 3-Lobed Pistil) ---
      if (pCore > 0.02) {
        this._drawTulipHeart(ctx, cupW, cupH, b, pCore, pal, theme, style);
      }

      // --- LAYER 3: Sculpted Side Outer Tepals (Defining the Iconic Tulip Chalice Silhouette) ---
      if (pSide > 0.01) {
        const sideAngle = 0.12 + b * 0.36;
        const sideTipCurve = cupW * (0.36 - b * 0.48);

        // Front-Left Side Outer Tepal
        this._renderPetal(ctx, {
          x: -cupW * (0.19 + b * 0.07),
          y: 0,
          angle: -sideAngle,
          L: cupH * (0.95 + b * 0.02) * pSide,
          wLeft: cupW * 0.92 * (0.5 + 0.5 * pSide),
          wRight: cupW * 0.76 * (0.5 + 0.5 * pSide),
          baseW: cupW * 0.24,
          bellyY: cupH * 0.41 * pSide,
          tipX: sideTipCurve * pSide,
          tipSharpness: 0.46,
          role: 'sideLeft',
          shade: 0.93 * spec.brightness,
          seed: spec.seedOffset + 4,
          pal,
          theme,
          style,
          pDetails,
          bloom: b,
          castShadow: true,
        });

        // Front-Right Side Outer Tepal (Sunlit Hero Side)
        this._renderPetal(ctx, {
          x: cupW * (0.19 + b * 0.07),
          y: 0,
          angle: sideAngle * 0.97,
          L: cupH * (0.94 + b * 0.02) * pSide,
          wLeft: cupW * 0.76 * (0.5 + 0.5 * pSide),
          wRight: cupW * 0.92 * (0.5 + 0.5 * pSide),
          baseW: cupW * 0.24,
          bellyY: cupH * 0.41 * pSide,
          tipX: -sideTipCurve * 0.96 * pSide,
          tipSharpness: 0.44,
          role: 'sideRight',
          shade: 1.03 * spec.brightness,
          seed: spec.seedOffset + 5,
          pal,
          theme,
          style,
          pDetails,
          bloom: b,
          castShadow: true,
        });
      }

      // --- LAYER 4: Front Center Hero Petal ---
      if (pFront > 0.01) {
        // Foreshortens gently as bloom opens forward, letting the glowing core & inner petals peek above!
        const frontL = cupH * (0.90 - b * 0.095) * pFront;
        const frontW = cupW * (0.94 + b * 0.08) * (0.52 + 0.48 * pFront);
        this._renderPetal(ctx, {
          x: 0,
          y: cupH * 0.016,
          angle: 0.008,
          L: frontL,
          wLeft: frontW,
          wRight: frontW,
          baseW: cupW * 0.26,
          bellyY: frontL * 0.42,
          tipX: 0,
          tipSharpness: 0.22,
          role: 'front',
          shade: 1.0 * spec.brightness,
          seed: spec.seedOffset + 6,
          pal,
          theme,
          style,
          pDetails,
          bloom: b,
          castShadow: true,
          heroDew: isHero && spec.hasDew && this.config.dewDrops,
        });
      }

      // Soft ambient highlight aura in Luminous mode
      if (style === 'luminous' && unfurl > 0.2) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const aura = ctx.createRadialGradient(0, -cupH * 0.52, cupW * 0.1, 0, -cupH * 0.52, cupH * 0.85);
        aura.addColorStop(0, P.rgba(pal.tip, 0.16 * unfurl));
        aura.addColorStop(0.5, P.rgba(pal.glowHex, 0.09 * unfurl));
        aura.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(0, -cupH * 0.52, cupH * 0.85, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      ctx.restore();
    }

    _drawTulipHeart(ctx, cupW, cupH, bloom, progress, pal, theme, style) {
      ctx.save();
      const emerge = clamp((bloom - 0.15) / 0.85, 0, 1);
      const coreH = cupH * (0.48 + emerge * 0.26) * progress;

      // Deep velvety nectar cup glow inside the chalice
      if (style !== 'ink') {
        const innerAura = ctx.createRadialGradient(0, -cupH * 0.38, 2, 0, -cupH * 0.38, cupW * 1.1);
        innerAura.addColorStop(0, P.rgba(pal.innerGlow, (0.28 + emerge * 0.22) * progress));
        innerAura.addColorStop(0.55, P.rgba(pal.innerDeep, 0.28 * progress));
        innerAura.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = innerAura;
        ctx.beginPath();
        ctx.arc(0, -cupH * 0.38, cupW * 1.1, 0, Math.PI * 2);
        ctx.fill();
      }

      // Central 3-Lobed Pistil (Ovary column + sculptural tri-lobed stigma)
      const pistilH = coreH * 0.82;
      const pistilW = cupW * 0.095;
      if (style === 'ink') {
        const ink = theme === 'parchment' ? 'rgba(42, 32, 26, 0.82)' : 'rgba(235, 224, 200, 0.8)';
        ctx.strokeStyle = ink;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(-pistilW * 0.6, -cupH * 0.08);
        ctx.lineTo(-pistilW * 0.42, -pistilH);
        ctx.lineTo(pistilW * 0.42, -pistilH);
        ctx.lineTo(pistilW * 0.6, -cupH * 0.08);
        ctx.stroke();
      } else {
        const pg = ctx.createLinearGradient(-pistilW, 0, pistilW, -pistilH);
        pg.addColorStop(0, P.rgba(pal.innerDeep, 0.9));
        pg.addColorStop(0.45, P.rgbCss(pal.pistil));
        pg.addColorStop(1, '#f4f7d7');
        ctx.fillStyle = pg;
        ctx.beginPath();
        ctx.moveTo(-pistilW * 0.72, -cupH * 0.06);
        ctx.quadraticCurveTo(-pistilW * 0.5, -pistilH * 0.55, -pistilW * 0.48, -pistilH);
        ctx.lineTo(pistilW * 0.48, -pistilH);
        ctx.quadraticCurveTo(pistilW * 0.5, -pistilH * 0.55, pistilW * 0.72, -cupH * 0.06);
        ctx.closePath();
        ctx.fill();

        // 3-lobed crown stigma
        for (const ox of [-0.65, 0, 0.65]) {
          ctx.beginPath();
          ctx.ellipse(
            ox * pistilW,
            -pistilH - pistilW * 0.22,
            pistilW * 0.52,
            pistilW * 0.38,
            ox * 0.3,
            0,
            Math.PI * 2
          );
          ctx.fillStyle = ox === 0 ? '#f8fad9' : P.rgbCss(pal.pistil);
          ctx.fill();
        }
      }

      // 6 Graceful Curved Stamens with Velvety Pollen-Dusted Anthers
      const stamenConfigs = [
        { spread: -0.95, h: 0.88, curve: -0.35 },
        { spread: -0.58, h: 0.97, curve: -0.2 },
        { spread: -0.2, h: 1.04, curve: -0.06 },
        { spread: 0.22, h: 1.02, curve: 0.08 },
        { spread: 0.6, h: 0.95, curve: 0.22 },
        { spread: 0.94, h: 0.86, curve: 0.36 },
      ];

      stamenConfigs.forEach((st, idx) => {
        const sSpread = st.spread * cupW * (0.28 + emerge * 0.46);
        const sTopY = -coreH * st.h * (0.88 + emerge * 0.14);
        const ctrlX = sSpread * 0.45 + st.curve * cupW * 0.2;
        const ctrlY = sTopY * 0.56;

        // Filament
        ctx.beginPath();
        ctx.moveTo(st.spread * cupW * 0.08, -cupH * 0.07);
        ctx.quadraticCurveTo(ctrlX, ctrlY, sSpread, sTopY);
        if (style === 'ink') {
          ctx.strokeStyle = theme === 'parchment' ? 'rgba(42, 32, 26, 0.78)' : 'rgba(235, 224, 200, 0.76)';
          ctx.lineWidth = 1.05;
        } else {
          ctx.strokeStyle = P.rgba(pal.pistil, 0.82);
          ctx.lineWidth = Math.max(1.2, cupW * 0.028);
        }
        ctx.lineCap = 'round';
        ctx.stroke();

        // Elongated Velvety Anther
        const antherLen = cupH * (0.125 + emerge * 0.03) * progress;
        const antherW = cupW * 0.056;
        const tilt = Math.atan2(sSpread - ctrlX, -(sTopY - ctrlY)) * 0.65;

        ctx.save();
        ctx.translate(sSpread, sTopY - antherLen * 0.35);
        ctx.rotate(tilt);

        ctx.beginPath();
        ctx.ellipse(0, 0, antherW, antherLen * 0.56, 0, 0, Math.PI * 2);
        if (style === 'ink') {
          ctx.fillStyle = theme === 'parchment' ? 'rgba(42, 32, 26, 0.85)' : 'rgba(235, 224, 200, 0.85)';
          ctx.fill();
        } else {
          const ag = ctx.createLinearGradient(-antherW, 0, antherW, 0);
          ag.addColorStop(0, P.rgbCss(pal.anther));
          ag.addColorStop(0.55, P.rgbCss(pal.anther));
          ag.addColorStop(1, P.rgbCss(pal.pollen));
          ctx.fillStyle = ag;
          ctx.fill();

          // Luminous golden pollen grains dusted on anther ridge
          ctx.fillStyle = P.rgba(pal.pollen, 0.88);
          for (let g = 0; g < 5; g++) {
            const gx = (seeded(idx * 17 + g) - 0.35) * antherW * 1.1;
            const gy = (seeded(idx * 31 + g * 3) - 0.5) * antherLen * 0.75;
            ctx.beginPath();
            ctx.arc(gx, gy, Math.max(0.8, antherW * 0.22), 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();
      });

      ctx.restore();
    }

    _renderPetal(ctx, cfg) {
      const {
        x,
        y,
        angle,
        L,
        wLeft,
        wRight,
        baseW,
        bellyY,
        tipX,
        tipSharpness,
        role,
        shade,
        seed,
        pal,
        theme,
        style,
        pDetails,
        castShadow,
        heroDew,
      } = cfg;

      if (L < 3) return;

      const geom = { L, wLeft, wRight, baseW, bellyY, tipX, tipSharpness };

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);

      if (style === 'ink') {
        this._paintPetalInk(ctx, geom, pal, theme, role, shade, seed, pDetails);
      } else if (style === 'luminous') {
        this._paintPetalLuminous(ctx, geom, pal, role, shade, seed, pDetails);
      } else {
        this._paintPetalRealistic(ctx, geom, pal, theme, role, shade, seed, pDetails, castShadow);
      }

      // Morning dew drops glistening on the hero front petal
      if (heroDew && pDetails > 0.08 && style !== 'ink') {
        const dropEase = easeOutCubic(pDetails);
        this._drawDewDrop(ctx, wRight * 0.42, -L * 0.58, L * 0.028 * dropEase, 0.15, theme);
        this._drawDewDrop(ctx, wRight * 0.24, -L * 0.71, L * 0.014 * dropEase, -0.1, theme);
        this._drawDewDrop(ctx, -wLeft * 0.38, -L * 0.46, L * 0.017 * dropEase, 0.2, theme);
      }

      ctx.restore();
    }

    _paintPetalRealistic(ctx, geom, pal, theme, role, shade, seed, pDetails, castShadow) {
      const { L, wLeft, wRight, baseW, bellyY, tipX } = geom;

      // 1. Soft Ambient Occlusion Contact Shadow onto lower petals
      if (castShadow) {
        ctx.save();
        this._tracePetalPath(ctx, geom);
        ctx.shadowColor =
          theme === 'parchment'
            ? P.rgba(pal.innerDeep, 0.26)
            : P.rgba(pal.innerDeep, 0.62);
        ctx.shadowBlur = Math.max(8, L * 0.095);
        ctx.shadowOffsetX = role === 'sideRight' ? -L * 0.025 : role === 'sideLeft' ? L * 0.025 : 0;
        ctx.shadowOffsetY = L * 0.02;
        ctx.fillStyle = P.rgbCss(pal.base);
        ctx.fill();
        ctx.restore();
      }

      // 2. Multi-Stop Longitudinal Botanical Pigment Gradient
      ctx.save();
      this._tracePetalPath(ctx, geom);
      const mainGrad = ctx.createLinearGradient(0, 4, tipX, -L);
      mainGrad.addColorStop(0.0, P.rgbCss(pal.base));
      mainGrad.addColorStop(0.14, P.rgbCss(pal.lower));
      mainGrad.addColorStop(0.48, P.rgbCss(pal.mid));
      mainGrad.addColorStop(0.79, P.rgbCss(pal.upper));
      mainGrad.addColorStop(0.95, P.rgbCss(pal.tip));
      mainGrad.addColorStop(1.0, P.rgbCss(pal.rim));
      ctx.fillStyle = mainGrad;
      ctx.fill();

      // Clip interior painterly layers strictly inside petal contour
      ctx.clip();

      // 3. Rembrandt / Broken-Tulip Organic Feathered Flame Pattern
      if (pal.flameStrength > 0.06) {
        this._paintPetalFlames(ctx, geom, pal, seed, pDetails);
      }

      // 4. Sculptural 3D Cupped Volume Shading (Directional Studio Lighting from Upper-Right)
      const isBack = role === 'back' || role === 'innerLeft' || role === 'innerRight';
      if (isBack) {
        // Warm internal chalice bounce glow near upper inner walls + deep velvet cup shadow below
        const cupGrad = ctx.createLinearGradient(0, 0, 0, -L);
        cupGrad.addColorStop(0, P.rgba(pal.innerDeep, 0.62));
        cupGrad.addColorStop(0.45, P.rgba(pal.innerDeep, 0.22));
        cupGrad.addColorStop(0.82, P.rgba(pal.innerGlow, 0.14));
        cupGrad.addColorStop(1, P.rgba(pal.rim, 0.18));
        ctx.fillStyle = cupGrad;
        ctx.fillRect(-wLeft * 1.4, -L * 1.1, (wLeft + wRight) * 1.4, L * 1.25);
      } else {
        // Convex outer petal curvature: shadowed left cheek -> silky sunlit ridge -> subtle right wrap
        const latGrad = ctx.createLinearGradient(-wLeft, -L * 0.45, wRight, -L * 0.55);
        if (role === 'sideLeft') {
          latGrad.addColorStop(0, P.rgba(pal.rim, 0.16));
          latGrad.addColorStop(0.32, 'rgba(0,0,0,0)');
          latGrad.addColorStop(0.72, P.rgba(pal.innerDeep, 0.24));
          latGrad.addColorStop(1, P.rgba(pal.innerDeep, 0.44));
        } else if (role === 'sideRight') {
          latGrad.addColorStop(0, P.rgba(pal.innerDeep, 0.38));
          latGrad.addColorStop(0.38, 'rgba(0,0,0,0)');
          latGrad.addColorStop(0.75, P.rgba(pal.rim, 0.2));
          latGrad.addColorStop(1, P.rgba(pal.rim, 0.28));
        } else {
          // Front hero petal: lush central convex highlight with softly shaded curving flanks
          latGrad.addColorStop(0, P.rgba(pal.innerDeep, 0.34));
          latGrad.addColorStop(0.26, P.rgba(pal.innerDeep, 0.06));
          latGrad.addColorStop(0.62, P.rgba(pal.rim, 0.22));
          latGrad.addColorStop(0.86, P.rgba(pal.rim, 0.06));
          latGrad.addColorStop(1, P.rgba(pal.innerDeep, 0.2));
        }
        ctx.fillStyle = latGrad;
        ctx.fillRect(-wLeft * 1.35, -L * 1.1, (wLeft + wRight) * 1.35, L * 1.25);

        // Pearlescent silky specular bloom on the convex shoulder
        const specX = role === 'sideLeft' ? -wLeft * 0.28 : wRight * 0.26;
        const specY = -L * 0.56;
        const specR = Math.max(wLeft, wRight) * 0.92;
        const specGrad = ctx.createRadialGradient(specX, specY, 2, specX, specY, specR);
        specGrad.addColorStop(0, P.rgba(pal.rim, 0.24 * Math.min(1.1, shade)));
        specGrad.addColorStop(0.5, P.rgba(pal.tip, 0.08));
        specGrad.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = specGrad;
        ctx.fillRect(-wLeft * 1.3, -L * 1.1, (wLeft + wRight) * 1.3, L * 1.2);
      }

      // Subtle central dorsal keel / botanical midrib fold
      const keelGrad = ctx.createLinearGradient(-wLeft * 0.14, 0, wRight * 0.14, 0);
      keelGrad.addColorStop(0, 'rgba(0,0,0,0)');
      keelGrad.addColorStop(0.45, P.rgba(pal.innerDeep, 0.13));
      keelGrad.addColorStop(0.58, P.rgba(pal.rim, 0.14));
      keelGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = keelGrad;
      ctx.fillRect(-wLeft * 0.2, -L, (wLeft + wRight) * 0.2, L);

      // 5. Delicate Converging Silky Botanical Venation
      const veinAlpha = 0.4 + 0.6 * pDetails;
      const veinCount = 19;
      for (let i = 0; i < veinCount; i++) {
        const u = (i / (veinCount - 1)) * 2 - 1; // -1..1
        const uCurve = u * 0.92;
        const wSide = uCurve < 0 ? wLeft : wRight;
        const startX = uCurve * baseW * 0.72;
        const midX = uCurve * wSide * 0.88;
        const endX = tipX + uCurve * wSide * 0.14;

        ctx.beginPath();
        ctx.moveTo(startX, 2);
        ctx.bezierCurveTo(
          midX * 0.86,
          -bellyY * 0.55,
          midX * 1.02,
          -L * 0.68,
          endX,
          -L * (0.95 - Math.abs(uCurve) * 0.06)
        );
        const isLightVein = i % 2 === 0;
        ctx.strokeStyle = isLightVein
          ? P.rgba(pal.veinLight, 0.11 * veinAlpha)
          : P.rgba(pal.veinDark, 0.1 * veinAlpha);
        ctx.lineWidth = Math.abs(u) < 0.08 ? 1.15 : 0.72;
        ctx.stroke();
      }

      // Overall depth dimming for background petals / rear bouquet tulips
      if (shade < 0.99) {
        ctx.fillStyle = P.rgba(pal.innerDeep, clamp((1 - shade) * 0.68, 0, 0.45));
        ctx.fillRect(-wLeft * 1.4, -L * 1.15, (wLeft + wRight) * 1.4, L * 1.3);
      }

      ctx.restore();

      // 6. Luminous Subsurface Rim Light (Backlit Translucent Petal Margin!)
      ctx.save();
      this._tracePetalPath(ctx, geom);
      const rimGrad = ctx.createLinearGradient(0, -L * 0.2, tipX, -L);
      rimGrad.addColorStop(0, 'rgba(255,255,255,0)');
      rimGrad.addColorStop(0.42, P.rgba(pal.tip, 0.22 * (0.5 + 0.5 * pDetails)));
      rimGrad.addColorStop(0.84, P.rgba(pal.rim, 0.56 * (0.45 + 0.55 * pDetails)));
      rimGrad.addColorStop(1, P.rgba(pal.rim, 0.78 * (0.45 + 0.55 * pDetails)));
      ctx.strokeStyle = rimGrad;
      ctx.lineWidth = role === 'front' ? 1.65 : 1.25;
      ctx.stroke();
      ctx.restore();
    }

    // Feathered painterly flames (makes 'Rembrandt Flame' iconic and gives velvet richness to others!)
    _paintPetalFlames(ctx, geom, pal, seed, pDetails) {
      const { L, wLeft, wRight, baseW, bellyY, tipX } = geom;
      const strength = pal.flameStrength * (0.5 + 0.5 * pDetails);
      const numFlames = strength > 0.6 ? 22 : 12;

      ctx.save();
      // Central feathered plume rising from the basal blotch
      for (let i = 0; i < numFlames; i++) {
        const frac = (i / (numFlames - 1)) * 2 - 1; // -1..1
        const jitter = (seeded(seed * 19 + i * 7.3) - 0.5) * 0.14;
        const u = clamp(frac * 0.84 + jitter, -0.92, 0.92);
        const wSide = u < 0 ? wLeft : wRight;

        // Longer bold central flames, shorter delicate feathered edge flames
        const reach = (0.52 + (1 - Math.abs(u) * 0.58) * 0.44 + seeded(seed * 31 + i) * 0.14) * L;
        const startY = -L * (0.04 + Math.abs(u) * 0.12);
        const startX = u * baseW * 0.65;
        const midX = u * wSide * (0.68 + seeded(seed + i * 5) * 0.24);
        const endX = tipX * (reach / L) + u * wSide * (0.42 + (1 - reach / L) * 0.45);
        const width = (wLeft + wRight) * (0.022 + (1 - Math.abs(u)) * 0.032) * (0.7 + seeded(seed * 7 + i) * 0.6);

        const fg = ctx.createLinearGradient(startX, startY, endX, -reach);
        fg.addColorStop(0, P.rgba(pal.flameColor, 0.68 * strength));
        fg.addColorStop(0.58, P.rgba(pal.flameTip, 0.55 * strength));
        fg.addColorStop(1, P.rgba(pal.flameTip, 0));

        ctx.beginPath();
        ctx.moveTo(startX - width * 0.4, startY);
        ctx.quadraticCurveTo(midX - width * 0.5, -bellyY * (reach / L), endX, -reach);
        ctx.quadraticCurveTo(midX + width * 0.5, -bellyY * (reach / L), startX + width * 0.4, startY);
        ctx.closePath();
        ctx.fillStyle = fg;
        ctx.fill();
      }

      // Authentic Dutch Semper Augustus silky longitudinal feathered plumes (flowing organically along petal veins!)
      if (strength > 0.6) {
        for (let i = 0; i < 18; i++) {
          const frac = (i / 17) * 2 - 1;
          const u = clamp(frac * 0.88 + (seeded(seed * 29 + i * 5.7) - 0.5) * 0.1, -0.94, 0.94);
          const wSide = u < 0 ? wLeft : wRight;
          // Painterly feathered brush strokes concentrated organically along the mid-upper curves
          const startFrac = 0.24 + seeded(seed * 13 + i * 3) * 0.34;
          const endFrac = clamp(startFrac + 0.26 + seeded(seed * 41 + i * 7) * 0.36, 0.42, 0.97);
          const yStart = -L * startFrac;
          const yEnd = -L * endFrac;
          const yMid = (yStart + yEnd) * 0.5;

          const xAt = (f) => {
            const bulge = Math.sin(f * Math.PI * 0.94);
            return tipX * Math.pow(f, 1.8) + u * wSide * (0.28 + bulge * 0.66);
          };

          const x0 = xAt(startFrac);
          const xm = xAt((startFrac + endFrac) * 0.5);
          const x1 = xAt(endFrac);
          const strokeW = (wLeft + wRight) * (0.014 + seeded(seed * 53 + i) * 0.022);

          const plumeGrad = ctx.createLinearGradient(x0, yStart, x1, yEnd);
          plumeGrad.addColorStop(0, P.rgba(pal.flameColor, 0));
          plumeGrad.addColorStop(0.28, P.rgba(pal.flameColor, 0.58 * strength));
          plumeGrad.addColorStop(0.75, P.rgba(pal.flameTip, 0.44 * strength));
          plumeGrad.addColorStop(1, P.rgba(pal.flameTip, 0));

          ctx.beginPath();
          ctx.moveTo(x0, yStart);
          ctx.quadraticCurveTo(xm - strokeW * 0.65, yMid, x1, yEnd);
          ctx.quadraticCurveTo(xm + strokeW * 0.65, yMid, x0, yStart);
          ctx.closePath();
          ctx.fillStyle = plumeGrad;
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // Mode 2: Archival Copperplate Botanical Engraving & Ink
    _paintPetalInk(ctx, geom, pal, theme, role, shade, seed, pDetails) {
      const { L, wLeft, wRight, baseW, bellyY, tipX } = geom;
      const isDark = theme !== 'parchment';
      const inkMain = isDark ? 'rgba(238, 228, 206, 0.88)' : 'rgba(38, 30, 24, 0.88)';
      const inkSoft = isDark ? 'rgba(238, 228, 206, 0.32)' : 'rgba(38, 30, 24, 0.32)';
      const paperBg = isDark ? '#0e121a' : '#f7f1e4';

      ctx.save();
      this._tracePetalPath(ctx, geom);
      // Opaque subtle parchment/dark body so overlapping petals cleanly occlude rear ones
      ctx.fillStyle = paperBg;
      ctx.fill();

      // Delicate archival watercolor wash hint tinted by selected cultivar
      const wash = ctx.createLinearGradient(0, 0, tipX, -L);
      wash.addColorStop(0, P.rgba(pal.lower, isDark ? 0.24 : 0.2));
      wash.addColorStop(0.6, P.rgba(pal.mid, isDark ? 0.12 : 0.11));
      wash.addColorStop(1, P.rgba(pal.tip, 0.04));
      ctx.fillStyle = wash;
      ctx.fill();

      // Fine curved botanical copperplate engraving strokes inside clipped petal
      ctx.save();
      ctx.clip();

      // Primary longitudinal contour shading strokes (denser on base & shaded flank)
      const lines = 22;
      for (let i = 0; i < lines; i++) {
        const u = (i / (lines - 1)) * 2 - 1;
        const wSide = u < 0 ? wLeft : wRight;
        const isShadedSide = role === 'sideRight' ? u < 0.15 : role === 'front' ? Math.abs(u) > 0.35 : true;
        const reach = isShadedSide ? 0.55 + (1 - Math.abs(u) * 0.35) * 0.42 : 0.34 + seeded(seed + i) * 0.18;

        ctx.beginPath();
        ctx.moveTo(u * baseW * 0.72, 2);
        ctx.bezierCurveTo(
          u * wSide * 0.82,
          -bellyY * 0.55,
          u * wSide * 0.96,
          -L * 0.65 * reach,
          tipX * reach + u * wSide * (0.28 + (1 - reach) * 0.5),
          -L * reach
        );
        ctx.strokeStyle = inkSoft;
        ctx.lineWidth = isShadedSide ? 0.72 : 0.48;
        ctx.stroke();
      }

      // Cross-hatching at the dark basal shadow of the petal
      const hatchCount = 12;
      ctx.strokeStyle = isDark ? 'rgba(238, 228, 206, 0.26)' : 'rgba(38, 30, 24, 0.26)';
      ctx.lineWidth = 0.55;
      for (let h = 0; h < hatchCount; h++) {
        const hy = -(h / hatchCount) * L * 0.34;
        ctx.beginPath();
        ctx.moveTo(-wLeft * 0.75, hy + 8);
        ctx.quadraticCurveTo(0, hy - 5, wRight * 0.75, hy + 8);
        ctx.stroke();
      }

      ctx.restore();

      // Crisp calligraphic ink perimeter
      this._tracePetalPath(ctx, geom);
      ctx.strokeStyle = inkMain;
      ctx.lineWidth = role === 'front' ? 1.75 : 1.3;
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();
    }

    // Mode 3: Ethereal Luminous Glass / Translucent Crystal Silk
    _paintPetalLuminous(ctx, geom, pal, role, shade, seed, pDetails) {
      const { L, wLeft, wRight, baseW, bellyY, tipX } = geom;

      ctx.save();
      this._tracePetalPath(ctx, geom);

      // Translucent crystalline stained-silk fill
      const glassGrad = ctx.createLinearGradient(0, 0, tipX, -L);
      glassGrad.addColorStop(0.0, P.rgba(pal.base, 0.76));
      glassGrad.addColorStop(0.28, P.rgba(pal.mid, 0.48));
      glassGrad.addColorStop(0.75, P.rgba(pal.upper, 0.42));
      glassGrad.addColorStop(1.0, P.rgba(pal.rim, 0.72));
      ctx.fillStyle = glassGrad;
      ctx.fill();

      ctx.save();
      ctx.clip();
      ctx.globalCompositeOperation = 'lighter';

      // Glowing bioluminescent vein filaments
      const veins = 15;
      for (let i = 0; i < veins; i++) {
        const u = (i / (veins - 1)) * 2 - 1;
        const wSide = u < 0 ? wLeft : wRight;
        ctx.beginPath();
        ctx.moveTo(u * baseW * 0.65, 2);
        ctx.bezierCurveTo(
          u * wSide * 0.85,
          -bellyY * 0.55,
          u * wSide * 1.0,
          -L * 0.68,
          tipX + u * wSide * 0.14,
          -L * 0.96
        );
        ctx.strokeStyle = P.rgba(pal.tip, (0.12 + (1 - Math.abs(u)) * 0.18) * (0.4 + 0.6 * pDetails));
        ctx.lineWidth = Math.abs(u) < 0.08 ? 1.5 : 0.85;
        ctx.stroke();
      }

      // Inner crystal caustic shimmer
      const caustic = ctx.createRadialGradient(wRight * 0.2, -L * 0.65, 2, 0, -L * 0.55, Math.max(wLeft, wRight) * 1.2);
      caustic.addColorStop(0, P.rgba(pal.rim, 0.34));
      caustic.addColorStop(0.6, P.rgba(pal.glowHex, 0.14));
      caustic.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = caustic;
      ctx.fillRect(-wLeft * 1.4, -L * 1.1, (wLeft + wRight) * 1.4, L * 1.2);

      ctx.restore();

      // Radiant neon-silk perimeter glow
      this._tracePetalPath(ctx, geom);
      ctx.shadowColor = P.rgba(pal.glowHex, 0.85);
      ctx.shadowBlur = 14;
      ctx.strokeStyle = P.rgba(pal.rim, 0.82);
      ctx.lineWidth = role === 'front' ? 1.8 : 1.25;
      ctx.stroke();

      ctx.restore();
    }

    // Photorealistic Refractive Dew Drop
    _drawDewDrop(ctx, x, y, r, angle, theme) {
      if (r < 1.2) return;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);

      // 1. Tiny soft cast shadow beneath droplet
      ctx.fillStyle = theme === 'parchment' ? 'rgba(30, 18, 22, 0.24)' : 'rgba(0, 0, 0, 0.42)';
      ctx.beginPath();
      ctx.ellipse(-r * 0.28, r * 0.42, r * 0.95, r * 0.72, 0, 0, Math.PI * 2);
      ctx.fill();

      // 2. Convex refractive lens body (dark upper edge -> luminous focused crescent at bottom)
      const bodyGrad = ctx.createRadialGradient(-r * 0.15, r * 0.45, r * 0.08, 0, 0, r * 1.15);
      bodyGrad.addColorStop(0, 'rgba(255, 255, 255, 0.88)');
      bodyGrad.addColorStop(0.38, 'rgba(255, 255, 255, 0.24)');
      bodyGrad.addColorStop(0.75, 'rgba(255, 255, 255, 0.05)');
      bodyGrad.addColorStop(1, 'rgba(15, 10, 18, 0.36)');
      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.88, r * 1.12, 0, 0, Math.PI * 2);
      ctx.fill();

      // Thin crisp surface-tension rim
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.lineWidth = 0.65;
      ctx.stroke();

      // 3. Sharp sunlit primary specular glint dot (upper-right)
      ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
      ctx.beginPath();
      ctx.ellipse(r * 0.3, -r * 0.42, r * 0.28, r * 0.19, -0.5, 0, Math.PI * 2);
      ctx.fill();

      // 4. Tiny secondary micro reflection dot
      ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
      ctx.beginPath();
      ctx.arc(-r * 0.22, r * 0.48, r * 0.11, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    _drawMotes(ctx, w, h, pal, theme, style, intensity) {
      ctx.save();
      if (theme === 'dark') {
        ctx.globalCompositeOperation = 'lighter';
      }
      for (let i = 0; i < this.motes.length; i++) {
        const m = this.motes[i];
        const px = m.x * w;
        const py = m.y * h;
        const pulse = 0.55 + 0.45 * Math.sin(this.time * 1.8 + m.phase);
        const alpha = m.alpha * pulse * intensity * (theme === 'parchment' ? 0.55 : style === 'luminous' ? 1.15 : 0.78);
        const color =
          theme === 'parchment'
            ? m.warmth > 0.5
              ? P.rgba(pal.upper, alpha * 0.6)
              : `rgba(176, 138, 72, ${alpha * 0.55})`
            : m.warmth > 0.45
              ? P.rgba(pal.rim, alpha)
              : P.rgba(pal.pollen, alpha);

        const r = m.r * (style === 'luminous' ? 1.35 : 1.0);
        const g = ctx.createRadialGradient(px, py, 0, px, py, r * 3.2);
        g.addColorStop(0, color);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(px, py, r * 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _drawBursts(ctx, pal, theme) {
      ctx.save();
      if (theme === 'dark') ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < this.bursts.length; i++) {
        const b = this.bursts[i];
        const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r * 3.5);
        g.addColorStop(0, P.rgba(pal.rim, b.life * 0.9));
        g.addColorStop(0.5, P.rgba(pal.pollen, b.life * 0.45));
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r * 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _drawExportCaption(ctx, w, h, pal, theme) {
      ctx.save();
      const pad = Math.min(w, h) * 0.048;
      ctx.textAlign = 'right';
      ctx.fillStyle = theme === 'parchment' ? 'rgba(54, 44, 34, 0.78)' : 'rgba(242, 234, 222, 0.78)';
      ctx.font = `600 ${Math.round(h * 0.026)}px "Amiri", Georgia, serif`;
      ctx.fillText(`توليب • ${pal.nameAr}`, w - pad, h - pad - h * 0.026);

      ctx.fillStyle = theme === 'parchment' ? 'rgba(92, 76, 58, 0.62)' : 'rgba(210, 198, 180, 0.55)';
      ctx.font = `italic ${Math.round(h * 0.017)}px "Amiri", Georgia, serif`;
      ctx.fillText(pal.botanical, w - pad, h - pad);
      ctx.restore();
    }

    exportPNG() {
      const exportW = 1800;
      const exportH = 2250; // Classic museum 4:5 botanical print aspect ratio
      const off = document.createElement('canvas');
      off.width = exportW;
      off.height = exportH;
      const octx = off.getContext('2d', { alpha: false });
      this.render(octx, exportW, exportH, 1, { export: true });
      return off.toDataURL('image/png');
    }
  }

  Studio.TulipEngine = TulipEngine;
})(window);
