import { CATEGORY_MAP, type EventCategory, type GlobalEvent2026 } from '../data/events2026';
import { LICENSE_META, OFFICIAL_MEDIA_MAP } from '../data/officialMedia';
import type { GlobeTheme } from '../data/themes';
import { MARKET_BARS_2026, type SceneViewController, type ViewCallbacks } from './ViewTypes';

export class EditorialMagazineView implements SceneViewController {
  private activeCategory: EventCategory | 'all' = 'all';
  private activeMonth: number | null = null;
  private selectedId: string | null = null;

  constructor(
    private readonly container: HTMLElement,
    private readonly events: GlobalEvent2026[],
    private readonly callbacks: ViewCallbacks,
  ) {
    this.render();
  }

  setFilters(category: EventCategory | 'all', month: number | null): void {
    this.activeCategory = category;
    this.activeMonth = month;
    this.render();
  }

  setSelectedEvent(eventId: string | null, scrollIntoView = false): void {
    this.selectedId = eventId;
    this.container.querySelectorAll('.mag-card').forEach((card) => {
      const id = (card as HTMLElement).dataset.eventId;
      card.classList.toggle('is-selected', id === eventId);
    });
    if (scrollIntoView && eventId) {
      const node = this.container.querySelector<HTMLElement>(`.mag-card[data-event-id="${eventId}"]`);
      node?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  setTheme(_theme: GlobeTheme): void {
    // Magazine view inherits live CSS variables automatically!
  }

  resetView(): void {
    this.activeCategory = 'all';
    this.activeMonth = null;
    this.selectedId = null;
    this.render();
    this.container.scrollTo({ top: 0, behavior: 'smooth' });
  }

  setActive(active: boolean): void {
    this.container.hidden = !active;
  }

  private render(): void {
    const filtered = this.events.filter((ev) => {
      const catOk = this.activeCategory === 'all' || ev.category === this.activeCategory;
      const monthOk = this.activeMonth === null || ev.month === this.activeMonth;
      return catOk && monthOk;
    });

    const maxAbs = 24;
    const barsHtml = MARKET_BARS_2026.map((b) => {
      const widthPct = Math.min(100, (Math.abs(b.pct) / maxAbs) * 100);
      const pos = b.pct >= 0;
      return `
        <div class="mkt-row">
          <div class="mkt-meta"><strong>${b.label}</strong><span>${b.region}</span></div>
          <div class="mkt-track">
            <div class="mkt-zero"></div>
            <div class="mkt-bar ${pos ? 'is-up' : 'is-down'}" style="${pos ? `left:50%;width:${widthPct * 0.5}%` : `right:50%;width:${widthPct * 0.5}%`}"></div>
          </div>
          <div class="mkt-val tabular ${pos ? 'is-up' : 'is-down'}">${pos ? '+' : ''}${b.pct.toFixed(1)}%</div>
        </div>`;
    }).join('');

    // Group events by month
    const byMonth = new Map<number, GlobalEvent2026[]>();
    for (const ev of filtered) {
      const list = byMonth.get(ev.month) ?? [];
      list.push(ev);
      byMonth.set(ev.month, list);
    }

    const monthsHtml = Array.from(byMonth.entries())
      .sort(([a], [b]) => a - b)
      .map(([month, list]) => {
        const cards = list
          .map((ev) => {
            const cat = CATEGORY_MAP[ev.category];
            const media = OFFICIAL_MEDIA_MAP[ev.id];
            const hasLocal = media?.status === 'verified_local' && Boolean(media.localPath);
            const licLabel = media ? LICENSE_META[media.licenseNote].label.split(' · ')[0] : '待核验';
            const mediaTypeLabel = media?.type === 'video' ? '官方视频' : '官方图片';
            const pillText = media?.mediaTag || (media?.licenseNote === 'verified_chart' ? '数据图表' : '官方实拍');
            const headBlock = hasLocal
              ? `<div class="mag-thumb" style="background-image:url('${media!.localPath}')">
                   <span class="mag-cat" style="background:${cat.color}">${cat.label}</span>
                   <span class="mag-photo-pill">${pillText}</span>
                 </div>`
              : `<div class="mag-card-strip" style="border-top:3px solid ${cat.color}">
                   <span class="mag-cat-inline" style="background:${cat.color}">${cat.label}</span>
                   <span class="mag-media-badge">${mediaTypeLabel} · ${licLabel}</span>
                 </div>`;
            return `
              <button type="button" class="mag-card${ev.id === this.selectedId ? ' is-selected' : ''}" data-event-id="${ev.id}">
                ${headBlock}
                <div class="mag-card-body">
                  <div class="mag-date tabular">${ev.displayDate} · ${ev.location}</div>
                  <h3>${ev.title}</h3>
                  <div class="mag-highlight">${ev.highlight}</div>
                  <p>${ev.summary}</p>
                </div>
              </button>`;
          })
          .join('');

        return `
          <section class="mag-month-section">
            <div class="mag-month-rail">
              <span class="mag-month-num tabular">${String(month).padStart(2, '0')}</span>
              <span class="mag-month-label">${month} 月</span>
              <span class="mag-month-count">${list.length} 件</span>
            </div>
            <div class="mag-grid">${cards}</div>
          </section>`;
      })
      .join('');

    this.container.innerHTML = `
      <div class="mag-inner">
        <section class="mag-hero">
          <div class="mag-kicker">2026 ANNUAL CHRONICLE · 杂志长卷视图</div>
          <h2>这一年，世界如何加速转向</h2>
          <p>汇集 ${filtered.length} 件跨政治外交、AI 科技、全球股市、航天、体育、军事与 ACG 的真实里程碑。点击任意图文卡片查看核查摘要与原始来源。</p>
          <div class="mag-stat-strip">
            <div><strong>${this.events.length}</strong><span>核查事件</span></div>
            <div><strong>7</strong><span>核心领域</span></div>
            <div><strong>99 次</strong><span>中国航天发射</span></div>
            <div><strong>+21.9%</strong><span>KOSPI 领跑亚太</span></div>
          </div>
        </section>

        <section class="mag-markets">
          <div class="mag-sec-head">
            <h3>2026 全球主要股指参考表现（年末跟踪）</h3>
            <span>数据口径：截至 2026 年 12 月下旬公开跟踪统计</span>
          </div>
          <div class="mkt-chart">${barsHtml}</div>
        </section>

        ${monthsHtml || '<div class="mag-empty">当前筛选条件下暂无事件，请切换分类或月份。</div>'}
      </div>
    `;

    this.container.querySelectorAll<HTMLButtonElement>('.mag-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.eventId;
        const ev = this.events.find((e) => e.id === id);
        if (ev) this.callbacks.onSelectEvent(ev);
      });
    });
  }

  dispose(): void {
    this.container.innerHTML = '';
  }
}
