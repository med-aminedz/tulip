(function (global) {
  'use strict';

  const Studio = (global.TulipStudio = global.TulipStudio || {});

  function hexToRgb(hex) {
    const clean = hex.replace('#', '');
    const num = parseInt(clean, 16);
    return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function lerpRgb(c1, c2, t) {
    return [
      Math.round(lerp(c1[0], c2[0], t)),
      Math.round(lerp(c1[1], c2[1], t)),
      Math.round(lerp(c1[2], c2[2], t)),
    ];
  }

  function rgba(rgb, alpha) {
    return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
  }

  function rgbCss(rgb) {
    return `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
  }

  const RAW_CULTIVARS = {
    crimson: {
      id: 'crimson',
      nameAr: 'أحمر قرمزي',
      shortAr: 'أحمر',
      botanical: "Tulipa 'Crimson Velvet'",
      uiAccent: '#d61f42',
      swatch: ['#59091f', '#d61f42', '#ff828f'],
      base: '#2b0511',
      lower: '#780b25',
      mid: '#c9183b',
      upper: '#ec415d',
      tip: '#ff8a96',
      rim: '#ffe0d9',
      innerDeep: '#1d030b',
      innerGlow: '#ff6961',
      veinLight: '#ffb3bc',
      veinDark: '#520618',
      flameColor: '#8c0d28',
      flameTip: '#ff4d6d',
      flameStrength: 0.22,
      anther: '#2a101c',
      pollen: '#f4c552',
      pistil: '#c9d98c',
      glowHex: '#ff3b60',
      stemTint: '#6e283b',
    },
    rembrandt: {
      id: 'rembrandt',
      nameAr: 'رامبرانت',
      shortAr: 'رامبرانت',
      botanical: "Tulipa 'Semper Augustus'",
      uiAccent: '#b81d3d',
      swatch: ['#a61434', '#f7ebd9', '#e63956'],
      base: '#2b183d',
      lower: '#e8d7be',
      mid: '#f7efe1',
      upper: '#fffaf0',
      tip: '#fffdf7',
      rim: '#ffffff',
      innerDeep: '#261436',
      innerGlow: '#f2b880',
      veinLight: '#ffffff',
      veinDark: '#b8324b',
      flameColor: '#a61233',
      flameTip: '#e63b57',
      flameStrength: 0.96,
      anther: '#261830',
      pollen: '#f0be4d',
      pistil: '#c8d68b',
      glowHex: '#ff6b7a',
      stemTint: '#633548',
    },
    golden: {
      id: 'golden',
      nameAr: 'أصفر ذهبي',
      shortAr: 'أصفر',
      botanical: "Tulipa 'Golden Apeldoorn'",
      uiAccent: '#d47c06',
      swatch: ['#9e3a04', '#f29f05', '#ffe97d'],
      base: '#4a1b04',
      lower: '#bd4b09',
      mid: '#eb8d0e',
      upper: '#fcbd26',
      tip: '#ffea75',
      rim: '#fffbe0',
      innerDeep: '#361303',
      innerGlow: '#ffd447',
      veinLight: '#fff3a8',
      veinDark: '#8f3807',
      flameColor: '#c9430a',
      flameTip: '#ff921c',
      flameStrength: 0.32,
      anther: '#381e12',
      pollen: '#ffe066',
      pistil: '#d6de85',
      glowHex: '#ffb726',
      stemTint: '#7a5c28',
    },
    twilight: {
      id: 'twilight',
      nameAr: 'بنفسجي داكن',
      shortAr: 'بنفسجي',
      botanical: "Tulipa 'Queen of Night'",
      uiAccent: '#822db8',
      swatch: ['#240938', '#792ba8', '#e1a8ff'],
      base: '#160624',
      lower: '#3d105e',
      mid: '#6f249c',
      upper: '#a44ed1',
      tip: '#dfa6f7',
      rim: '#f7e6ff',
      innerDeep: '#10041c',
      innerGlow: '#c978ff',
      veinLight: '#ecc4ff',
      veinDark: '#2b0945',
      flameColor: '#45126b',
      flameTip: '#c76eff',
      flameStrength: 0.28,
      anther: '#21132e',
      pollen: '#f7d872',
      pistil: '#b8d199',
      glowHex: '#be63ff',
      stemTint: '#48285e',
    },
    blush: {
      id: 'blush',
      nameAr: 'وردي ناعم',
      shortAr: 'وردي',
      botanical: "Tulipa 'Angelique Blush'",
      uiAccent: '#c44d73',
      swatch: ['#c95d7e', '#f4abc0', '#fff2f5'],
      base: '#874c5c',
      lower: '#cf6f8d',
      mid: '#eb9bb4',
      upper: '#fad0dc',
      tip: '#fff2f5',
      rim: '#ffffff',
      innerDeep: '#6b3648',
      innerGlow: '#ffdce5',
      veinLight: '#ffffff',
      veinDark: '#ba5d7b',
      flameColor: '#d15a7e',
      flameTip: '#f79ab6',
      flameStrength: 0.35,
      anther: '#54353d',
      pollen: '#f5cc67',
      pistil: '#c9d996',
      glowHex: '#ff9eb8',
      stemTint: '#7a6e59',
    },
  };

  const RGB_KEYS = [
    'base',
    'lower',
    'mid',
    'upper',
    'tip',
    'rim',
    'innerDeep',
    'innerGlow',
    'veinLight',
    'veinDark',
    'flameColor',
    'flameTip',
    'anther',
    'pollen',
    'pistil',
    'glowHex',
    'stemTint',
  ];

  const CULTIVARS = {};
  const CULTIVAR_ORDER = ['crimson', 'rembrandt', 'golden', 'twilight', 'blush'];

  CULTIVAR_ORDER.forEach((key) => {
    const raw = RAW_CULTIVARS[key];
    const parsed = {
      id: raw.id,
      nameAr: raw.nameAr,
      shortAr: raw.shortAr,
      botanical: raw.botanical,
      uiAccent: raw.uiAccent,
      swatch: raw.swatch,
      flameStrength: raw.flameStrength,
    };
    RGB_KEYS.forEach((k) => {
      parsed[k] = hexToRgb(raw[k]);
    });
    CULTIVARS[key] = parsed;
  });

  const FOLIAGE = {
    dark: {
      shadow: hexToRgb('#15332a'),
      deep: hexToRgb('#224d3f'),
      mid: hexToRgb('#39705b'),
      light: hexToRgb('#619c80'),
      highlight: hexToRgb('#95c9ad'),
      rim: hexToRgb('#bde6ce'),
      vein: hexToRgb('#8ec4a7'),
      veinDark: hexToRgb('#193b30'),
    },
    parchment: {
      shadow: hexToRgb('#234235'),
      deep: hexToRgb('#345e4b'),
      mid: hexToRgb('#4f8068'),
      light: hexToRgb('#78a68c'),
      highlight: hexToRgb('#a6ccb4'),
      rim: hexToRgb('#cfe3d5'),
      vein: hexToRgb('#9cc2ab'),
      veinDark: hexToRgb('#284a3b'),
    },
  };

  function clonePalette(p) {
    const out = {
      id: p.id,
      nameAr: p.nameAr,
      shortAr: p.shortAr,
      botanical: p.botanical,
      flameStrength: p.flameStrength,
    };
    RGB_KEYS.forEach((k) => {
      out[k] = [p[k][0], p[k][1], p[k][2]];
    });
    return out;
  }

  function lerpPalette(from, to, t) {
    const out = {
      id: to.id,
      nameAr: to.nameAr,
      shortAr: to.shortAr,
      botanical: to.botanical,
      flameStrength: lerp(from.flameStrength, to.flameStrength, t),
    };
    RGB_KEYS.forEach((k) => {
      out[k] = lerpRgb(from[k], to[k], t);
    });
    return out;
  }

  Studio.Palettes = {
    CULTIVARS,
    CULTIVAR_ORDER,
    FOLIAGE,
    hexToRgb,
    lerp,
    lerpRgb,
    rgba,
    rgbCss,
    clonePalette,
    lerpPalette,
  };
})(window);
