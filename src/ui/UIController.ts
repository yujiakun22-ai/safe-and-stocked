import { DECOR_THUMB_URLS, ITEM_THUMB_URLS } from '../three/itemThumbnails';
import { sfx } from '../audio/sfx';
import { CONTAINER_MAP, SAFE_HOUSE_CONTAINERS } from '../data/containers';
import {
  DECORATIONS,
  DECOR_CATEGORY_LABELS,
  DECOR_SLOTS,
  DECOR_SLOT_MAP,
  type DecorInteractionKind,
} from '../data/decorations';
import { CATEGORY_LABELS, ITEM_MAP, ITEMS, type ContainerKind, type ItemId } from '../data/items';
import { SHOP_BUILDINGS, type DistrictLocationId } from '../data/locations';
import { getRoomsByFloor, ROOM_MAP, type RoomId, type SafeHouseFloor } from '../data/rooms';
import { gameEvents } from '../events/gameEvents';
import { gameStore, type CameraMode, type DerivedMetrics, type GameState, type SceneKey } from '../state/gameStore';

type RoomEventSource = 'peephole' | 'radio';
type PhoneTab = 'shop' | 'sell' | 'decor';

const INTERACT_LABELS: Record<DecorInteractionKind, string> = {
  fireplace: '🔥 可开关火',
  vinyl: '🎵 黑胶播歌',
  arcade: '🕹️ 怀旧街机',
  cat_tree: '🐱 橘猫互动',
  telescope: '🔭 露台观景',
};

export class UIController {
  private activeContainerId: string | null = null;
  private activePhoneTab: PhoneTab = 'shop';
  private activeFloor: SafeHouseFloor = gameStore.getState().safeHouseFloor;
  private activeCameraMode: CameraMode = gameStore.getState().cameraMode;
  private activeRoomFocus: RoomId | 'overview' = 'overview';
  private currentPlayerRoom: RoomId | null = null;
  private activeRoomEventSource: RoomEventSource | null = null;

  private navSceneMode: 'SafeHouseScene' | 'DistrictScene' | null = null;
  private currentDistrictLocation: DistrictLocationId = 'home_gate';
  private activeDistrictFocus: DistrictLocationId | 'overview' = 'overview';

  private decorMode = false;
  private selectedDecorSlotId: string | null = null;

  private lastSafeDays = -1;
  private lastCozyScore = -1;

  private transitionHoldTimer: number | null = null;
  private transitionHideTimer: number | null = null;

  private elPhasePill = document.getElementById('phase-pill')!;
  private elSafeDaysCard = document.getElementById('safe-days-card')!;
  private elStatDays = document.getElementById('stat-days')!;
  private elStatPower = document.getElementById('stat-power')!;
  private elStatWater = document.getElementById('stat-water')!;
  private elStatMood = document.getElementById('stat-mood')!;
  private elCozyPill = document.getElementById('cozy-pill')!;
  private elStatCozy = document.getElementById('stat-cozy')!;
  private elStatCodex = document.getElementById('stat-codex')!;
  private elStatCash = document.getElementById('stat-cash')!;
  private elCashPill = document.getElementById('cash-pill')!;
  private elCartPill = document.getElementById('cart-pill')!;
  private elStatCart = document.getElementById('stat-cart')!;

  private elRoomNavBar = document.getElementById('room-nav-bar')!;
  private elNavRoomsGroup: HTMLElement | null = null;
  private elNavDistrictGroup: HTMLElement | null = null;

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

  private elDecorPanel = document.getElementById('decor-panel')!;
  private elDecorSubtitle = document.getElementById('decor-subtitle')!;
  private elDecorFloorTag = document.getElementById('decor-floor-tag')!;
  private elDecorSlotTabs = document.getElementById('decor-slot-tabs')!;
  private elDecorSlotName = document.getElementById('decor-slot-name')!;
  private elDecorSlotCat = document.getElementById('decor-slot-cat')!;
  private elBtnDecorRotate = document.getElementById('btn-decor-rotate') as HTMLButtonElement;
  private elBtnDecorRemove = document.getElementById('btn-decor-remove') as HTMLButtonElement;
  private elDecorCatalogGrid = document.getElementById('decor-catalog-grid')!;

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
  private elBtnDecor = document.getElementById('btn-decor') as HTMLButtonElement;
  private elBtnPhone = document.getElementById('btn-phone') as HTMLButtonElement;
  private elBtnSound = document.getElementById('btn-sound') as HTMLButtonElement;

  private elToastStack = document.getElementById('toast-stack')!;
  private elTransitionCurtain = document.getElementById('scene-transition-curtain')!;
  private elTransitionIcon = document.getElementById('transition-icon')!;
  private elTransitionLabel = document.getElementById('transition-label')!;
  private elDayBanner = document.getElementById('day-banner')!;
  private elDayBannerTag = document.getElementById('day-banner-tag')!;
  private elDayBannerTitle = document.getElementById('day-banner-title')!;
  private elDayBannerDesc = document.getElementById('day-banner-desc')!;

  constructor() {
    this.rebuildNavBarForScene(gameStore.getState().currentScene === 'SafeHouseScene');
    this.bindEvents();
    gameStore.setToastHandler((msg) => this.showToast(msg));

    gameStore.subscribe((state, metrics) => {
      this.renderHUD(state, metrics);
      if (state.safeHouseFloor !== this.activeFloor) {
        this.syncFloorUI(state.safeHouseFloor);
      }
      if (state.cameraMode !== this.activeCameraMode) {
        this.syncCameraModeUI(state.cameraMode);
      }
      if (this.activeContainerId) {
        this.renderInspector(this.activeContainerId);
      }
      if (this.decorMode) {
        this.renderDecorPanel();
      }
      if (!this.elPhoneModal.classList.contains('hidden')) {
        this.renderPhoneModal();
      }
      if (!this.elCodexModal.classList.contains('hidden')) {
        this.renderCodexModal();
      }
    });

    gameEvents.on('textures-ready', () => {
      this.buildInspectorTabs();
      if (!this.decorMode && gameStore.getState().currentScene === 'SafeHouseScene' && window.innerWidth >= 1060) {
        this.openInspector('freezer_1');
      }
      if (this.decorMode) {
        this.renderDecorPanel();
      }
      if (!this.elPhoneModal.classList.contains('hidden')) {
        this.renderPhoneModal();
      }
      if (!this.elCodexModal.classList.contains('hidden')) {
        this.renderCodexModal();
      }
    });

    gameEvents.on('open-inspector', (containerId) => this.openInspector(containerId));
    gameEvents.on('close-inspector', () => this.closeInspector());

    gameEvents.on('switch-floor', (floor) => {
      this.syncFloorUI(floor);
    });

    gameEvents.on('camera-mode', (mode) => {
      this.syncCameraModeUI(mode);
    });

    gameEvents.on('focus-room', (roomId) => {
      if (roomId !== 'overview') {
        const roomDef = ROOM_MAP[roomId];
        if (roomDef && roomDef.floor !== this.activeFloor) {
          this.syncFloorUI(roomDef.floor);
        }
      }
      this.setActiveRoomPill(roomId);
    });

    gameEvents.on('current-room-changed', (roomId) => {
      this.setCurrentPlayerRoom(roomId);
    });

    gameEvents.on('district-location-changed', (locationId) => {
      this.currentDistrictLocation = locationId;
      this.updateDistrictPillHighlights();
      this.updateSceneBadge(gameStore.getState());
    });

    gameEvents.on('focus-district-shop', (target) => {
      this.activeDistrictFocus = target;
      this.updateDistrictPillHighlights();
    });

    gameEvents.on('scene-transition', ({ to, label }) => {
      this.playSceneTransition(to, label);
    });

    gameEvents.on('toggle-decor-mode', (explicit) => {
      const next = explicit === undefined ? !this.decorMode : explicit;
      this.applyDecorModeUI(next);
    });

    gameEvents.on('select-decor-slot', (slotId) => {
      if (slotId && DECOR_SLOT_MAP[slotId]) {
        const slot = DECOR_SLOT_MAP[slotId];
        if (slot.floor !== this.activeFloor) {
          this.syncFloorUI(slot.floor);
        }
        this.selectedDecorSlotId = slotId;
        if (!this.decorMode && gameStore.getState().currentScene === 'SafeHouseScene') {
          this.applyDecorModeUI(true);
        } else if (this.decorMode) {
          this.renderDecorPanel();
        }
        const activeChip = this.elDecorSlotTabs.querySelector('.decor-slot-chip.active') as HTMLElement | null;
        activeChip?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      } else if (slotId === null && !this.decorMode) {
        this.selectedDecorSlotId = null;
      }
    });

    gameEvents.on('decor-changed', () => {
      if (this.decorMode) {
        this.renderDecorPanel();
      }
    });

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

    this.elBtnDecor.addEventListener('click', () => {
      if (gameStore.getState().currentScene !== 'SafeHouseScene') {
        this.showToast('请先返回安全屋，再开启装扮工坊布置房间！');
        return;
      }
      sfx.playOpenFridge();
      gameEvents.emit('toggle-decor-mode', !this.decorMode);
    });

    document.getElementById('btn-close-decor')!.addEventListener('click', () => {
      if (this.decorMode) {
        gameEvents.emit('toggle-decor-mode', false);
      }
    });

    this.elBtnDecorRotate.addEventListener('click', () => {
      const slotId = this.selectedDecorSlotId;
      if (!slotId) return;
      const slot = DECOR_SLOT_MAP[slotId];
      const placedId = gameStore.getState().placedDecorations[slotId];
      if (!slot || slot.category === 'wall' || !placedId) return;
      gameStore.rotateDecoration(slotId);
      sfx.playPop(4);
      gameEvents.emit('decor-changed', { slotId, decorId: placedId });
    });

    this.elBtnDecorRemove.addEventListener('click', () => {
      const slotId = this.selectedDecorSlotId;
      if (!slotId) return;
      const res = gameStore.placeDecoration(slotId, null);
      if (res.ok) {
        sfx.playUnbox();
        gameEvents.emit('decor-changed', { slotId, decorId: null });
        this.showToast(res.msg);
      } else {
        sfx.playBonk();
        this.showToast(res.msg);
      }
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
      if (this.decorMode) {
        gameEvents.emit('toggle-decor-mode', false);
      }
      const target: SceneKey =
        gameStore.getState().currentScene === 'SafeHouseScene' ? 'DistrictScene' : 'SafeHouseScene';
      gameEvents.emit('travel-scene', target);
    });

    this.elBtnSound.addEventListener('click', () => {
      const muted = sfx.toggleMute();
      this.elBtnSound.textContent = muted ? '🔇' : '🔊';
    });

    document.getElementById('btn-reset')!.addEventListener('click', () => {
      this.closeRoomEventModal();
      if (this.decorMode) {
        gameEvents.emit('toggle-decor-mode', false);
      }
      this.selectedDecorSlotId = null;
      this.currentPlayerRoom = null;
      this.currentDistrictLocation = 'home_gate';
      this.activeDistrictFocus = 'overview';
      this.setActiveRoomPill('overview');
      gameStore.resetGame();
      this.showToast('↺ 已重置存档，重新开始末日前 3 天疯狂囤货！');
      gameEvents.emit('game-reset');
    });

    document.querySelectorAll('.phone-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = (btn as HTMLElement).dataset.tab as PhoneTab;
        this.activePhoneTab = tab;
        document.querySelectorAll('.phone-tab').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.renderPhoneModal();
      });
    });

    // Global keyboard shortcuts (P = Phone, Tab = Codex, Esc = Close modals/decor/inspector)
    window.addEventListener('keydown', (e) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }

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
        } else if (this.decorMode) {
          gameEvents.emit('toggle-decor-mode', false);
        } else if (this.activeContainerId) {
          this.closeInspector();
        }
      }
    });
  }

  private playSceneTransition(to: SceneKey, label: string): void {
    if (this.transitionHoldTimer !== null) {
      window.clearTimeout(this.transitionHoldTimer);
      this.transitionHoldTimer = null;
    }
    if (this.transitionHideTimer !== null) {
      window.clearTimeout(this.transitionHideTimer);
      this.transitionHideTimer = null;
    }

    this.elTransitionIcon.textContent = to === 'SafeHouseScene' ? '🏠' : '🚪';
    this.elTransitionLabel.textContent = label || (to === 'SafeHouseScene' ? '返回暖光安全屋...' : '步入微缩商业街...');

    this.elTransitionCurtain.classList.remove('hidden', 'fading-out', 'visible');
    void this.elTransitionCurtain.offsetWidth;
    this.elTransitionCurtain.classList.add('visible');

    // Fade-in (150ms) + hold across midpoint (170ms) -> smooth fade-out (220ms)
    this.transitionHoldTimer = window.setTimeout(() => {
      this.elTransitionCurtain.classList.remove('visible');
      this.elTransitionCurtain.classList.add('fading-out');
      this.transitionHoldTimer = null;

      this.transitionHideTimer = window.setTimeout(() => {
        this.elTransitionCurtain.classList.add('hidden');
        this.elTransitionCurtain.classList.remove('fading-out');
        this.transitionHideTimer = null;
      }, 230);
    }, 320);
  }

  private updateSceneBadge(state: GameState): void {
    const isApoc = state.phase === 'apocalypse';
    const inHome = state.currentScene === 'SafeHouseScene';

    if (inHome) {
      this.elSceneBadge.textContent = isApoc
        ? '🏠 暖光安全屋（门外雨夜丧尸）'
        : '🏠 温馨安全屋（备灾改造中）';
      return;
    }

    switch (this.currentDistrictLocation) {
      case 'home_gate':
        this.elSceneBadge.textContent = '🚪 自家装甲门前（推车回家）';
        break;
      case 'supermarket':
        this.elSceneBadge.textContent = '🛒 社区仓储超市 · 室内';
        break;
      case 'pharmacy':
        this.elSceneBadge.textContent = '💊 24H 仁心大药房 · 室内';
        break;
      case 'hardware':
        this.elSceneBadge.textContent = '🔧 铁匠铺五金建材 · 室内';
        break;
      case 'street':
      default:
        this.elSceneBadge.textContent = isApoc
          ? '🌧️ 雨夜商业街（零元购搜刮中）'
          : '🚶 商业街主路（超市·药房·五金）';
        break;
    }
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

    this.elStatCozy.textContent = `${metrics.cozyScore}`;
    if (this.lastCozyScore >= 0 && metrics.cozyScore > this.lastCozyScore) {
      this.elCozyPill.classList.remove('stat-pulse');
      void this.elCozyPill.offsetWidth;
      this.elCozyPill.classList.add('stat-pulse');
    }
    this.lastCozyScore = metrics.cozyScore;

    this.elStatCodex.textContent = `${metrics.discoveredCount}/${metrics.totalItemsCount}`;
    this.elStatCash.textContent = state.cash.toLocaleString('zh-CN');
    this.elCashPill.style.opacity = isApoc ? '0.55' : '1';

    this.elStatCart.textContent = `${metrics.cartCount} / ${state.cartCapacity}`;
    this.elCartPill.classList.toggle('cart-has-items', metrics.cartCount > 0);

    const inHome = state.currentScene === 'SafeHouseScene';
    const nextNavMode = inHome ? 'SafeHouseScene' : 'DistrictScene';
    if (nextNavMode !== this.navSceneMode) {
      if (inHome) {
        this.currentDistrictLocation = 'home_gate';
        this.activeDistrictFocus = 'overview';
      }
      this.rebuildNavBarForScene(inHome);
    }

    this.updateSceneBadge(state);
    this.elBtnTravel.textContent = inHome
      ? isApoc
        ? '⚠️ 街区零元购'
        : '🛍️ 外出商业街'
      : '🏠 返回安全屋';
    this.elBtnStockAll.disabled = !inHome;
    this.elBtnDecor.disabled = !inHome;
    this.elBtnDecor.classList.toggle('active', inHome && this.decorMode);
    this.elRoomNavBar.classList.remove('hidden');

    if (!inHome && this.decorMode) {
      gameEvents.emit('toggle-decor-mode', false);
    }
    if (!inHome && !this.elRoomEventModal.classList.contains('hidden')) {
      this.closeRoomEventModal();
    }
  }

  private rebuildNavBarForScene(inHome: boolean): void {
    this.navSceneMode = inHome ? 'SafeHouseScene' : 'DistrictScene';
    this.elRoomNavBar.innerHTML = '';
    this.elNavRoomsGroup = null;
    this.elNavDistrictGroup = null;

    if (inHome) {
      this.elRoomNavBar.setAttribute('aria-label', '安全屋多层视角与房间导航');
      this.buildSafeHouseNavBar();
    } else {
      this.elRoomNavBar.setAttribute('aria-label', '商业街视角与门店快速导航');
      this.buildDistrictNavBar();
    }
  }

  private buildSafeHouseNavBar(): void {
    // Group 1: Floor Switcher (Ground 1F+2F / Basement B1)
    const floorGroup = document.createElement('div');
    floorGroup.className = 'nav-group nav-group-floors';

    const floors: { floor: SafeHouseFloor; label: string; key: string; title: string }[] = [
      {
        floor: 'ground',
        label: '🏠 1F+2F 地上',
        key: '1',
        title: '切换至 1F 生活层 + 2F 阳光水培温室 (快捷键 1)',
      },
      {
        floor: 'basement',
        label: '🛡️ B1 地下库',
        key: '2',
        title: '切换至 B1 战备大冷库、干货仓与地下藏室 (快捷键 2)',
      },
    ];

    for (const f of floors) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'room-nav-pill floor-pill';
      btn.dataset.floor = f.floor;
      btn.title = f.title;
      btn.innerHTML = `<span>${f.label}</span><kbd>${f.key}</kbd>`;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (gameStore.getState().safeHouseFloor === f.floor) return;
        sfx.playElevatorHum();
        gameEvents.emit('switch-floor', f.floor);
      });
      floorGroup.appendChild(btn);
    }

    const div1 = document.createElement('span');
    div1.className = 'nav-divider';

    // Group 2: Camera Mode Toggle (Follow / Overview)
    const camGroup = document.createElement('div');
    camGroup.className = 'nav-group nav-group-camera';

    const followBtn = document.createElement('button');
    followBtn.type = 'button';
    followBtn.className = 'room-nav-pill cam-pill';
    followBtn.dataset.camera = 'follow';
    followBtn.title = '跟随特写镜头：紧随角色探索各房间细节 (按 V 切换)';
    followBtn.innerHTML = '<span>🎯 跟随</span>';
    followBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.activeCameraMode === 'follow' && gameStore.getState().cameraMode === 'follow') return;
      sfx.playOpenFridge();
      gameEvents.emit('camera-mode', 'follow');
    });

    const overviewBtn = document.createElement('button');
    overviewBtn.type = 'button';
    overviewBtn.className = 'room-nav-pill cam-pill';
    overviewBtn.dataset.camera = 'overview';
    overviewBtn.title = '全景鸟瞰当前楼层全部房间 (按 V 切换)';
    overviewBtn.innerHTML = '<span>🏰 全景</span><kbd>V</kbd>';
    overviewBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (
        this.activeCameraMode === 'overview' &&
        gameStore.getState().cameraMode === 'overview' &&
        this.activeRoomFocus === 'overview'
      ) {
        return;
      }
      sfx.playOpenFridge();
      this.setActiveRoomPill('overview');
      gameEvents.emit('camera-mode', 'overview');
    });

    camGroup.append(followBtn, overviewBtn);

    const div2 = document.createElement('span');
    div2.className = 'nav-divider';

    // Group 3: Active Floor Room Pills
    this.elNavRoomsGroup = document.createElement('div');
    this.elNavRoomsGroup.className = 'nav-group nav-group-rooms';

    this.elRoomNavBar.append(floorGroup, div1, camGroup, div2, this.elNavRoomsGroup);

    this.syncFloorUI(this.activeFloor, true);
    this.syncCameraModeUI(this.activeCameraMode);
  }

  private buildDistrictNavBar(): void {
    // Group 1: Camera Mode Toggle (Follow / Street Overview)
    const camGroup = document.createElement('div');
    camGroup.className = 'nav-group nav-group-camera';

    const followBtn = document.createElement('button');
    followBtn.type = 'button';
    followBtn.className = 'room-nav-pill cam-pill';
    followBtn.dataset.camera = 'follow';
    followBtn.title = '跟随镜头：紧贴角色自动放大商业街与商店内部 (按 V 切换)';
    followBtn.innerHTML = '<span>🎯 跟随</span>';
    followBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (
        this.activeCameraMode === 'follow' &&
        gameStore.getState().cameraMode === 'follow' &&
        this.activeDistrictFocus === 'overview'
      ) {
        return;
      }
      sfx.playOpenFridge();
      this.activeDistrictFocus = 'overview';
      this.updateDistrictPillHighlights();
      gameEvents.emit('camera-mode', 'follow');
    });

    const overviewBtn = document.createElement('button');
    overviewBtn.type = 'button';
    overviewBtn.className = 'room-nav-pill cam-pill';
    overviewBtn.dataset.camera = 'overview';
    overviewBtn.title = '街区全景：鸟瞰自家装甲门、超市、药房与五金店 (按 V 切换)';
    overviewBtn.innerHTML = '<span>🏰 街区全景</span><kbd>V</kbd>';
    overviewBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (
        this.activeCameraMode === 'overview' &&
        gameStore.getState().cameraMode === 'overview' &&
        this.activeDistrictFocus === 'overview'
      ) {
        return;
      }
      sfx.playOpenFridge();
      this.activeDistrictFocus = 'overview';
      this.updateDistrictPillHighlights();
      gameEvents.emit('focus-district-shop', 'overview');
      if (this.activeCameraMode !== 'overview' || gameStore.getState().cameraMode !== 'overview') {
        gameEvents.emit('camera-mode', 'overview');
      }
    });

    camGroup.append(followBtn, overviewBtn);

    const div = document.createElement('span');
    div.className = 'nav-divider';

    // Group 2: Commercial Street Location Pills (Home Gate + 3 Shops)
    this.elNavDistrictGroup = document.createElement('div');
    this.elNavDistrictGroup.className = 'nav-group nav-group-rooms';

    const locations: {
      id: DistrictLocationId;
      icon: string;
      label: string;
      glowHex: string;
      title: string;
      popStep: number;
    }[] = [
      {
        id: 'home_gate',
        icon: '🏠',
        label: '自家气闸门',
        glowHex: '#ffca63',
        title: '🏠 自家安全屋装甲门 — 推车回到门口按 E 或点击返回安全屋',
        popStep: 1,
      },
      ...SHOP_BUILDINGS.map((shop, idx) => ({
        id: shop.id as DistrictLocationId,
        icon: shop.icon,
        label: shop.shortName,
        glowHex: shop.accentHex,
        title: `${shop.icon} ${shop.name} — ${shop.description}`,
        popStep: idx + 2,
      })),
    ];

    for (const loc of locations) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'room-nav-pill';
      btn.dataset.shop = loc.id;
      btn.style.setProperty('--room-glow', loc.glowHex);
      btn.title = loc.title;

      const dot = document.createElement('span');
      dot.className = 'room-glow-dot';
      dot.style.background = loc.glowHex;
      dot.style.boxShadow = `0 0 8px ${loc.glowHex}`;

      const label = document.createElement('span');
      label.textContent = `${loc.icon} ${loc.label}`;

      btn.append(dot, label);
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        sfx.playPop(loc.popStep);
        gameEvents.emit('focus-district-shop', loc.id);
      });

      this.elNavDistrictGroup.appendChild(btn);
    }

    this.elRoomNavBar.append(camGroup, div, this.elNavDistrictGroup);

    this.syncCameraModeUI(this.activeCameraMode);
    this.updateDistrictPillHighlights();
  }

  private renderFloorRoomPills(floor: SafeHouseFloor): void {
    if (!this.elNavRoomsGroup) return;
    this.elNavRoomsGroup.innerHTML = '';
    const rooms = getRoomsByFloor(floor);

    for (const room of rooms) {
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
      label.textContent = room.shortName;

      btn.append(dot, label);
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        sfx.playPop(room.index);
        this.setActiveRoomPill(room.id);
        gameEvents.emit('focus-room', room.id);
      });

      this.elNavRoomsGroup.appendChild(btn);
    }

    this.updateRoomPillHighlights();
  }

  private syncFloorUI(floor: SafeHouseFloor, forceRebuild = false): void {
    const changed = this.activeFloor !== floor;
    this.activeFloor = floor;

    this.elRoomNavBar.querySelectorAll('.floor-pill').forEach((el) => {
      el.classList.toggle('active', (el as HTMLElement).dataset.floor === floor);
    });

    if (changed || forceRebuild) {
      if (this.activeRoomFocus !== 'overview' && ROOM_MAP[this.activeRoomFocus]?.floor !== floor) {
        this.activeRoomFocus = 'overview';
      }
      if (this.currentPlayerRoom && ROOM_MAP[this.currentPlayerRoom]?.floor !== floor) {
        this.currentPlayerRoom = null;
      }
      this.renderFloorRoomPills(floor);

      if (this.decorMode) {
        this.ensureValidSelectedSlot();
        this.renderDecorPanel();
      }
    }
  }

  private syncCameraModeUI(mode: CameraMode): void {
    this.activeCameraMode = mode;
    this.elRoomNavBar.querySelectorAll('.cam-pill').forEach((el) => {
      el.classList.toggle('active', (el as HTMLElement).dataset.camera === mode);
    });
    if (mode === 'follow') {
      if (this.activeRoomFocus !== 'overview') {
        this.activeRoomFocus = 'overview';
        this.updateRoomPillHighlights();
      }
      if (this.activeDistrictFocus !== 'overview') {
        this.activeDistrictFocus = 'overview';
        this.updateDistrictPillHighlights();
      }
    }
  }

  private setActiveRoomPill(roomId: RoomId | 'overview'): void {
    this.activeRoomFocus = roomId;
    this.updateRoomPillHighlights();
  }

  private setCurrentPlayerRoom(roomId: RoomId | null): void {
    this.currentPlayerRoom = roomId;
    this.updateRoomPillHighlights();
  }

  private updateRoomPillHighlights(): void {
    if (!this.elNavRoomsGroup) return;
    this.elNavRoomsGroup.querySelectorAll('.room-nav-pill').forEach((el) => {
      const id = (el as HTMLElement).dataset.room as RoomId | undefined;
      el.classList.toggle('active', Boolean(id && id === this.activeRoomFocus));
      el.classList.toggle('current-room', Boolean(id && id === this.currentPlayerRoom));
    });
  }

  private updateDistrictPillHighlights(): void {
    if (!this.elNavDistrictGroup) return;
    this.elNavDistrictGroup.querySelectorAll('.room-nav-pill').forEach((el) => {
      const id = (el as HTMLElement).dataset.shop as DistrictLocationId | undefined;
      el.classList.toggle('active', Boolean(id && id === this.activeDistrictFocus));
      el.classList.toggle('current-room', Boolean(id && id === this.currentDistrictLocation));
    });
  }

  private applyDecorModeUI(nextActive: boolean): void {
    const inHome = gameStore.getState().currentScene === 'SafeHouseScene';
    const target = inHome ? nextActive : false;

    if (this.decorMode === target) {
      this.elBtnDecor.classList.toggle('active', inHome && this.decorMode);
      return;
    }

    this.decorMode = target;
    this.elBtnDecor.classList.toggle('active', inHome && this.decorMode);

    if (this.decorMode) {
      // Mutually exclusive with #inspector-panel & modals
      if (this.activeContainerId) {
        this.activeContainerId = null;
        this.elInspectorPanel.classList.add('hidden');
      }
      this.elPhoneModal.classList.add('hidden');
      this.elCodexModal.classList.add('hidden');
      this.closeRoomEventModal();

      this.ensureValidSelectedSlot();
      this.elDecorPanel.classList.remove('hidden');
      this.renderDecorPanel();
    } else {
      this.elDecorPanel.classList.add('hidden');
    }

    requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
  }

  private ensureValidSelectedSlot(): string | null {
    const floorSlots = DECOR_SLOTS.filter((s) => s.floor === this.activeFloor);
    if (floorSlots.length === 0) {
      this.selectedDecorSlotId = null;
      return null;
    }
    if (this.selectedDecorSlotId && floorSlots.some((s) => s.id === this.selectedDecorSlotId)) {
      return this.selectedDecorSlotId;
    }
    if (this.currentPlayerRoom) {
      const roomSlot = floorSlots.find((s) => s.roomId === this.currentPlayerRoom);
      if (roomSlot) {
        this.selectedDecorSlotId = roomSlot.id;
        return roomSlot.id;
      }
    }
    this.selectedDecorSlotId = floorSlots[0].id;
    return this.selectedDecorSlotId;
  }

  private getBarterUnitsAvailable(): number {
    return (
      gameStore.getTotalItemCount('instant_noodles') +
      gameStore.getTotalItemCount('iced_cola') +
      gameStore.getTotalItemCount('toilet_paper')
    );
  }

  private renderDecorPanel(): void {
    const state = gameStore.getState();
    const metrics = gameStore.getMetrics();
    const moodBonus = Math.min(8, Math.floor(metrics.cozyScore / 15));
    const matCount = gameStore.getTotalItemCount('decor_materials');

    this.elDecorSubtitle.textContent = `舒适度 ${metrics.cozyScore} · 已摆 ${metrics.placedDecorCount}/${DECOR_SLOTS.length} 槽位 · 心情加成 +${moodBonus}%`;

    const floor = this.activeFloor;
    const floorSlots = DECOR_SLOTS.filter((s) => s.floor === floor);
    const matBadge = matCount > 0 ? ` · 🔧建材包×${matCount}` : '';
    this.elDecorFloorTag.textContent =
      floor === 'ground'
        ? `🏠 1F+2F 地上槽位 (${floorSlots.length})${matBadge}`
        : `🛡️ B1 地下库槽位 (${floorSlots.length})${matBadge}`;

    const activeSlotId = this.ensureValidSelectedSlot();

    // 1. Render Active Floor Slot Chips
    this.elDecorSlotTabs.innerHTML = '';
    floorSlots.forEach((slot, idx) => {
      const room = ROOM_MAP[slot.roomId];
      const filled = Boolean(state.placedDecorations[slot.id]);
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = `decor-slot-chip${slot.id === activeSlotId ? ' active' : ''}`;
      chip.title = `${room?.icon ?? '🛋️'} ${slot.name}（${DECOR_CATEGORY_LABELS[slot.category]}）`;

      const iconSpan = document.createElement('span');
      iconSpan.textContent = room?.icon ?? '🛋️';

      const nameSpan = document.createElement('span');
      nameSpan.textContent = slot.name;

      chip.append(iconSpan, nameSpan);

      if (filled) {
        const dot = document.createElement('span');
        dot.className = 'slot-filled-dot';
        dot.title = '已摆放装饰';
        chip.appendChild(dot);
      }

      chip.addEventListener('click', () => {
        sfx.playPop(idx % 8);
        gameEvents.emit('select-decor-slot', slot.id);
      });

      this.elDecorSlotTabs.appendChild(chip);
    });

    // 2. Render Selected Slot Toolbar & Matching Catalog
    const selectedSlot = activeSlotId ? DECOR_SLOT_MAP[activeSlotId] : null;
    if (!selectedSlot) {
      this.elDecorSlotName.textContent = '当前楼层暂无槽位';
      this.elDecorSlotCat.textContent = '—';
      this.elBtnDecorRotate.classList.add('hidden');
      this.elBtnDecorRemove.disabled = true;
      this.elDecorCatalogGrid.innerHTML = '';
      return;
    }

    const placedDecorId = state.placedDecorations[selectedSlot.id] ?? null;
    this.elDecorSlotName.textContent = selectedSlot.name;
    this.elDecorSlotCat.textContent = DECOR_CATEGORY_LABELS[selectedSlot.category];

    const isWall = selectedSlot.category === 'wall';
    this.elBtnDecorRotate.classList.toggle('hidden', isWall);
    this.elBtnDecorRotate.disabled = isWall || !placedDecorId;
    this.elBtnDecorRemove.disabled = !placedDecorId;

    // 3. Render Matching Decorations Grid (2 columns)
    this.elDecorCatalogGrid.innerHTML = '';
    const isApoc = state.phase === 'apocalypse';
    const barterPool = this.getBarterUnitsAvailable();
    const catalog = DECORATIONS.filter((d) => d.category === selectedSlot.category);

    for (const decor of catalog) {
      const unlocked = state.unlockedDecorations.includes(decor.id);
      const equippedHere = placedDecorId === decor.id;
      const useMaterials = !unlocked && matCount > 0;
      const canAfford = useMaterials
        ? true
        : isApoc
          ? barterPool >= decor.barterCost
          : state.cash >= decor.price;

      const card = document.createElement('div');
      card.className = `decor-card${equippedHere ? ' is-equipped' : ''}${!unlocked ? ' is-locked' : ''}`;
      card.title = `${decor.name} — ${decor.description}`;

      const interactBadge = decor.interactive
        ? `<span class="decor-interact-tag">${INTERACT_LABELS[decor.interactive]}</span>`
        : '';

      let btnClass = 'px-btn decor-card-btn ';
      let btnLabel = '';
      let btnDisabled = false;
      let btnTitle = '';

      if (equippedHere) {
        btnClass += 'decor-btn-equipped';
        btnLabel = '✓ 已摆放';
        btnDisabled = true;
      } else if (unlocked) {
        btnClass += 'decor-btn-place';
        btnLabel = '✨ 摆放';
      } else if (useMaterials) {
        btnClass += 'decor-btn-materials';
        btnLabel = `🔧 用建材包解锁 (余${matCount})`;
        btnTitle = `消耗 1 份五金店【全屋装潢建材包】直接解锁并摆放，免花 ¥${decor.price}`;
      } else {
        btnClass += `decor-btn-unlock${canAfford ? '' : ' unaffordable'}`;
        btnLabel = isApoc ? `易物 ×${decor.barterCost} 解锁` : `¥${decor.price} 解锁`;
      }

      card.innerHTML = `
        <div class="decor-card-thumb-wrap">
          <img class="thumb-3d" src="${DECOR_THUMB_URLS[decor.id] ?? ''}" alt="${decor.name}" />
          <span class="decor-cozy-badge">+${decor.cozyBonus} 舒适度</span>
          ${interactBadge}
        </div>
        <div class="decor-card-name">${decor.name}</div>
        <button type="button" class="${btnClass}" ${btnDisabled ? 'disabled' : ''} ${btnTitle ? `title="${btnTitle}"` : ''}>${btnLabel}</button>
      `;

      const actionBtn = card.querySelector('button')!;
      if (!equippedHere) {
        actionBtn.addEventListener('click', () => {
          if (unlocked) {
            const res = gameStore.placeDecoration(selectedSlot.id, decor.id);
            if (res.ok) {
              sfx.playDecorPlace();
              gameEvents.emit('decor-changed', { slotId: selectedSlot.id, decorId: decor.id });
              this.showToast(res.msg);
            } else {
              sfx.playBonk();
              this.showToast(res.msg);
            }
          } else {
            const method =
              gameStore.getTotalItemCount('decor_materials') > 0
                ? 'materials'
                : gameStore.getState().phase === 'apocalypse'
                  ? 'barter'
                  : 'cash';
            const unlockRes = gameStore.unlockDecoration(decor.id, method);
            if (!unlockRes.ok) {
              sfx.playBonk();
              this.showToast(unlockRes.msg);
              return;
            }
            const placeRes = gameStore.placeDecoration(selectedSlot.id, decor.id);
            sfx.playFullChime();
            if (placeRes.ok) {
              gameEvents.emit('decor-changed', { slotId: selectedSlot.id, decorId: decor.id });
              const prefix = method === 'materials' ? '🔧 用建材包解锁并摆好' : '✨ 已解锁并摆好';
              this.showToast(`${prefix}【${decor.name}】（舒适度 +${decor.cozyBonus}）！`);
            } else {
              this.showToast(unlockRes.msg);
            }
          }
        });
      }

      this.elDecorCatalogGrid.appendChild(card);
    }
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
    if (this.decorMode) {
      gameEvents.emit('toggle-decor-mode', false);
    }
    this.activeContainerId = containerId;
    this.elInspectorPanel.classList.remove('hidden');
    this.renderInspector(containerId);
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

    // Render auto-arranged high-detail shelf tiers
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
    const metrics = gameStore.getMetrics();
    const isApoc = state.phase === 'apocalypse';
    const matCount = gameStore.getTotalItemCount('decor_materials');

    if (this.activePhoneTab === 'decor') {
      this.elPhoneStatusLine.textContent = isApoc
        ? '🛋️ 末日家居专场：优先使用五金店【装潢建材包】直接解锁，或用泡面 / 可乐 / 卷纸以物易物！'
        : '🛋️ 末日前家居好物直购：支持资金购买或五金店【装潢建材包】抵扣，解锁后可无限免费摆放！';
      this.elPhonePendingInfo.textContent = `已解锁装饰：${metrics.unlockedDecorCount} / ${metrics.totalDecorCount} · 舒适度 ${metrics.cozyScore}${matCount > 0 ? ` · 🔧建材包 ×${matCount}` : ''}`;
    } else {
      this.elPhoneStatusLine.textContent = isApoc
        ? '⚠️ 信号中断：全城快递已停运，末日后请前往商业街（超市/药房/五金店）免费“零元购”补货！'
        : '灾前倒计时极速仓配：可一键“闪电直达门口”立刻拆箱，覆盖超市生鲜、药房防护与五金重工！';
      this.elPhonePendingInfo.textContent = `门口待拆：${state.porchBoxes.length} 箱 · 次日待送：${state.pendingTomorrowBoxes.length} 箱`;
    }
    this.elPhoneCashInfo.textContent = `可用资金：¥${state.cash.toLocaleString('zh-CN')}`;

    this.elPhoneContent.innerHTML = '';

    if (this.activePhoneTab === 'shop') {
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
        'pet_care_kit',
        'gas_can',
        'solar_module',
        'armor_plate',
        'decor_materials',
        'n95_mask',
        'vitamin_pack',
        'antibiotics',
        'toilet_paper',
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
    } else if (this.activePhoneTab === 'sell') {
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
            this.showToast(`💰 变卖【${res.name}】到账 +¥${res.amount?.toLocaleString('zh-CN')}！去把商业街买空吧！`);
          }
        });
        this.elPhoneContent.appendChild(card);
      }
    } else {
      const barterPool = this.getBarterUnitsAvailable();
      for (const decor of DECORATIONS) {
        const unlocked = state.unlockedDecorations.includes(decor.id);
        const useMaterials = !unlocked && matCount > 0;
        const canAfford = useMaterials
          ? true
          : isApoc
            ? barterPool >= decor.barterCost
            : state.cash >= decor.price;
        const interactTag = decor.interactive
          ? `<span class="shop-tag shop-tag-interact">${INTERACT_LABELS[decor.interactive]}</span>`
          : '';

        const btnLabel = unlocked
          ? '已拥有'
          : useMaterials
            ? `🔧 用建材包解锁 (余${matCount})`
            : isApoc
              ? `末日易物 ×${decor.barterCost}`
              : `立即购买 ¥${decor.price}`;

        const btnClass = unlocked
          ? 'px-btn px-btn-sm shop-btn-owned'
          : useMaterials
            ? 'px-btn px-btn-materials px-btn-sm'
            : isApoc
              ? `px-btn px-btn-warm px-btn-sm${canAfford ? '' : ' unaffordable'}`
              : `px-btn px-btn-gold px-btn-sm${canAfford ? '' : ' unaffordable'}`;

        const card = document.createElement('div');
        card.className = 'shop-card';
        card.innerHTML = `
          <img class="thumb-3d" src="${DECOR_THUMB_URLS[decor.id] ?? ''}" alt="${decor.name}" />
          <div class="shop-card-info">
            <div class="shop-card-name">${decor.name}</div>
            <div class="shop-card-tags">
              <span class="shop-tag">${DECOR_CATEGORY_LABELS[decor.category]}</span>
              <span class="shop-tag">+${decor.cozyBonus} 舒适度</span>
              ${interactTag}
            </div>
            <div class="shop-card-desc">${decor.description}</div>
          </div>
          <button type="button" class="${btnClass}" ${unlocked ? 'disabled' : ''}>
            ${btnLabel}
          </button>
        `;

        if (!unlocked) {
          card.querySelector('button')!.addEventListener('click', () => {
            const method =
              gameStore.getTotalItemCount('decor_materials') > 0
                ? 'materials'
                : gameStore.getState().phase === 'apocalypse'
                  ? 'barter'
                  : 'cash';
            const res = gameStore.unlockDecoration(decor.id, method);
            if (res.ok) {
              sfx.playFullChime();
              this.showToast(res.msg);
            } else {
              sfx.playBonk();
              this.showToast(res.msg);
            }
          });
        }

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
