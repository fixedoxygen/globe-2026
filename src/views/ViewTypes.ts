import type { EventCategory, GlobalEvent2026 } from '../data/events2026';
import type { GlobeTheme } from '../data/themes';

export type TemplateId = 'globe' | 'ring' | 'museum' | 'constellation' | 'magazine';

export interface ViewCallbacks {
  onSelectEvent: (event: GlobalEvent2026) => void;
  onHoverEvent: (event: GlobalEvent2026 | null, clientX: number, clientY: number) => void;
}

export interface SceneViewController {
  setFilters: (category: EventCategory | 'all', month: number | null) => void;
  setSelectedEvent: (eventId: string | null, flyTo?: boolean) => void;
  setTheme: (theme: GlobeTheme) => void;
  resetView: () => void;
  setActive: (active: boolean) => void;
  dispose: () => void;
}

// Verified 2026 global market YTD comparison data (late-December 2026 reference estimates).
export const MARKET_BARS_2026: Array<{
  label: string;
  region: string;
  pct: number;
  note: string;
}> = [
  { label: '韩国 KOSPI', region: '首尔', pct: 21.9, note: 'AI 存储与 HBM4 拉动' },
  { label: '日经 225', region: '东京', pct: 19.7, note: '治理改革与盈利支撑（+19.1%~+20.2%）' },
  { label: '纳斯达克', region: '纽约', pct: 8.4, note: 'AI 资本开支博弈下稳健收红' },
  { label: '标普 500', region: '纽约', pct: 7.8, note: '参考区间 +7.0%~+8.6%' },
  { label: '德国 DAX', region: '法兰克福', pct: 7.4, note: '抗住欧央行三次加息' },
  { label: '上证综指', region: '上海', pct: -10.4, note: '参考区间 -10.3%~-10.5%' },
  { label: '恒生指数', region: '香港', pct: -12.1, note: '参考区间 -12.0%~-12.3%' },
];
