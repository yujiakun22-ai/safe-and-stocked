import { ITEM_THUMB_URLS } from '../three/itemThumbnails';
import { sfx } from '../audio/sfx';
import { CONTAINER_MAP, SAFE_HOUSE_CONTAINERS } from '../data/containers';
import { CATEGORY_LABELS, ITEM_MAP, ITEMS, type ContainerKind, type ItemId } from '../data/items';
import { SAFE_HOUSE_ROOMS, type RoomId } from '../data/rooms';
import { gameEvents } from '../events/gameEvents';
import { gameStore, type DerivedMetrics, type GameState } from '../state/gameStore';

type RoomEventSource = 'peephole' | 'radio';

export class UIController {
  private activeContainerId: string | null = null;
  private activePhoneTab: 'shop' | 'sell' = 'shop';
  private activeRoomFocus: RoomId | 'overview' = 'overview';
  private activeRoomEventSource: RoomEventSource | null = null;
  private lastSafeDays = -1;

  private elPhasePill = document.getElementById('phase-pill')!;
  private elSafeDaysCard = document.getElementById('safe-days-card')!;
  private elStatDays = document.getElementById('stat-days')!;
  private elStatPower = document.getElementById('stat-power')!;
  private elStatWater = document.getElementById('stat-water')!;
  private elStatMood = document.getElementById('stat-mood')!;
  private elStatCodex = document.getElementById('stat-codex')!;
  private elStatCash = document.getElementById('stat-cash')!;
  private elCashPill = document.getElementById('cash-pill')!;
  private elCartPill = document.getElementById('cart-pill')!;
  private elStatCart = document.getElementById('stat-cart')!;

  private elRoomNavBar = document.getElementById('room-nav-bar')!;

  private elInspectorPanel = document.getElementById('inspector-panel')!;
  private elInspectorTabs = document.getElementById('inspector-tabs')!;
  private elInspectorTitle = document.getElementById('inspector-title')!;
  private elInspectorSubtitle = document.getElementById('inspector-subtitle')!;
  private elInspectorCabinet = document.getElementById('inspector-cabinet')!;
  private elInspectorTiers = document.getElementById('inspector-tiers')!;
  private elInspectorFillLabel = document.getElementById('inspector-fill-label')!;
  private elInspectorFillBadge = document.getElementById('inspector-fill-badge')!;
  private elInspectorFillBar = document.getElementById('inspector-fill-bar')!;
  private elInspectorHover = document.getElementById('inspector-hover-detail')!;

  private elPhoneModal = document.getElementById('phone-modal')!;
  private elPhoneStatusLine = document.getElementById('phone-status-line')!;
  private elPhoneContent = document.getElementById('phone-content')!;
  private elPhonePendingInfo = document.getElementById('phone-pending-info')!;
  private elPhoneCashInfo = document.getElementById('phone-cash-info')!;

  private elCodexModal = document.getElementById('codex-modal')!;
  private elCodexSummary = document.getElementById('codex-summary-line')!;
  private elCodexGrid = document.getElementById('codex-grid')!;

  private elRoomEventModal = document.getElementById('room-event-modal')!;
  private elRoomEventBox = document.getElementById('room-event-box')!;
  private elRoomEventEmoji = document.getElementById('room-event-emoji')!;
  private elRoomEventTitle = document.getElementById('room-event-title')!;
  private elRoomEventSubtitle = document.getElementById('room-event-subtitle')!;
  private elRoomEventVisual = document.getElementById('room-event-visual')!;
  private elRoomEventTag = document.getElementById('room-event-tag')!;
  private elRoomEventStatus = document.getElementById('room-event-status')!;
  private elRoomEventSceneIcon = document.getElementById('room-event-scene-icon')!;
  private elRoomEventNarrative = document.getElementById('room-event-narrative')!;
  private elBtnRoomEventRefuse = document.getElementById('btn-room-event-refuse') as HTMLButtonElement;
  private elBtnRoomEventBarter = document.getElementById('btn-room-event-barter') as HTMLButtonElement;

  private elContextHint = document.getElementById('context-hint-text')!;
  private elSceneBadge = document.getElementById('scene-badge')!;
  private elBtnTravel = document.getElementById('btn-travel') as HTMLButtonElement;
  private elBtnStockAll = document.getElementById('btn-stock-all') as HTMLButtonElement;
  private elBtnPhone = document.getElementById('btn-phone') as HTMLButtonElement;
  private elBtnSound = document.getElementById('btn-sound') as HTMLButtonElement;

  private elToastStack = document.getElementById('toast-stack')!;
  private elDayBanner = document.getElementById('day-banner')!;
  private elDayBannerTag = document.getElementById('day-banner-tag')!;
  private elDayBannerTitle = document.getElementById('day-banner-title')!;
  private elDayBannerDesc = document.getElementById('day-banner-desc')!;

  constructor() {
    this.buildRoomNavBar();
    this.bindEvents();
    gameStore.setToastHandler((msg) => this.showToast(msg));

    gameStore.subscribe((state, metrics) => {
      this.renderHUD(state, metrics);
      if (this.activeContainerId) {
        this.renderInspector(this.activeContainerId);
      }
      if (!this.elPhoneModal.classList.contains('hidden')) {
        this.renderPhoneModal();
      }
      if (!this.elCodexModal.classList.contains('hidden')) {
        this.renderCodexModal();
      }
    });

    gameEvents.on('textures-ready', () => {
      // Auto-open double-door freezer close-up on start? Keep canvas clean until clicked, or render tabs ready!
      this.buildInspectorTabs();
      // Open Double-Door Freezer #1 by default on wide screens so the signature visual contrast shines immediately!
      if (window.innerWidth >= 1060) {
        this.openInspector('freezer_1');
      }
    });

    gameEvents.on('open-inspector', (containerId) => this.openInspector(containerId));
    gameEvents.on('close-inspector', () => this.closeInspector());
    gameEvents.on('focus-room', (roomId) => this.setActiveRoomPill(roomId));
    gameEvents.on('open-room-event', ({ source }) => this.openRoomEventModal(source));
    gameEvents.on('context-hint', (text) => {
      this.elContextHint.textContent = text;
    });
  }

  private bindEvents(): void {
    this.elBtnStockAll.addEventListener('click', () => {
      if (gameStore.getState().currentScene !== 'SafeHouseScene') {
        this.showToast('请先推车返回安全屋，再一键分拣上架！');
        return;
      }
      gameEvents.emit('trigger-stock-all');
    });

    this.elBtnPhone.addEventListener('click', () => this.togglePhoneModal());
    document.getElementById('btn-close-phone')!.addEventListener('click', () => {
      this.elPhoneModal.classList.add('hidden');
    });

    document.getElementById('btn-codex')!.addEventListener('click', () => this.toggleCodexModal());
    document.getElementById('btn-close-codex')!.addEventListener('click', () => {
      this.elCodexModal.classList.add('hidden');
    });

    document.getElementById('btn-close-room-event')!.addEventListener('click', () => this.closeRoomEventModal());
    this.elRoomEventModal.addEventListener('click', (e) => {
      if (e.target === this.elRoomEventModal) {
        this.closeRoomEventModal();
      }
    });
    this.elBtnRoomEventRefuse.addEventListener('click', () => this.handleRoomEventAction('refuse'));
    this.elBtnRoomEventBarter.addEventListener('click', () => this.handleRoomEventAction('barter'));

    document.getElementById('btn-close-inspector')!.addEventListener('click', () => this.closeInspector());

    document.getElementById('btn-next-day')!.addEventListener('click', () => {
      const info = gameStore.advanceDay();
      sfx.playFullChime();
      this.showDayBanner(
        info.day < 0 ? `DAY ${info.day} · 倒计时` : `DAY ${info.day} · 末日生存`,
        info.headline,
        info.description
      );
      gameEvents.emit('day-advanced', info);
    });

    this.elDayBanner.addEventListener('click', () => {
      this.elDayBanner.classList.add('hidden');
    });

    this.elBtnTravel.addEventListener('click', () => {
      sfx.playOpenFridge();
      const target =
        gameStore.getState().currentScene === 'SafeHouseScene' ? 'SupermarketScene' : 'SafeHouseScene';
      gameEvents.emit('travel-scene', target);
    });

    this.elBtnSound.addEventListener('click', () => {
      const muted = sfx.toggleMute();
      this.elBtnSound.textContent = muted ? '🔇' : '🔊';
    });

    document.getElementById('btn-reset')!.addEventListener('click', () => {
      this.closeRoomEventModal();
      this.setActiveRoomPill('overview');
      gameStore.resetGame();
      this.showToast('↺ 已重置存档，重新开始末日前 3 天疯狂囤货！');
      gameEvents.emit('game-reset');
    });

    document.querySelectorAll('.phone-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = (btn as HTMLElement).dataset.tab as 'shop' | 'sell';
        this.activePhoneTab = tab;
        document.querySelectorAll('.phone-tab').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.renderPhoneModal();
      });
    });

    // Global keyboard shortcuts (P = Phone, Tab = Codex, Esc = Close modals/inspector)
    window.addEventListener('keydown', (e) => {
      if (e.key === 'p' || e.key === 'P') {
        e.preventDefault();
        this.togglePhoneModal();
      } else if (e.key === 'Tab') {
        e.preventDefault();
        this.toggleCodexModal();
      } else if (e.key === 'Escape') {
        if (!this.elDayBanner.classList.contains('hidden')) {
          this.elDayBanner.classList.add('hidden');
        } else if (!this.elRoomEventModal.classList.contains('hidden')) {
          this.closeRoomEventModal();
        } else if (!this.elPhoneModal.classList.contains('hidden')) {
          this.elPhoneModal.classList.add('hidden');
        } else if (!this.elCodexModal.classList.contains('hidden')) {
          this.elCodexModal.classList.add('hidden');
        } else if (this.activeContainerId) {
          this.closeInspector();
        }
      }
    });
  }

  private renderHUD(state: GameState, metrics: DerivedMetrics): void {
    const isApoc = state.phase === 'apocalypse';
    this.elPhasePill.textContent = isApoc ? `Day ${state.day} · 末日降临` : `Day ${state.day} · 灾前疯抢`;
    this.elPhasePill.className = `phase-pill ${isApoc ? 'phase-apoc' : 'phase-pre'}`;

    this.elStatDays.textContent = `${metrics.comfortableDays.toFixed(1)} 天`;
    if (this.lastSafeDays >= 0 && metrics.comfortableDays > this.lastSafeDays) {
      this.elSafeDaysCard.classList.remove('stat-pulse');
      void this.elSafeDaysCard.offsetWidth;
      this.elSafeDaysCard.classList.add('stat-pulse');
    }
    this.lastSafeDays = metrics.comfortableDays;

    this.elStatPower.textContent = `${metrics.powerDays.toFixed(1)}天`;
    this.elStatWater.textContent = `${metrics.waterDays.toFixed(1)}天`;
    this.elStatMood.textContent = `${state.mood}%`;
    this.elStatCodex.textContent = `${metrics.discoveredCount}/${metrics.totalItemsCount}`;
    this.elStatCash.textContent = state.cash.toLocaleString('zh-CN');
    this.elCashPill.style.opacity = isApoc ? '0.55' : '1';

    this.elStatCart.textContent = `${metrics.cartCount} / ${state.cartCapacity}`;
    this.elCartPill.classList.toggle('cart-has-items', metrics.cartCount > 0);

    const inHome = state.currentScene === 'SafeHouseScene';
    this.elSceneBadge.textContent = inHome
      ? isApoc
        ? '🏠 暖光安全屋（门外雨夜丧尸）'
        : '🏠 温馨安全屋（备灾改造中）'
      : isApoc
        ? '⚠️ 破败超市（零元购模式）'
        : '🛒 社区仓储大超市（扫货中）';
    this.elBtnTravel.textContent = inHome
      ? isApoc
        ? '⚠️ 外出零元购'
        : '🛒 前往超市'
      : '🏠 返回安全屋';
    this.elBtnStockAll.disabled = !inHome;
    this.elRoomNavBar.classList.toggle('hidden', !inHome);
    if (!inHome && !this.elRoomEventModal.classList.contains('hidden')) {
      this.closeRoomEventModal();
    }
  }

  private buildRoomNavBar(): void {
    this.elRoomNavBar.innerHTML = '';

    const overviewBtn = document.createElement('button');
    overviewBtn.type = 'button';
    overviewBtn.className = 'room-nav-pill room-nav-overview';
    overviewBtn.dataset.room = 'overview';
    overviewBtn.style.setProperty('--room-glow', '#ffca63');
    overviewBtn.title = '全景鸟瞰 8 室末日堡垒';
    overviewBtn.textContent = '🏰 全景';
    overviewBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      sfx.playOpenFridge();
      this.setActiveRoomPill('overview');
      gameEvents.emit('focus-room', 'overview');
    });
    this.elRoomNavBar.appendChild(overviewBtn);

    for (const room of SAFE_HOUSE_ROOMS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'room-nav-pill';
      btn.dataset.room = room.id;
      btn.style.setProperty('--room-glow', room.glowHex);
      btn.title = `${room.icon} ${room.name} — ${room.description}`;

      const dot = document.createElement('span');
      dot.className = 'room-glow-dot';
      dot.style.background = room.glowHex;
      dot.style.boxShadow = `0 0 8px ${room.glowHex}`;

      const label = document.createElement('span');
      label.textContent = /^\d+\./.test(room.shortName)
        ? room.shortName
        : `${room.index}.${room.shortName}`;

      btn.appendChild(dot);
      btn.appendChild(label);
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        sfx.playPop(room.index);
        this.setActiveRoomPill(room.id);
        gameEvents.emit('focus-room', room.id);
      });
      this.elRoomNavBar.appendChild(btn);
    }

    this.setActiveRoomPill(this.activeRoomFocus);
  }

  private setActiveRoomPill(roomId: RoomId | 'overview'): void {
    this.activeRoomFocus = roomId;
    this.elRoomNavBar.querySelectorAll('.room-nav-pill').forEach((el) => {
      el.classList.toggle('active', (el as HTMLElement).dataset.room === roomId);
    });
  }

  private buildInspectorTabs(): void {
    this.elInspectorTabs.innerHTML = '';
    for (const c of SAFE_HOUSE_CONTAINERS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'inspector-tab';
      btn.dataset.cid = c.id;
      btn.title = `${c.name} · ${c.subtitle}`;
      btn.textContent = c.shortName;
      btn.addEventListener('click', () => {
        sfx.playOpenFridge();
        this.openInspector(c.id);
      });
      this.elInspectorTabs.appendChild(btn);
    }
  }

  public openInspector(containerId: string): void {
    this.activeContainerId = containerId;
    this.elInspectorPanel.classList.remove('hidden');
    this.renderInspector(containerId);
    // Notify Phaser scale manager after layout reflow
    requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
  }

  public closeInspector(): void {
    this.activeContainerId = null;
    this.elInspectorPanel.classList.add('hidden');
    requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
  }

  private renderInspector(containerId: string): void {
    const def = CONTAINER_MAP[containerId];
    if (!def) return;
    const state = gameStore.getState();
    const stock = state.containers[containerId] ?? {};
    const used = gameStore.getContainerCount(containerId);
    const pct = Math.min(100, Math.round((used / def.capacity) * 100));

    // Active tab highlight
    this.elInspectorTabs.querySelectorAll('.inspector-tab').forEach((el) => {
      el.classList.toggle('active', (el as HTMLElement).dataset.cid === containerId);
    });

    this.elInspectorTitle.textContent = def.name;
    this.elInspectorSubtitle.textContent = def.subtitle;

    // Apply visual cabinet shell class
    const shellMap: Record<ContainerKind, string> = {
      freezer: 'cabinet-freezer',
      dry: 'cabinet-dry',
      snack: 'cabinet-snack',
      water: 'cabinet-water',
      hardware: 'cabinet-hardware',
      med: 'cabinet-med',
      bath: 'cabinet-bath',
    };
    this.elInspectorCabinet.className = `cabinet-shell ${shellMap[def.kind]}`;

    // Render auto-arranged high-detail big-pixel shelf tiers!
    this.elInspectorTiers.innerHTML = '';
    def.rows.forEach((rowTitle, rowIndex) => {
      const tierEl = document.createElement('div');
      tierEl.className = 'shelf-tier';

      const labelEl = document.createElement('span');
      labelEl.className = 'shelf-tier-label';
      labelEl.textContent = rowTitle;
      tierEl.appendChild(labelEl);

      const itemsRow = document.createElement('div');
      itemsRow.className = 'shelf-tier-items';

      // Gather all items belonging to this tier & expand into satisfying visual rows (up to 6 crisp sprites across!)
      const rowEntries = Object.entries(stock)
        .filter(([id, qty]) => (qty ?? 0) > 0 && ITEM_MAP[id as ItemId]?.shelfRow === rowIndex)
        .map(([id, qty]) => ({ id: id as ItemId, qty: qty ?? 0 }));

      if (rowEntries.length === 0) {
        const emptyHint = document.createElement('div');
        emptyHint.className = 'shelf-empty-hint';
        emptyHint.textContent = '空层板 · 等待自动填满';
        itemsRow.appendChild(emptyHint);
      } else {
        const maxVisualSlots = 4;
        const totalRowQty = rowEntries.reduce((s, e) => s + e.qty, 0);
        let usedSlots = 0;

        rowEntries.forEach((entry, entryIdx) => {
          const defItem = ITEM_MAP[entry.id];
          const remainingEntries = rowEntries.length - entryIdx - 1;
          const maxForThis = Math.max(1, maxVisualSlots - usedSlots - remainingEntries);
          const share = Math.max(
            1,
            Math.min(entry.qty, maxForThis, Math.round((entry.qty / totalRowQty) * maxVisualSlots))
          );
          usedSlots += share;

          for (let i = 0; i < share; i++) {
            const slot = document.createElement('div');
            slot.className = 'shelf-item-slot';

            const img = document.createElement('img');
            img.className = 'thumb-3d';
            img.src = ITEM_THUMB_URLS[entry.id] ?? '';
            img.alt = defItem.name;
            slot.appendChild(img);

            // Show total stack count badge on the last visual icon of this item group
            if (i === share - 1) {
              const qtyBadge = document.createElement('span');
              qtyBadge.className = 'shelf-item-qty';
              qtyBadge.textContent = `×${entry.qty}`;
              slot.appendChild(qtyBadge);
            }

            slot.addEventListener('mouseenter', () => {
              this.elInspectorHover.innerHTML = `<strong>${defItem.name} ×${entry.qty}</strong> · ${defItem.description}`;
            });

            itemsRow.appendChild(slot);
          }
        });
      }

      const plank = document.createElement('div');
      plank.className = 'shelf-plank';

      tierEl.appendChild(itemsRow);
      tierEl.appendChild(plank);
      this.elInspectorTiers.appendChild(tierEl);
    });

    // Update fill progress footer
    this.elInspectorFillLabel.textContent = `满仓进度 ${used} / ${def.capacity} (${pct}%)`;
    this.elInspectorFillBar.style.width = `${pct}%`;

    const tier = gameStore.getContainerFillTier(containerId);
    const tierLabels = ['空置', '初具规模', '充盈安心', '★ 满溢爆仓'];
    this.elInspectorFillBadge.textContent = tierLabels[tier];
    this.elInspectorFillBadge.classList.toggle('full', tier >= 3);
  }

  private togglePhoneModal(): void {
    const isHidden = this.elPhoneModal.classList.contains('hidden');
    if (isHidden) {
      this.elCodexModal.classList.add('hidden');
      this.closeRoomEventModal();
      this.elPhoneModal.classList.remove('hidden');
      this.renderPhoneModal();
    } else {
      this.elPhoneModal.classList.add('hidden');
    }
  }

  private renderPhoneModal(): void {
    const state = gameStore.getState();
    const isApoc = state.phase === 'apocalypse';

    this.elPhoneStatusLine.textContent = isApoc
      ? '⚠️ 信号中断：全城快递已停运，末日后请前往破败超市免费“零元购”补货！'
      : '灾前倒计时极速仓配：可一键“闪电直达门口”立刻拆箱，也可选普通次日达！';
    this.elPhonePendingInfo.textContent = `门口待拆：${state.porchBoxes.length} 箱 · 次日待送：${state.pendingTomorrowBoxes.length} 箱`;
    this.elPhoneCashInfo.textContent = `可用资金：¥${state.cash.toLocaleString('zh-CN')}`;

    this.elPhoneContent.innerHTML = '';

    if (this.activePhoneTab === 'shop') {
      // Showcase curated bulk hoarder bundles
      const featured: ItemId[] = [
        'iced_cola',
        'beef_rolls',
        'luncheon_meat',
        'self_hotpot',
        'rice_sack',
        'instant_noodles',
        'water_case',
        'water_jug',
        'cat_food',
        'cat_can',
        'gas_can',
        'battery_pack',
        'toilet_paper',
        'shampoo_set',
        'antibiotics',
        'fluffy_towel',
      ];

      for (const id of featured) {
        const item = ITEM_MAP[id];
        if (!item) continue;
        const card = document.createElement('div');
        card.className = 'shop-card';
        card.innerHTML = `
          <img class="thumb-3d" src="${ITEM_THUMB_URLS[id] ?? ''}" alt="${item.name}" />
          <div class="shop-card-info">
            <div class="shop-card-name">${item.name} ×${item.bulkQty}</div>
            <div class="shop-card-desc">${CATEGORY_LABELS[item.category]} · 整箱直配</div>
            <div class="shop-card-price">¥${item.bulkPrice}</div>
          </div>
          <button class="px-btn px-btn-gold px-btn-sm" ${isApoc || state.cash < item.bulkPrice ? 'disabled' : ''}>
            立即下单
          </button>
        `;

        card.querySelector('button')!.addEventListener('click', () => {
          // Deliver straight to doorstep in P0 so the user immediately sees boxes pile up outside!
          const res = gameStore.orderBulkOnline(id, true);
          if (res.ok) {
            sfx.playBuy();
            this.showToast(`📦 已下单【${item.name} ×${item.bulkQty}】！快递箱已闪电送到家门口拆箱区！`);
          } else if (res.reason) {
            this.showToast(res.reason);
          }
        });
        this.elPhoneContent.appendChild(card);
      }
    } else {
      for (const asset of state.luxuryAssets) {
        const card = document.createElement('div');
        card.className = 'shop-card';
        card.innerHTML = `
          <div class="shop-card-info">
            <div class="shop-card-name">💎 ${asset.name}</div>
            <div class="shop-card-desc">${asset.desc}</div>
            <div class="shop-card-price">${asset.sold ? '已变现' : `+¥${asset.value.toLocaleString('zh-CN')}`}</div>
          </div>
          <button class="px-btn px-btn-warm px-btn-sm" ${isApoc || asset.sold ? 'disabled' : ''}>
            ${asset.sold ? '已售出' : '一键变现'}
          </button>
        `;
        card.querySelector('button')!.addEventListener('click', () => {
          const res = gameStore.sellLuxuryAsset(asset.id);
          if (res.ok) {
            sfx.playFullChime();
            this.showToast(`💰 变卖【${res.name}】到账 +¥${res.amount?.toLocaleString('zh-CN')}！去把超市买空吧！`);
          }
        });
        this.elPhoneContent.appendChild(card);
      }
    }
  }

  private toggleCodexModal(): void {
    const isHidden = this.elCodexModal.classList.contains('hidden');
    if (isHidden) {
      this.elPhoneModal.classList.add('hidden');
      this.closeRoomEventModal();
      this.elCodexModal.classList.remove('hidden');
      this.renderCodexModal();
    } else {
      this.elCodexModal.classList.add('hidden');
    }
  }

  private openRoomEventModal(source: RoomEventSource): void {
    this.activeRoomEventSource = source;
    this.elPhoneModal.classList.add('hidden');
    this.elCodexModal.classList.add('hidden');

    const isApoc = gameStore.getState().phase === 'apocalypse';
    if (source === 'peephole') {
      this.elRoomEventBox.className = 'pixel-modal room-event-modal-box event-peephole';
      this.elRoomEventVisual.className = 'room-event-visual visual-peephole';
      this.elRoomEventEmoji.textContent = '👁️';
      this.elRoomEventTitle.textContent = '防盗门猫眼监控';
      this.elRoomEventSubtitle.textContent = '三级防弹猫眼 · 隔门观察气闸外动静';
      this.elRoomEventTag.textContent = 'PEEP-CAM · LIVE';
      this.elRoomEventStatus.textContent = isApoc ? '门外雨夜警戒中' : '气闸门已反锁';
      this.elRoomEventSceneIcon.textContent = '🚪';
      this.elRoomEventNarrative.textContent = isApoc
        ? '雨夜楼道传来急促敲门声！透过防弹猫眼望去，门外站着裹紧雨衣的邻居——既有人想隔门白嫖蹭吃喝，也有靠谱邻居亮出了随身携带的储能电池、复古卡带与消炎药！'
        : '“笃笃笃——”透过三级防盗门猫眼，你看到同层邻居提着大包小包站在楼道口，小声询问能否白借点口粮，或者拿手里的储能电池与医药包和你等价置换。';
      this.elBtnRoomEventRefuse.textContent = '🧊 隔门高冷拒绝白嫖（心情 +6%）';
      this.elBtnRoomEventBarter.textContent =
        '🤝 靠谱邻居以物易物（2份泡面/可乐/卷纸 换 储能电池+卡带+消炎药）';
    } else {
      this.elRoomEventBox.className = 'pixel-modal room-event-modal-box event-radio';
      this.elRoomEventVisual.className = 'room-event-visual visual-radio';
      this.elRoomEventEmoji.textContent = '📻';
      this.elRoomEventTitle.textContent = '复古短波末日电台';
      this.elRoomEventSubtitle.textContent = 'SW 7.2MHz · 避难所加密短波通讯频道';
      this.elRoomEventTag.textContent = 'SHORTWAVE · SIGNAL 98%';
      this.elRoomEventStatus.textContent = isApoc ? '末日应急广播中' : '怀旧音乐频道在线';
      this.elRoomEventSceneIcon.textContent = '📡';
      this.elRoomEventNarrative.textContent = isApoc
        ? '窗外狂风骤雨，复古电台亮起温暖的翠绿荧光。频道里一边循环着舒缓老歌安抚人心，一边传来靠谱商队的交易呼叫：可用泡面、可乐或卷纸置换高阶能源与药品！'
        : '拧动短波收音机调谐旋钮，微弱电流声后传出治愈的怀旧金曲与社区囤货互助电台——附近商队正在用稀缺储能电池、卡带和消炎药换取日常紧俏物资。';
      this.elBtnRoomEventRefuse.textContent = '🎵 收听末日舒缓老歌（心情 +6%）';
      this.elBtnRoomEventBarter.textContent =
        '📡 电台商队以物易物（2份泡面/可乐/卷纸 换 储能电池+卡带+消炎药）';
    }

    sfx.playOpenFridge();
    this.elRoomEventModal.classList.remove('hidden');
  }

  private closeRoomEventModal(): void {
    this.activeRoomEventSource = null;
    this.elRoomEventModal.classList.add('hidden');
  }

  private handleRoomEventAction(action: 'refuse' | 'barter'): void {
    if (!this.activeRoomEventSource) return;
    const res = gameStore.resolveRoomEvent(this.activeRoomEventSource, action);
    if (res.ok) {
      if (action === 'barter') {
        sfx.playFullChime();
      } else {
        sfx.playPop(5);
      }
      this.showToast(res.msg);
      this.closeRoomEventModal();
    } else {
      sfx.playBonk();
      this.showToast(res.msg);
    }
  }

  private renderCodexModal(): void {
    const state = gameStore.getState();
    const metrics = gameStore.getMetrics();
    this.elCodexSummary.textContent = `已解锁 ${metrics.discoveredCount} / ${metrics.totalItemsCount} 种物资 · 当前安全屋总囤货 ${metrics.totalStoredUnits} 件 · 预计可躺平 ${metrics.comfortableDays.toFixed(1)} 天`;

    this.elCodexGrid.innerHTML = '';
    for (const item of ITEMS) {
      const unlocked = state.discovered.includes(item.id);
      const owned = gameStore.getTotalItemCount(item.id);
      const card = document.createElement('div');
      card.className = `codex-card ${unlocked ? 'unlocked' : 'locked'}`;
      card.innerHTML = `
        <img class="thumb-3d" src="${ITEM_THUMB_URLS[item.id] ?? ''}" alt="${item.name}" />
        <div class="codex-name">${unlocked ? item.name : '？？？'}</div>
        <div class="codex-meta">${CATEGORY_LABELS[item.category]} · 当前 ×${owned}</div>
      `;
      this.elCodexGrid.appendChild(card);
    }
  }

  private showToast(msg: string): void {
    const el = document.createElement('div');
    el.className = 'toast-item';
    el.textContent = msg;
    this.elToastStack.appendChild(el);
    window.setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s ease';
      window.setTimeout(() => el.remove(), 260);
    }, 3400);
  }

  private showDayBanner(tag: string, title: string, desc: string): void {
    this.elDayBannerTag.textContent = tag;
    this.elDayBannerTitle.textContent = title;
    this.elDayBannerDesc.textContent = desc;
    this.elDayBanner.classList.remove('hidden');
  }
}
