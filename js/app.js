(function (global) {
  'use strict';

  const Studio = global.TulipStudio;
  const P = Studio.Palettes;

  document.addEventListener('DOMContentLoaded', () => {
    const canvas = document.getElementById('tulipCanvas');
    const engine = new Studio.TulipEngine(canvas);

    Studio.engine = engine;

    // DOM References
    const body = document.body;
    const studioPanel = document.getElementById('studioPanel');
    const swatchGrid = document.getElementById('swatchGrid');
    const mobileSwatches = document.getElementById('mobileSwatches');
    const cultivarLabel = document.getElementById('cultivarLabel');
    const drawProgress = document.getElementById('drawProgress');
    const drawPercent = document.getElementById('drawPercent');
    const drawBarFill = document.getElementById('drawBarFill');
    const toast = document.getElementById('toast');

    const btnReplay = document.getElementById('btnReplay');
    const btnExport = document.getElementById('btnExport');
    const btnGallery = document.getElementById('btnGallery');
    const btnExitGallery = document.getElementById('btnExitGallery');
    const btnTogglePanel = document.getElementById('btnTogglePanel');
    const btnOpenSheet = document.getElementById('btnOpenSheet');
    const btnClosePanel = document.getElementById('btnClosePanel');
    const sheetBackdrop = document.getElementById('sheetBackdrop');
    const sheetHandle = document.getElementById('sheetHandle');
    const panelHeader = document.getElementById('panelHeader');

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

    const isMobileViewport = () => global.innerWidth <= 840;

    // UI State
    let wasMobile = isMobileViewport();
    let isPanelOpen = !wasMobile;
    let isGalleryMode = false;
    let preferredTheme = 'dark';
    let toastTimer = null;

    function showToast(msg) {
      toast.textContent = msg;
      toast.classList.add('is-visible');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        toast.classList.remove('is-visible');
      }, 2400);
    }

    function applyAccentFromCultivar(id) {
      const c = P.CULTIVARS[id];
      if (!c) return;
      const root = document.documentElement;
      const hex = c.uiAccent || c.swatch[1];
      const accentRgb = P.hexToRgb(hex);
      root.style.setProperty('--accent', hex);
      root.style.setProperty('--accent-soft', P.rgba(accentRgb, 0.16));
      cultivarLabel.textContent = c.nameAr;
    }

    function syncBodyTheme() {
      const effectiveTheme = engine.config.style === 'luminous' ? 'dark' : preferredTheme;
      body.dataset.theme = effectiveTheme;
      engine.setConfig({ theme: effectiveTheme });

      themeSegment.querySelectorAll('.seg-btn').forEach((btn) => {
        const active = btn.dataset.theme === effectiveTheme;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', String(active));
      });
    }

    function syncStageLayout() {
      const mobile = isMobileViewport();
      const wide = global.innerWidth > 960;
      const shift = wide && isPanelOpen && !isGalleryMode ? 124 : 0;
      const bottomReserve = mobile && !isGalleryMode ? 76 : 0;
      engine.setConfig({
        stageShiftX: shift,
        stageBottomReserve: bottomReserve,
      });
    }

    function syncPanelVisibility() {
      const mobile = isMobileViewport();
      studioPanel.classList.toggle('is-collapsed', !isPanelOpen);
      btnTogglePanel.classList.toggle('is-active', isPanelOpen);
      btnTogglePanel.setAttribute('aria-expanded', String(isPanelOpen));
      body.classList.toggle('sheet-open', mobile && isPanelOpen && !isGalleryMode);
      syncStageLayout();
    }

    function setGalleryMode(enabled) {
      isGalleryMode = enabled;
      if (enabled && isMobileViewport()) {
        isPanelOpen = false;
        syncPanelVisibility();
      }
      body.classList.toggle('gallery-mode', enabled);
      syncStageLayout();
    }

    function updateSliderVisual(slider, labelEl) {
      const v = Number(slider.value);
      labelEl.textContent = `${v}%`;
      slider.style.setProperty('--pct', `${v}%`);
    }

    // 1. Build Desktop & Mobile Color Swatches
    function buildSwatches() {
      swatchGrid.innerHTML = '';
      mobileSwatches.innerHTML = '';

      P.CULTIVAR_ORDER.forEach((id) => {
        const c = P.CULTIVARS[id];
        const active = id === engine.config.cultivar;
        const orbBg = `radial-gradient(circle at 32% 28%, ${c.swatch[2]}, ${c.swatch[1]} 54%, ${c.swatch[0]} 100%)`;

        // Desktop / Sheet Swatch
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'swatch-btn' + (active ? ' is-active' : '');
        btn.dataset.cultivar = id;
        btn.title = c.nameAr;
        btn.setAttribute('role', 'radio');
        btn.setAttribute('aria-checked', String(active));

        const orb = document.createElement('span');
        orb.className = 'swatch-orb';
        orb.style.background = orbBg;

        const label = document.createElement('span');
        label.className = 'swatch-name';
        label.textContent = c.shortAr || c.nameAr;

        btn.appendChild(orb);
        btn.appendChild(label);
        btn.addEventListener('click', () => selectCultivar(id));
        swatchGrid.appendChild(btn);

        // Mobile Quick-Dock Dot
        const dotBtn = document.createElement('button');
        dotBtn.type = 'button';
        dotBtn.className = 'dock-swatch-btn' + (active ? ' is-active' : '');
        dotBtn.dataset.cultivar = id;
        dotBtn.setAttribute('role', 'radio');
        dotBtn.setAttribute('aria-checked', String(active));
        dotBtn.setAttribute('aria-label', c.nameAr);

        const dot = document.createElement('span');
        dot.className = 'dock-swatch-dot';
        dot.style.background = orbBg;

        dotBtn.appendChild(dot);
        dotBtn.addEventListener('click', () => selectCultivar(id));
        mobileSwatches.appendChild(dotBtn);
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
      mobileSwatches.querySelectorAll('.dock-swatch-btn').forEach((btn) => {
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

    // 3. Wire Sliders
    sliderBloom.addEventListener('input', () => {
      updateSliderVisual(sliderBloom, valBloom);
      engine.setConfig({ bloom: Number(sliderBloom.value) / 100 });
    });

    sliderWind.addEventListener('input', () => {
      updateSliderVisual(sliderWind, valWind);
      engine.setConfig({ wind: Number(sliderWind.value) / 100 });
    });

    // 4. Wire Sliding Toggle Switches
    function wireSwitch(btn, key) {
      btn.addEventListener('click', () => {
        const next = !engine.config[key];
        engine.setConfig({ [key]: next });
        btn.classList.toggle('is-active', next);
        btn.setAttribute('aria-checked', String(next));
      });
    }

    wireSwitch(toggleDew, 'dewDrops');
    wireSwitch(toggleGuides, 'showGuides');
    wireSwitch(toggleMotes, 'showMotes');

    // 5. Toolbar & Sheet Actions
    btnReplay.addEventListener('click', () => {
      drawProgress.classList.remove('is-hidden');
      engine.replayDrawing();
    });

    btnExport.addEventListener('click', () => {
      try {
        const dataUrl = engine.exportPNG();
        const link = document.createElement('a');
        link.download = `tulip-${engine.config.cultivar}-${engine.config.style}.png`;
        link.href = dataUrl;
        document.body.appendChild(link);
        link.click();
        link.remove();
        showToast('تم حفظ الصورة');
      } catch (err) {
        showToast('تعذّر حفظ الصورة');
      }
    });

    btnGallery.addEventListener('click', () => setGalleryMode(true));
    btnExitGallery.addEventListener('click', () => setGalleryMode(false));

    btnTogglePanel.addEventListener('click', () => {
      isPanelOpen = !isPanelOpen;
      syncPanelVisibility();
    });

    btnOpenSheet.addEventListener('click', () => {
      isPanelOpen = true;
      syncPanelVisibility();
    });

    btnClosePanel.addEventListener('click', () => {
      isPanelOpen = false;
      syncPanelVisibility();
    });

    sheetBackdrop.addEventListener('click', () => {
      isPanelOpen = false;
      syncPanelVisibility();
    });

    // Swipe-down gesture to dismiss mobile bottom sheet
    function attachSheetSwipe(el) {
      let startY = 0;
      let currentDy = 0;
      let dragging = false;

      el.addEventListener('pointerdown', (e) => {
        if (!isMobileViewport() || !isPanelOpen) return;
        if (e.target.closest('button')) return;
        dragging = true;
        startY = e.clientY;
        currentDy = 0;
        studioPanel.style.transition = 'none';
        if (el.setPointerCapture) {
          try {
            el.setPointerCapture(e.pointerId);
          } catch (_) {}
        }
      });

      el.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        currentDy = Math.max(0, e.clientY - startY);
        studioPanel.style.transform = `translateY(${currentDy}px)`;
      });

      const endDrag = () => {
        if (!dragging) return;
        dragging = false;
        studioPanel.style.transition = '';
        studioPanel.style.transform = '';
        if (currentDy > 55) {
          isPanelOpen = false;
          syncPanelVisibility();
        }
      };

      el.addEventListener('pointerup', endDrag);
      el.addEventListener('pointercancel', endDrag);
    }

    attachSheetSwipe(sheetHandle);
    attachSheetSwipe(panelHeader);

    // 6. Ephemeral Drawing Progress Callback
    engine.onPhaseChange = (info) => {
      const pct = Math.round(info.progress * 100);
      drawPercent.textContent = `${pct}%`;
      drawBarFill.style.width = `${pct}%`;
      drawProgress.classList.toggle('is-hidden', info.key === 'complete');
    };

    // 7. Interactive Canvas Pointer Physics & Bloom Pulse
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
        drawProgress.classList.remove('is-hidden');
        engine.replayDrawing();
      } else if (key === 'g') {
        setGalleryMode(!isGalleryMode);
      } else if (key === 'escape') {
        if (isGalleryMode) {
          setGalleryMode(false);
        } else if (isMobileViewport() && isPanelOpen) {
          isPanelOpen = false;
          syncPanelVisibility();
        }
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
      const nowMobile = isMobileViewport();
      if (nowMobile !== wasMobile) {
        wasMobile = nowMobile;
        isPanelOpen = !nowMobile;
        syncPanelVisibility();
      } else {
        syncStageLayout();
      }
    });

    // Optional URL query parameters (?cultivar=...&style=...&theme=...&bloom=...&arrangement=...&guides=1&sheet=1&instant=1)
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
        engine.setConfig({ bloom: clamped / 100 });
        engine.smoothBloom = clamped / 100;
      }

      if (params.get('guides') === '1') {
        engine.setConfig({ showGuides: true });
        toggleGuides.classList.add('is-active');
        toggleGuides.setAttribute('aria-checked', 'true');
      }

      if (params.get('sheet') === '1') {
        isPanelOpen = true;
      }

      if (params.get('instant') === '1') {
        engine.finishDrawingNow();
      }
    }

    // Initialize everything cleanly
    applyUrlParams();
    buildSwatches();
    applyAccentFromCultivar(engine.config.cultivar);
    updateSliderVisual(sliderBloom, valBloom);
    updateSliderVisual(sliderWind, valWind);
    syncBodyTheme();
    syncPanelVisibility();
    engine.start();
  });
})(window);
