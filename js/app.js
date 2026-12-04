(function (global) {
  'use strict';

  const Studio = global.TulipStudio;
  const P = Studio.Palettes;

  document.addEventListener('DOMContentLoaded', () => {
    const canvas = document.getElementById('tulipCanvas');
    const engine = new Studio.TulipEngine(canvas);

    // Expose engine for debugging / inspection if needed
    Studio.engine = engine;

    // DOM References
    const body = document.body;
    const studioPanel = document.getElementById('studioPanel');
    const swatchGrid = document.getElementById('swatchGrid');
    const cultivarLatin = document.getElementById('cultivarLatin');
    const cultivarNameBadge = document.getElementById('cultivarNameBadge');
    const phasePill = document.getElementById('phasePill');
    const phaseText = document.getElementById('phaseText');
    const phaseBarFill = document.getElementById('phaseBarFill');
    const toast = document.getElementById('toast');

    const btnReplay = document.getElementById('btnReplay');
    const btnExport = document.getElementById('btnExport');
    const btnGallery = document.getElementById('btnGallery');
    const btnExitGallery = document.getElementById('btnExitGallery');
    const btnTogglePanel = document.getElementById('btnTogglePanel');
    const btnClosePanel = document.getElementById('btnClosePanel');

    const styleSegment = document.getElementById('styleSegment');
    const arrangementSegment = document.getElementById('arrangementSegment');
    const themeSegment = document.getElementById('themeSegment');

    const sliderBloom = document.getElementById('sliderBloom');
    const valBloom = document.getElementById('valBloom');
    const sliderWind = document.getElementById('sliderWind');
    const valWind = document.getElementById('valWind');

    const toggleDew = document.getElementById('toggleDew');
    const toggleGuides = document.getElementById('toggleGuides');
    const toggleMotes = document.getElementById('toggleMotes');

    // UI State
    let isPanelOpen = global.innerWidth > 860;
    let isGalleryMode = false;
    let preferredTheme = 'dark';
    let toastTimer = null;

    // Short concise labels for the 5 cultivar swatches
    const SHORT_NAMES = {
      crimson: 'قرمزي',
      rembrandt: 'رامبرانت',
      golden: 'ذهبي',
      twilight: 'شفق',
      blush: 'فجر',
    };

    function showToast(msg) {
      toast.textContent = msg;
      toast.classList.add('is-visible');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        toast.classList.remove('is-visible');
      }, 2800);
    }

    function applyAccentFromCultivar(id) {
      const c = P.CULTIVARS[id];
      if (!c) return;
      const root = document.documentElement;
      const hex = c.uiAccent || c.swatch[1];
      const accentRgb = P.hexToRgb(hex);
      const glow = P.rgba(accentRgb, 0.36);
      const soft = P.rgba(accentRgb, 0.16);
      root.style.setProperty('--accent', hex);
      root.style.setProperty('--accent-glow', glow);
      root.style.setProperty('--accent-soft', soft);

      cultivarLatin.textContent = c.botanical;
      cultivarNameBadge.textContent = c.nameAr;
    }

    function syncBodyTheme() {
      const effectiveTheme = engine.config.style === 'luminous' ? 'dark' : preferredTheme;
      body.dataset.theme = effectiveTheme;
      engine.setConfig({ theme: effectiveTheme });

      // Update theme segmented active button visual
      themeSegment.querySelectorAll('.seg-btn').forEach((btn) => {
        const active = btn.dataset.theme === effectiveTheme;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', String(active));
      });
    }

    function syncStageOpticalCenter() {
      const wide = global.innerWidth > 960;
      const shift = wide && isPanelOpen && !isGalleryMode ? 128 : 0;
      engine.setConfig({ stageShiftX: shift });
    }

    function syncPanelVisibility() {
      studioPanel.classList.toggle('is-collapsed', !isPanelOpen);
      btnTogglePanel.classList.toggle('is-active', isPanelOpen);
      btnTogglePanel.setAttribute('aria-expanded', String(isPanelOpen));
      syncStageOpticalCenter();
    }

    function setGalleryMode(enabled) {
      isGalleryMode = enabled;
      body.classList.toggle('gallery-mode', enabled);
      syncStageOpticalCenter();
    }

    // 1. Build Cultivar Swatch Buttons
    function buildSwatches() {
      swatchGrid.innerHTML = '';
      P.CULTIVAR_ORDER.forEach((id) => {
        const c = P.CULTIVARS[id];
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'swatch-btn' + (id === engine.config.cultivar ? ' is-active' : '');
        btn.dataset.cultivar = id;
        btn.title = `${c.nameAr} — ${c.botanical}`;
        btn.setAttribute('role', 'radio');
        btn.setAttribute('aria-checked', String(id === engine.config.cultivar));

        const orb = document.createElement('span');
        orb.className = 'swatch-orb';
        orb.style.background = `radial-gradient(circle at 32% 28%, ${c.swatch[2]}, ${c.swatch[1]} 54%, ${c.swatch[0]} 100%)`;

        const label = document.createElement('span');
        label.className = 'swatch-name';
        label.textContent = SHORT_NAMES[id] || c.nameAr;

        btn.appendChild(orb);
        btn.appendChild(label);
        btn.addEventListener('click', () => selectCultivar(id));
        swatchGrid.appendChild(btn);
      });
    }

    function selectCultivar(id) {
      engine.setCultivar(id);
      applyAccentFromCultivar(id);
      swatchGrid.querySelectorAll('.swatch-btn').forEach((btn) => {
        const active = btn.dataset.cultivar === id;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-checked', String(active));
      });
    }

    // 2. Wire Segmented Controls
    styleSegment.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      const style = btn.dataset.style;
      engine.setConfig({ style });
      styleSegment.querySelectorAll('.seg-btn').forEach((b) => {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      syncBodyTheme();
    });

    arrangementSegment.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      const arrangement = btn.dataset.arrangement;
      engine.setConfig({ arrangement });
      arrangementSegment.querySelectorAll('.seg-btn').forEach((b) => {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', String(active));
      });
    });

    themeSegment.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      preferredTheme = btn.dataset.theme;
      // If user picks Parchment while in Luminous mode, smoothly return to Realistic mode so parchment shines
      if (preferredTheme === 'parchment' && engine.config.style === 'luminous') {
        engine.setConfig({ style: 'realistic' });
        styleSegment.querySelectorAll('.seg-btn').forEach((b) => {
          const active = b.dataset.style === 'realistic';
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-pressed', String(active));
        });
      }
      syncBodyTheme();
    });

    // 3. Wire Botanical Sliders
    sliderBloom.addEventListener('input', () => {
      const v = Number(sliderBloom.value);
      valBloom.textContent = `${v}%`;
      engine.setConfig({ bloom: v / 100 });
    });

    sliderWind.addEventListener('input', () => {
      const v = Number(sliderWind.value);
      valWind.textContent = `${v}%`;
      engine.setConfig({ wind: v / 100 });
    });

    // 4. Wire Detail Toggle Pills
    function wireToggle(btn, key) {
      btn.addEventListener('click', () => {
        const next = !engine.config[key];
        engine.setConfig({ [key]: next });
        btn.classList.toggle('is-active', next);
        btn.setAttribute('aria-pressed', String(next));
      });
    }

    wireToggle(toggleDew, 'dewDrops');
    wireToggle(toggleGuides, 'showGuides');
    wireToggle(toggleMotes, 'showMotes');

    // 5. Toolbar Actions
    btnReplay.addEventListener('click', () => {
      phasePill.classList.remove('is-done');
      engine.replayDrawing();
    });

    btnExport.addEventListener('click', () => {
      try {
        const dataUrl = engine.exportPNG();
        const link = document.createElement('a');
        const cId = engine.config.cultivar;
        const styleId = engine.config.style;
        link.download = `tulip-${cId}-${styleId}.png`;
        link.href = dataUrl;
        document.body.appendChild(link);
        link.click();
        link.remove();
        showToast('تم حفظ لوحة التوليب بدقة عالية (PNG)');
      } catch (err) {
        showToast('تعذّر تصدير الصورة في هذا المتصفح');
      }
    });

    btnGallery.addEventListener('click', () => setGalleryMode(true));
    btnExitGallery.addEventListener('click', () => setGalleryMode(false));

    btnTogglePanel.addEventListener('click', () => {
      isPanelOpen = !isPanelOpen;
      syncPanelVisibility();
    });

    btnClosePanel.addEventListener('click', () => {
      isPanelOpen = false;
      syncPanelVisibility();
    });

    // 6. Live Drawing Phase HUD Callback
    engine.onPhaseChange = (info) => {
      phaseText.textContent = info.label;
      phaseBarFill.style.width = `${Math.round(info.progress * 100)}%`;
      if (info.key === 'complete') {
        phasePill.classList.add('is-done');
      } else {
        phasePill.classList.remove('is-done');
      }
    };

    // 7. Interactive Canvas Pointer Physics & Bloom Sparkle
    canvas.addEventListener('pointermove', (e) => {
      const nx = (e.clientX / global.innerWidth) * 2 - 1;
      const ny = (e.clientY / global.innerHeight) * 2 - 1;
      engine.setPointer(nx, ny, true);
    });

    canvas.addEventListener('pointerleave', () => {
      engine.setPointer(0, 0, false);
    });

    canvas.addEventListener('click', (e) => {
      engine.triggerBloomSparkle(e.clientX, e.clientY);
    });

    // 8. Keyboard Shortcuts
    global.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      const key = e.key.toLowerCase();
      if (key === 'r') {
        phasePill.classList.remove('is-done');
        engine.replayDrawing();
      } else if (key === 'g') {
        setGalleryMode(!isGalleryMode);
      } else if (key === 'escape' && isGalleryMode) {
        setGalleryMode(false);
      } else if (key === 's' && !e.ctrlKey && !e.metaKey) {
        btnExport.click();
      } else if (key >= '1' && key <= '5') {
        const idx = Number(key) - 1;
        const id = P.CULTIVAR_ORDER[idx];
        if (id) selectCultivar(id);
      }
    });

    // 9. Resize handling
    global.addEventListener('resize', () => {
      engine.resize();
      syncStageOpticalCenter();
    });

    // Apply optional URL query parameters (e.g. ?cultivar=rembrandt&style=ink&theme=parchment&bloom=88&arrangement=bouquet&instant=1)
    function applyUrlParams() {
      const params = new URLSearchParams(global.location.search);
      const qCultivar = params.get('cultivar');
      if (qCultivar && P.CULTIVARS[qCultivar]) {
        engine.config.cultivar = qCultivar;
        engine.currentPalette = P.clonePalette(P.CULTIVARS[qCultivar]);
        engine.fromPalette = P.clonePalette(P.CULTIVARS[qCultivar]);
        engine.targetPalette = P.CULTIVARS[qCultivar];
        engine.paletteLerp = 1;
      }

      const qStyle = params.get('style');
      if (qStyle && ['realistic', 'ink', 'luminous'].includes(qStyle)) {
        engine.setConfig({ style: qStyle });
        styleSegment.querySelectorAll('.seg-btn').forEach((b) => {
          const active = b.dataset.style === qStyle;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-pressed', String(active));
        });
      }

      const qTheme = params.get('theme');
      if (qTheme && ['dark', 'parchment'].includes(qTheme)) {
        preferredTheme = qTheme;
      }

      const qArr = params.get('arrangement');
      if (qArr && ['single', 'bouquet'].includes(qArr)) {
        engine.setConfig({ arrangement: qArr });
        arrangementSegment.querySelectorAll('.seg-btn').forEach((b) => {
          const active = b.dataset.arrangement === qArr;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-pressed', String(active));
        });
      }

      const qBloom = params.get('bloom');
      if (qBloom !== null && !Number.isNaN(Number(qBloom))) {
        const clamped = Math.max(0, Math.min(100, Math.round(Number(qBloom))));
        sliderBloom.value = String(clamped);
        valBloom.textContent = `${clamped}%`;
        engine.setConfig({ bloom: clamped / 100 });
        engine.smoothBloom = clamped / 100;
      }

      if (params.get('guides') === '1') {
        engine.setConfig({ showGuides: true });
        toggleGuides.classList.add('is-active');
        toggleGuides.setAttribute('aria-pressed', 'true');
      }

      if (params.get('instant') === '1') {
        engine.finishDrawingNow();
      }
    }

    // Initialize everything cleanly and start live drawing!
    applyUrlParams();
    buildSwatches();
    applyAccentFromCultivar(engine.config.cultivar);
    syncBodyTheme();
    syncPanelVisibility();
    engine.start();
  });
})(window);
