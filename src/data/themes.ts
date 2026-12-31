export type ThemeId = 'dark-blue' | 'obsidian-gold' | 'porcelain-light' | 'emerald-press';

export interface GlobeTheme {
  id: ThemeId;
  name: string;
  swatch: string;
  isLight: boolean;
  // 3D Globe colors
  spaceBg: string;
  oceanTop: string;
  oceanMid: string;
  oceanBot: string;
  landFill: string;
  landEmissive: string;
  borderInner: string;
  coastline: string;
  coastEmissive: string;
  gridColor: string;
  equatorColor: string;
  hubGlowRgb: string;
  atmoColor: [number, number, number];
  atmoStrength: number;
  ringA: string;
  ringB: string;
  starColor: string;
  starOpacity: number;
  ambientHex: string;
  ambientInt: number;
  sunHex: string;
  sunInt: number;
  rimHex: string;
  rimInt: number;
  globeRoughness: number;
  globeMetalness: number;
  globeEmissiveInt: number;
  selectedPinColor: string;
  // CSS custom properties
  css: Record<string, string>;
}

export const GLOBE_THEMES: GlobeTheme[] = [
  {
    id: 'dark-blue',
    name: '暗夜科技蓝',
    swatch: 'linear-gradient(135deg, #071326 0%, #38d6f5 100%)',
    isLight: false,
    spaceBg: '#040812',
    oceanTop: '#091830',
    oceanMid: '#071326',
    oceanBot: '#0b1e3b',
    landFill: '#1b3d66',
    landEmissive: '#071426',
    borderInner: 'rgba(92, 168, 224, 0.28)',
    coastline: 'rgba(104, 214, 252, 0.85)',
    coastEmissive: 'rgba(56, 200, 245, 0.52)',
    gridColor: 'rgba(72, 162, 232, 0.14)',
    equatorColor: 'rgba(56, 214, 245, 0.26)',
    hubGlowRgb: '120, 210, 255',
    atmoColor: [0.14, 0.56, 0.96],
    atmoStrength: 0.92,
    ringA: '#38d6f5',
    ringB: '#ffc458',
    starColor: '#cfe4ff',
    starOpacity: 0.72,
    ambientHex: '#8fb8e6',
    ambientInt: 0.85,
    sunHex: '#e8f4ff',
    sunInt: 1.65,
    rimHex: '#38d6f5',
    rimInt: 0.9,
    globeRoughness: 0.68,
    globeMetalness: 0.16,
    globeEmissiveInt: 0.75,
    selectedPinColor: '#ffffff',
    css: {
      '--bg-space': '#040812',
      '--panel-bg': 'rgba(8, 14, 28, 0.88)',
      '--panel-strong': 'rgba(6, 11, 22, 0.95)',
      '--border-glass': 'rgba(130, 182, 235, 0.24)',
      '--border-bright': 'rgba(185, 225, 255, 0.45)',
      '--text-main': '#f3f7ff',
      '--text-dim': 'rgba(202, 218, 240, 0.74)',
      '--accent-primary': '#38d6f5',
      '--accent-gold': '#ffc458',
      '--chip-active-text': '#06101f',
    },
  },
  {
    id: 'obsidian-gold',
    name: '黑曜烫金',
    swatch: 'linear-gradient(135deg, #11100e 0%, #eab95c 100%)',
    isLight: false,
    spaceBg: '#090806',
    oceanTop: '#16130f',
    oceanMid: '#0e0d0a',
    oceanBot: '#18140f',
    landFill: '#2f2920',
    landEmissive: '#141009',
    borderInner: 'rgba(218, 175, 92, 0.28)',
    coastline: 'rgba(248, 208, 120, 0.88)',
    coastEmissive: 'rgba(235, 182, 82, 0.5)',
    gridColor: 'rgba(212, 170, 88, 0.14)',
    equatorColor: 'rgba(245, 200, 108, 0.3)',
    hubGlowRgb: '255, 214, 130',
    atmoColor: [0.95, 0.72, 0.28],
    atmoStrength: 0.78,
    ringA: '#f2c46d',
    ringB: '#c29248',
    starColor: '#ffe7b3',
    starOpacity: 0.65,
    ambientHex: '#d4bd96',
    ambientInt: 0.78,
    sunHex: '#fff0cc',
    sunInt: 1.75,
    rimHex: '#f0b858',
    rimInt: 0.85,
    globeRoughness: 0.62,
    globeMetalness: 0.24,
    globeEmissiveInt: 0.72,
    selectedPinColor: '#fff8e1',
    css: {
      '--bg-space': '#090806',
      '--panel-bg': 'rgba(18, 15, 11, 0.88)',
      '--panel-strong': 'rgba(14, 12, 9, 0.96)',
      '--border-glass': 'rgba(236, 194, 108, 0.28)',
      '--border-bright': 'rgba(250, 216, 140, 0.52)',
      '--text-main': '#fcf5e6',
      '--text-dim': 'rgba(228, 212, 182, 0.74)',
      '--accent-primary': '#f2c46d',
      '--accent-gold': '#ffe099',
      '--chip-active-text': '#18130a',
    },
  },
  {
    id: 'porcelain-light',
    name: '极简白瓷',
    swatch: 'linear-gradient(135deg, #e8edf4 0%, #3b6ea5 100%)',
    isLight: true,
    spaceBg: '#edf1f6',
    oceanTop: '#dbe4ef',
    oceanMid: '#eef2f7',
    oceanBot: '#d6e0ec',
    landFill: '#b8c6d8',
    landEmissive: '#000000',
    borderInner: 'rgba(54, 82, 118, 0.28)',
    coastline: 'rgba(32, 62, 100, 0.8)',
    coastEmissive: 'rgba(0, 0, 0, 0)',
    gridColor: 'rgba(46, 74, 108, 0.12)',
    equatorColor: 'rgba(26, 98, 178, 0.28)',
    hubGlowRgb: '60, 128, 200',
    atmoColor: [0.35, 0.58, 0.86],
    atmoStrength: 0.42,
    ringA: '#3b6ea5',
    ringB: '#9aaec7',
    starColor: '#7a8ea8',
    starOpacity: 0.22,
    ambientHex: '#ffffff',
    ambientInt: 1.25,
    sunHex: '#fffdf7',
    sunInt: 1.35,
    rimHex: '#6da2d8',
    rimInt: 0.45,
    globeRoughness: 0.52,
    globeMetalness: 0.06,
    globeEmissiveInt: 0.0,
    selectedPinColor: '#111827',
    css: {
      '--bg-space': '#edf1f6',
      '--panel-bg': 'rgba(255, 255, 255, 0.86)',
      '--panel-strong': 'rgba(255, 255, 255, 0.96)',
      '--border-glass': 'rgba(34, 58, 92, 0.16)',
      '--border-bright': 'rgba(34, 58, 92, 0.34)',
      '--text-main': '#122033',
      '--text-dim': 'rgba(30, 48, 74, 0.68)',
      '--accent-primary': '#1e6ec4',
      '--accent-gold': '#c97b12',
      '--chip-active-text': '#ffffff',
    },
  },
  {
    id: 'emerald-press',
    name: '翡翠数据报',
    swatch: 'linear-gradient(135deg, #071916 0%, #34d399 100%)',
    isLight: false,
    spaceBg: '#040e0c',
    oceanTop: '#08201b',
    oceanMid: '#061714',
    oceanBot: '#09241e',
    landFill: '#133d33',
    landEmissive: '#041410',
    borderInner: 'rgba(64, 210, 160, 0.26)',
    coastline: 'rgba(84, 232, 180, 0.85)',
    coastEmissive: 'rgba(52, 211, 153, 0.48)',
    gridColor: 'rgba(64, 200, 156, 0.13)',
    equatorColor: 'rgba(84, 232, 180, 0.26)',
    hubGlowRgb: '78, 224, 174',
    atmoColor: [0.18, 0.78, 0.58],
    atmoStrength: 0.78,
    ringA: '#34d399',
    ringB: '#f5b74c',
    starColor: '#b8f5dc',
    starOpacity: 0.58,
    ambientHex: '#92d4be',
    ambientInt: 0.82,
    sunHex: '#e6fff5',
    sunInt: 1.65,
    rimHex: '#34d399',
    rimInt: 0.85,
    globeRoughness: 0.66,
    globeMetalness: 0.14,
    globeEmissiveInt: 0.72,
    selectedPinColor: '#f8fffc',
    css: {
      '--bg-space': '#040e0c',
      '--panel-bg': 'rgba(7, 20, 17, 0.88)',
      '--panel-strong': 'rgba(5, 15, 13, 0.96)',
      '--border-glass': 'rgba(78, 212, 168, 0.24)',
      '--border-bright': 'rgba(130, 236, 198, 0.46)',
      '--text-main': '#effcf7',
      '--text-dim': 'rgba(190, 228, 214, 0.74)',
      '--accent-primary': '#34d399',
      '--accent-gold': '#f5b74c',
      '--chip-active-text': '#041410',
    },
  },
];

export const THEME_MAP: Record<ThemeId, GlobeTheme> = {
  'dark-blue': GLOBE_THEMES[0],
  'obsidian-gold': GLOBE_THEMES[1],
  'porcelain-light': GLOBE_THEMES[2],
  'emerald-press': GLOBE_THEMES[3],
};
