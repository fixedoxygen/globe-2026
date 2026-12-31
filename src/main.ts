import './styles.css';
import {
  CATEGORIES,
  CATEGORY_MAP,
  EVENTS_2026,
  type EventCategory,
  type GlobalEvent2026,
} from './data/events2026';
import { LICENSE_META, OFFICIAL_MEDIA_MAP } from './data/officialMedia';
import { GLOBE_THEMES, THEME_MAP, type GlobeTheme, type ThemeId } from './data/themes';
import { GlobeScene } from './globe/GlobeScene';
import { ConstellationScene } from './views/ConstellationScene';
import { EditorialMagazineView } from './views/EditorialMagazineView';
import { MuseumGalleryScene } from './views/MuseumGalleryScene';
import { TimeRingScene } from './views/TimeRingScene';
import type { SceneViewController, TemplateId, ViewCallbacks } from './views/ViewTypes';

const THEME_STORAGE_KEY = 'globe_2026_theme';

const el = <T extends HTMLElement = HTMLElement>(sel: string): T => {
  const node = document.querySelector<T>(sel);
  if (!node) throw new Error(`Missing element: ${sel}`);
  return node;
};

const globeCanvas = el<HTMLCanvasElement>('#globe-canvas');
const ringCanvas = el<HTMLCanvasElement>('#ring-canvas');
const museumCanvas = el<HTMLCanvasElement>('#museum-canvas');
const constellationCanvas = el<HTMLCanvasElement>('#constellation-canvas');
const magazineEl = el('#magazine-view');

const categoryBar = el('#category-bar');
const monthsTrack = el('#months-track');
const tooltip = el('#hover-tooltip');
const ttCat = el('#tt-cat');
const ttTitle = el('#tt-title');
const ttMeta = el('#tt-meta');

const themeToggle = el<HTMLButtonElement>('#btn-theme-toggle');
const themeDot = el('#theme-swatch-dot');
const themeMenu = el('#theme-menu');

const eventBackdrop = el('#event-backdrop');
const eventCard = el('#event-card');
const evMediaWrap = el('#ev-media-wrap');
const evMediaBlur = el('#ev-media-blur');
const evMediaImg = el<HTMLImageElement>('#ev-media-img');
const evMediaVideo = el<HTMLVideoElement>('#ev-media-video');
const evMediaCredit = el('#ev-media-credit');
const evMediaFull = el<HTMLAnchorElement>('#ev-media-full');
const evStageEmpty = el('#ev-stage-empty');
const evOffType = el('#ev-off-type');
const evOffLicense = el('#ev-off-license');
const evOffShot = el('#ev-off-shot');
const evOffCredit = el('#ev-off-credit');
const evOffLinkStage = el<HTMLAnchorElement>('#ev-off-link-stage');
const evVideoBtnStage = el<HTMLAnchorElement>('#ev-video-btn-stage');
const evOffLink = el<HTMLAnchorElement>('#ev-off-link');
const evVideoRow = el('#ev-video-row');
const evVideoLink = el<HTMLAnchorElement>('#ev-video-link');
const evCatBadge = el('#ev-cat-badge');
const evDate = el('#ev-date');
const evTitle = el('#ev-title');
const evLocationText = el('#ev-location-text');
const evHighlight = el('#ev-highlight');
const evSummary = el('#ev-summary');
const evTags = el('#ev-tags');
const evSourceLink = el<HTMLAnchorElement>('#ev-source-link');
const evIndex = el('#ev-index');

const dirDrawer = el('#directory-drawer');
const dirCount = el('#dir-count');
const dirSearch = el<HTMLInputElement>('#dir-search');
const dirList = el('#dir-list');

const playBtn = el('#btn-autoplay');
const iconPlay = el('#icon-play');
const iconPause = el('#icon-pause');
const autoplayLabel = el('#autoplay-label');
const infoModal = el('#info-modal');
const timelineDock = el('.timeline-dock');
const templateBtns = Array.from(document.querySelectorAll<HTMLButtonElement>('.tpl-btn'));

// Load saved theme
function loadSavedTheme(): GlobeTheme {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY) as ThemeId | null;
    if (saved && saved in THEME_MAP) return THEME_MAP[saved];
  } catch {
    // Ignore storage issues.
  }
  return GLOBE_THEMES[0];
}

let currentTheme: GlobeTheme = loadSavedTheme();
let activeTemplate: TemplateId = 'globe';
let activeCategory: EventCategory | 'all' = 'all';
let activeMonth: number | null = null;
let selectedId: string | null = null;
let searchQuery = '';
let autoplayTimer: number | null = null;

function applyThemeCss(theme: GlobeTheme): void {
  const root = document.documentElement;
  for (const [k, v] of Object.entries(theme.css)) {
    root.style.setProperty(k, v);
  }
  themeDot.style.background = theme.swatch;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.spaceBg);
  renderThemeMenu();
}

const getFilteredEvents = (): GlobalEvent2026[] =>
  EVENTS_2026.filter((ev) => {
    const catOk = activeCategory === 'all' || ev.category === activeCategory;
    const monthOk = activeMonth === null || ev.month === activeMonth;
    return catOk && monthOk;
  });

const callbacks: ViewCallbacks = {
  onSelectEvent: (ev) => selectEvent(ev.id),
  onHoverEvent: (ev, x, y) => {
    if (!ev) {
      tooltip.hidden = true;
      return;
    }
    const meta = CATEGORY_MAP[ev.category];
    ttCat.textContent = `${meta.label} · ${ev.displayDate}`;
    ttCat.style.color = meta.color;
    ttTitle.textContent = ev.title;
    ttMeta.textContent = ev.location;
    tooltip.style.left = `${Math.min(window.innerWidth - 275, x + 16)}px`;
    tooltip.style.top = `${Math.min(window.innerHeight - 105, y + 14)}px`;
    tooltip.hidden = false;
  },
};

// Lazy view registry: only create 3D WebGL contexts on demand!
const views: Partial<Record<TemplateId, SceneViewController>> = {};
const globeView = new GlobeScene(globeCanvas, EVENTS_2026, currentTheme, callbacks);
views.globe = globeView;

function ensureView(id: TemplateId): SceneViewController {
  if (views[id]) return views[id]!;
  if (id === 'ring') {
    views.ring = new TimeRingScene(ringCanvas, EVENTS_2026, currentTheme, callbacks);
  } else if (id === 'museum') {
    views.museum = new MuseumGalleryScene(museumCanvas, EVENTS_2026, currentTheme, callbacks);
  } else if (id === 'constellation') {
    views.constellation = new ConstellationScene(constellationCanvas, EVENTS_2026, currentTheme, callbacks);
  } else if (id === 'magazine') {
    views.magazine = new EditorialMagazineView(magazineEl, EVENTS_2026, callbacks);
  }
  views[id]!.setFilters(activeCategory, activeMonth);
  return views[id]!;
}

function switchTemplate(next: TemplateId): void {
  if (activeTemplate === next) return;
  tooltip.hidden = true;
  themeMenu.hidden = true;
  stopAutoplay();

  // Pause previous view & hide surface
  views[activeTemplate]?.setActive(false);
  globeCanvas.hidden = next !== 'globe';
  ringCanvas.hidden = next !== 'ring';
  museumCanvas.hidden = next !== 'museum';
  constellationCanvas.hidden = next !== 'constellation';
  magazineEl.hidden = next !== 'magazine';

  activeTemplate = next;
  timelineDock.hidden = next === 'magazine';
  templateBtns.forEach((b) => b.classList.toggle('is-active', b.dataset.tpl === next));

  const controller = ensureView(next);
  controller.setFilters(activeCategory, activeMonth);
  controller.setTheme(currentTheme);
  controller.setActive(true);
  if (selectedId) controller.setSelectedEvent(selectedId, true);
}

function renderThemeMenu(): void {
  themeMenu.innerHTML = '';
  for (const t of GLOBE_THEMES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `theme-option${t.id === currentTheme.id ? ' is-active' : ''}`;
    btn.setAttribute('role', 'menuitem');
    btn.innerHTML = `<span class="swatch" style="background:${t.swatch}"></span><span>${t.name}</span>`;
    btn.addEventListener('click', () => setTheme(t.id));
    themeMenu.appendChild(btn);
  }
}

function setTheme(id: ThemeId): void {
  currentTheme = THEME_MAP[id];
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, id);
  } catch {
    // Ignore.
  }
  applyThemeCss(currentTheme);
  for (const v of Object.values(views)) {
    v?.setTheme(currentTheme);
  }
  themeMenu.hidden = true;
  themeToggle.setAttribute('aria-expanded', 'false');
}

function renderCategories(): void {
  categoryBar.innerHTML = '';
  const allBtn = document.createElement('button');
  allBtn.type = 'button';
  allBtn.className = `cat-chip${activeCategory === 'all' ? ' is-active' : ''}`;
  allBtn.textContent = `全部 (${EVENTS_2026.length})`;
  allBtn.addEventListener('click', () => { activeCategory = 'all'; applyFilters(); });
  categoryBar.appendChild(allBtn);

  for (const cat of CATEGORIES) {
    const count = EVENTS_2026.filter((e) => e.category === cat.id).length;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `cat-chip${activeCategory === cat.id ? ' is-active' : ''}`;
    btn.innerHTML = `<span class="cat-dot" style="background:${cat.color}"></span><span>${cat.short} ${count}</span>`;
    btn.addEventListener('click', () => {
      activeCategory = activeCategory === cat.id ? 'all' : cat.id;
      applyFilters();
    });
    categoryBar.appendChild(btn);
  }
}

function renderMonths(): void {
  monthsTrack.innerHTML = '';
  const allBtn = document.createElement('button');
  allBtn.type = 'button';
  allBtn.className = `month-btn${activeMonth === null ? ' is-active' : ''}`;
  allBtn.textContent = '全年';
  allBtn.addEventListener('click', () => { activeMonth = null; applyFilters(); });
  monthsTrack.appendChild(allBtn);

  for (let m = 1; m <= 12; m += 1) {
    const has = EVENTS_2026.some((e) => e.month === m && (activeCategory === 'all' || e.category === activeCategory));
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `month-btn${has ? ' has-events' : ''}${activeMonth === m ? ' is-active' : ''}`;
    btn.textContent = `${m}月`;
    btn.addEventListener('click', () => {
      activeMonth = activeMonth === m ? null : m;
      applyFilters();
      const first = getFilteredEvents()[0];
      if (first && activeMonth !== null) selectEvent(first.id);
    });
    monthsTrack.appendChild(btn);
  }
}

function renderDirectory(): void {
  const q = searchQuery.trim().toLowerCase();
  const list = getFilteredEvents().filter((ev) => {
    if (!q) return true;
    return (
      ev.title.toLowerCase().includes(q) ||
      ev.location.toLowerCase().includes(q) ||
      ev.summary.toLowerCase().includes(q) ||
      ev.tags.some((t) => t.toLowerCase().includes(q)) ||
      CATEGORY_MAP[ev.category].label.toLowerCase().includes(q)
    );
  });
  dirCount.textContent = `共 ${list.length} 条 · 点击直接聚焦`;
  dirList.innerHTML = '';
  for (const ev of list) {
    const meta = CATEGORY_MAP[ev.category];
    const item = document.createElement('button');
    item.type = 'button';
    item.className = `dir-item${ev.id === selectedId ? ' is-selected' : ''}`;
    item.innerHTML = `
      <div class="dir-item-top">
        <span style="color:${meta.color};font-weight:700">${meta.label}</span>
        <span class="tabular" style="opacity:.68">${ev.date}</span>
      </div>
      <strong>${ev.title}</strong>
    `;
    item.addEventListener('click', () => {
      selectEvent(ev.id);
      if (window.innerWidth <= 720) dirDrawer.hidden = true;
    });
    dirList.appendChild(item);
  }
}

function formatHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '查看原文';
  }
}

function selectEvent(id: string | null): void {
  tooltip.hidden = true;
  selectedId = id;
  if (!id) {
    evMediaVideo.pause();
    eventBackdrop.hidden = true;
    eventCard.hidden = true;
    views[activeTemplate]?.setSelectedEvent(null, false);
    renderDirectory();
    return;
  }
  const filtered = getFilteredEvents();
  const list = filtered.some((e) => e.id === id) ? filtered : EVENTS_2026;
  const idx = list.findIndex((e) => e.id === id);
  const ev = list[idx >= 0 ? idx : 0];
  const meta = CATEGORY_MAP[ev.category];

  const media = OFFICIAL_MEDIA_MAP[ev.id];
  evMediaVideo.pause();
  const hasLocal = media?.status === 'verified_local' && Boolean(media.localPath);
  if (hasLocal && media?.localPath) {
    evMediaWrap.hidden = false;
    evStageEmpty.hidden = true;
    evMediaCredit.textContent = `${media.credit} · ${LICENSE_META[media.licenseNote].label.split(' · ')[0]}`;
    evMediaFull.href = media.officialPageUrl;
    if (media.localPath.endsWith('.mp4') || media.type === 'video' && /\.(mp4|webm|gif)$/i.test(media.localPath)) {
      evMediaImg.hidden = true;
      evMediaBlur.style.backgroundImage = 'none';
      if (/\.gif$/i.test(media.localPath)) {
        evMediaVideo.hidden = true;
        evMediaImg.hidden = false;
        evMediaImg.src = media.localPath;
        evMediaBlur.style.backgroundImage = `url('${media.localPath}')`;
      } else {
        evMediaVideo.hidden = false;
        evMediaVideo.src = media.localPath;
        evMediaVideo.play().catch(() => {});
      }
    } else {
      evMediaVideo.hidden = true;
      evMediaVideo.removeAttribute('src');
      evMediaImg.hidden = false;
      evMediaImg.src = media.localPath;
      evMediaImg.alt = `${ev.title} — ${media.credit}`;
      evMediaBlur.style.backgroundImage = `url('${media.localPath}')`;
    }
  } else {
    evMediaWrap.hidden = true;
    evStageEmpty.hidden = false;
    evMediaCredit.textContent = '';
    evMediaBlur.style.backgroundImage = 'none';
    evMediaFull.href = '#';
    evMediaImg.hidden = true;
    evMediaImg.removeAttribute('src');
    evMediaImg.alt = '';
    evMediaVideo.hidden = true;
    evMediaVideo.removeAttribute('src');
  }

  if (media) {
    const lic = LICENSE_META[media.licenseNote];
    evOffType.textContent = media.type === 'video' ? '🎬 官方视频推荐' : '🖼 官方图片推荐';
    evOffLicense.textContent = lic.label;
    evOffLicense.className = `ev-off-lic ${lic.badgeClass}`;
    evOffShot.textContent = media.recommendedShot;
    evOffCredit.textContent = `署名：${media.credit}`;
    evOffLinkStage.href = media.officialPageUrl;
    evOffLink.href = media.officialPageUrl;
    evOffLink.textContent = `${formatHost(media.officialPageUrl)} ↗`;
    if (media.videoUrl) {
      evVideoBtnStage.hidden = false;
      evVideoBtnStage.href = media.videoUrl;
      evVideoRow.hidden = false;
      evVideoLink.href = media.videoUrl;
      evVideoLink.textContent = `▶ ${formatHost(media.videoUrl)} 视频直达 ↗`;
    } else {
      evVideoBtnStage.hidden = true;
      evVideoRow.hidden = true;
    }
  }

  evCatBadge.textContent = meta.label;
  evCatBadge.style.background = meta.color;
  evDate.textContent = ev.displayDate;
  evTitle.textContent = ev.title;
  evLocationText.textContent = `${ev.location}（${ev.lat.toFixed(1)}°, ${ev.lng.toFixed(1)}°）`;
  evHighlight.textContent = ev.highlight;
  evSummary.textContent = ev.summary;
  evTags.innerHTML = ev.tags.map((t) => `<span class="ev-tag"># ${t}</span>`).join('');
  evSourceLink.textContent = `${ev.sourceName} · ${formatHost(ev.sourceUrl)} ↗`;
  evSourceLink.href = ev.sourceUrl;
  evIndex.textContent = `${idx + 1} / ${list.length}`;

  eventBackdrop.hidden = false;
  eventCard.hidden = false;
  views[activeTemplate]?.setSelectedEvent(ev.id, true);
  renderDirectory();
}

function stepEvent(delta: number): void {
  const list = getFilteredEvents();
  if (list.length === 0) return;
  const curIdx = list.findIndex((e) => e.id === selectedId);
  const nextIdx = curIdx < 0 ? 0 : (curIdx + delta + list.length) % list.length;
  selectEvent(list[nextIdx].id);
}

function applyFilters(): void {
  tooltip.hidden = true;
  for (const v of Object.values(views)) {
    v?.setFilters(activeCategory, activeMonth);
  }
  renderCategories();
  renderMonths();
  renderDirectory();
  if (selectedId && !getFilteredEvents().some((e) => e.id === selectedId)) {
    selectedId = null;
    eventBackdrop.hidden = true;
    eventCard.hidden = true;
    views[activeTemplate]?.setSelectedEvent(null, false);
  }
}

function stopAutoplay(): void {
  if (autoplayTimer !== null) {
    window.clearInterval(autoplayTimer);
    autoplayTimer = null;
  }
  playBtn.classList.remove('is-playing');
  iconPlay.hidden = false;
  iconPause.hidden = true;
  autoplayLabel.textContent = '全年回放';
}

function toggleAutoplay(): void {
  if (autoplayTimer !== null) {
    stopAutoplay();
    return;
  }
  playBtn.classList.add('is-playing');
  iconPlay.hidden = true;
  iconPause.hidden = false;
  autoplayLabel.textContent = '暂停回放';
  stepEvent(selectedId ? 1 : 0);
  autoplayTimer = window.setInterval(() => stepEvent(1), 4200);
}

// Event Bindings
templateBtns.forEach((btn) => {
  btn.addEventListener('click', () => switchTemplate(btn.dataset.tpl as TemplateId));
});
themeToggle.addEventListener('click', (e) => {
  e.stopPropagation();
  const open = themeMenu.hidden;
  themeMenu.hidden = !open;
  themeToggle.setAttribute('aria-expanded', String(open));
});
document.addEventListener('click', (e) => {
  if (!themeMenu.hidden && !themeMenu.contains(e.target as Node) && e.target !== themeToggle) {
    themeMenu.hidden = true;
    themeToggle.setAttribute('aria-expanded', 'false');
  }
});

el('#btn-card-close').addEventListener('click', () => { stopAutoplay(); selectEvent(null); });
eventBackdrop.addEventListener('click', () => { stopAutoplay(); selectEvent(null); });
el('#btn-ev-prev').addEventListener('click', () => { stopAutoplay(); stepEvent(-1); });
el('#btn-ev-next').addEventListener('click', () => { stopAutoplay(); stepEvent(1); });
el('#btn-list-toggle').addEventListener('click', () => {
  tooltip.hidden = true;
  dirDrawer.hidden = !dirDrawer.hidden;
  if (!dirDrawer.hidden) renderDirectory();
});
el('#btn-dir-close').addEventListener('click', () => { dirDrawer.hidden = true; });
dirSearch.addEventListener('input', () => { searchQuery = dirSearch.value; renderDirectory(); });
el('#btn-reset-view').addEventListener('click', () => {
  stopAutoplay();
  activeCategory = 'all';
  activeMonth = null;
  selectedId = null;
  eventBackdrop.hidden = true;
  eventCard.hidden = true;
  for (const v of Object.values(views)) {
    v?.setFilters('all', null);
  }
  views[activeTemplate]?.resetView();
  renderCategories();
  renderMonths();
  renderDirectory();
});
playBtn.addEventListener('click', toggleAutoplay);
el('#btn-source-note').addEventListener('click', () => { infoModal.hidden = false; });
el('#btn-info-close').addEventListener('click', () => { infoModal.hidden = true; });

window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement) return;
  if (e.code === 'ArrowRight') { stopAutoplay(); stepEvent(1); }
  else if (e.code === 'ArrowLeft') { stopAutoplay(); stepEvent(-1); }
  else if (e.code === 'Escape') {
    stopAutoplay();
    infoModal.hidden = true;
    dirDrawer.hidden = true;
    themeMenu.hidden = true;
    selectEvent(null);
  }
});

// QA hooks
(window as unknown as Record<string, unknown>).__GLOBE_QA__ = {
  getDiagnostics: () => ({ ...globeView.getDiagnostics(), activeTemplate, theme: currentTheme.id }),
  selectEvent: (id: string) => selectEvent(id),
  setCategory: (cat: EventCategory | 'all') => { activeCategory = cat; applyFilters(); },
  setTemplate: (tpl: TemplateId) => switchTemplate(tpl),
  setTheme: (id: ThemeId) => setTheme(id),
  getEventScreenPoint: (id: string) => globeView.getEventScreenPoint(id),
  resetView: () => el('#btn-reset-view').click(),
};

el('#brand-count-badge').textContent = `2026 年度档案 · ${EVENTS_2026.length} 件核查事件`;
el('#info-total-count').textContent = `${EVENTS_2026.length} 件 2026 年全球大事件`;
applyThemeCss(currentTheme);
renderCategories();
renderMonths();
renderDirectory();
