import { DECOR_THUMB_URLS, ITEM_THUMB_URLS } from '../three/itemThumbnails';
import { sfx } from '../audio/sfx';
import { CONTAINER_MAP, SAFE_HOUSE_CONTAINERS } from '../data/containers';
import {
  DECORATIONS,
  DECORATION_MAP,
  DECOR_CATEGORY_LABELS,
  DECOR_SLOTS,
  DECOR_SLOT_MAP,
  type DecorationId,
  type DecorInteractionKind,
  type DecorSlotDef,
} from '../data/decorations';
import {
  ALARM_PACK_PRICE,
  ALARM_PACK_QTY,
  ARMOR_MAP,
  ARMORS,
  WEAPON_MAP,
  WEAPONS,
} from '../data/gear';
import { DISASTERS, DISASTER_MAP, type WeatherVisualMode } from '../data/disasters';
import { CATEGORY_LABELS, ITEM_MAP, ITEMS, type ContainerKind, type ItemId } from '../data/items';
import { CLUE_STASH_MAP, SHOP_BUILDINGS, SHOP_MAP, type DistrictLocationId } from '../data/locations';
import {
  getRoomsByFloor,
  isOutdoorRoom,
  isRooftopRoom,
  ROOM_MAP,
  type RoomId,
  type SafeHouseFloor,
  type SafeHouseZone,
} from '../data/rooms';
import {
  SNIPER_AMMO_PACK_COST,
  SNIPER_AMMO_PACK_COUNT,
  SNIPER_RIFLE_MAP,
  SNIPER_RIFLES,
  type SniperEnemyKind,
} from '../data/rooftop';
import {
  FARM_CROPS,
  FARM_CROP_MAP,
  FARM_PLOT_DEFS,
  GARDEN_SLOT_DEFS,
  GARDEN_SPECIES,
  GARDEN_SPECIES_MAP,
  GUARD_DOG_INFO,
  POND_CATCHES,
  POND_DAILY_LIMIT,
  type FarmCropId,
  type GardenSpeciesId,
  type PondCatchId,
} from '../data/yard';
import {
  gameEvents,
  type CombatHudState,
  type DayAdvancePayload,
  type GraphicsQuality,
  type PerfStats,
  type SceneTransitionPayload,
} from '../events/gameEvents';
import { gameStore, type CameraMode, type DerivedMetrics, type GameState, type SceneKey } from '../state/gameStore';

type RoomEventSource = 'peephole' | 'radio';
type PhoneTab = 'shop' | 'sell' | 'decor';

interface ActiveToast {
  msg: string;
  count: number;
  el: HTMLDivElement;
  textEl: HTMLSpanElement;
  countEl: HTMLSpanElement;
  hideTimer: number | null;
  removeTimer: number | null;
}

const MAX_TOASTS = 3;
const TOAST_DURATION_MS = 3400;
const DEFAULT_INSPECTOR_HINT =
  '悬停或点击层板上的物资可查看详情与整理；在安全屋内按 <kbd>R</kbd> 或靠近按 <kbd>E</kbd> 自动飞入码齐！';

const CATEGORY_FALLBACK_ICONS: Record<ContainerKind, string> = {
  freezer: '❄️',
  dry: '🌾',
  snack: '🍿',
  water: '💧',
  hardware: '🔧',
  med: '🩺',
  bath: '🛁',
};

const DIRECTLY_CONSUMABLE_ITEMS = new Set<ItemId>([
  'iced_cola',
  'orange_juice',
  'fresh_strawberry',
  'beef_rolls',
  'shrimp_paste',
  'hydro_veggies',
  'luncheon_meat',
  'frozen_dumplings',
  'self_hotpot',
  'hotpot_base',
  'rice_sack',
  'instant_noodles',
  'canned_peach',
  'potato_chips',
  'luosifen',
  'chocolate_bar',
  'cat_food',
  'cat_can',
  'pet_care_kit',
  'water_case',
  'water_jug',
  'vitamin_pack',
]);

const INTERACT_LABELS: Record<DecorInteractionKind, string> = {
  fireplace: '🔥 可开关火',
  vinyl: '🎵 黑胶播歌',
  arcade: '🕹️ 怀旧街机',
  cat_tree: '🐱 橘猫互动',
  telescope: '🔭 露台观景',
  swing: '🪑 秋千互动',
  tea_table: '🍵 品茗互动',
};

const YARD_FEATURED_DECORS = new Set<DecorationId>([
  'furn_yard_swing',
  'furn_tea_pavilion',
  'acc_stone_lantern',
  'acc_wind_chime',
]);

const FARM_YIELD_SHORT_NAMES: Partial<Record<ItemId, string>> = {
  hydro_veggies: '生菜',
  fresh_strawberry: '草莓',
  rice_sack: '大米',
  hotpot_base: '牛油底料',
};

const POND_CATCH_SHORT_NAMES: Record<PondCatchId, string> = {
  silver_carp: '鲫鱼',
  river_shrimp: '河虾',
  rainbow_trout: '彩虹鳟',
  golden_koi: '锦鲤',
  drift_bottle: '漂流瓶',
  frost_char: '红点鲑',
  glow_loach: '荧光鳅',
  amber_crab: '琥珀蟹',
  moss_turtle: '翠甲龟',
};

const DISTRICT_WEATHER_BADGES: Record<WeatherVisualMode, string> = {
  blizzard: '❄️ 暴雪山下十字商业街',
  blackout: '🌑 停电暮色十字商业街',
  blood_moon: '🩸 红月警戒十字商业街',
  acid_rain: '☣️ 酸雨山下十字商业街',
  drought: '☀️ 干旱山下十字商业街',
  rain_calm: '🌧️ 雨夜山下十字商业街',
  clear_pre: '☀️ 晴朗山下十字商业街',
};

const QUALITY_CYCLE: GraphicsQuality[] = ['balanced', 'low', 'ultra'];

const QUALITY_LABELS: Record<GraphicsQuality, string> = {
  low: '流畅',
  balanced: '均衡',
  ultra: '极致',
};

const QUALITY_TOAST_LABELS: Record<GraphicsQuality, string> = {
  low: '流畅 60帧优先',
  balanced: '均衡推荐',
  ultra: '极致光影',
};

export class UIController {
  private activeContainerId: string | null = null;
  private selectedInspectorItemId: ItemId | null = null;
  private inspectorTabsBuilt = false;
  private modalLocked = false;
  private gearClosedAt = 0;
  private farmClosedAt = 0;
  private gardenClosedAt = 0;
  private selectedCropId: FarmCropId = 'lettuce';
  private focusedFarmPlotId: string | null = null;
  private selectedGardenSpeciesId: GardenSpeciesId = 'sakura_bonsai';
  private focusedGardenSlotId: string | null = null;
  private fishingPhase: 'idle' | 'waiting' | 'bite' = 'idle';
  private activeToasts: ActiveToast[] = [];
  private combatHudState: CombatHudState = {
    attackCdRatio: 0,
    blockCdRatio: 0,
    blocking: false,
    alarmCdRatio: 0,
    nearbyDroppedCount: 0,
  };

  private activePhoneTab: PhoneTab = 'shop';
  private activeFloor: SafeHouseFloor = gameStore.getState().safeHouseFloor;
  private activeZone: SafeHouseZone = gameStore.getState().safeHouseZone;
  private activeCameraMode: CameraMode = gameStore.getState().cameraMode;
  private activeRoomFocus: RoomId | 'overview' = 'overview';
  private currentPlayerRoom: RoomId | null = null;
  private activeRoomEventSource: RoomEventSource | null = null;

  private navSceneMode: 'SafeHouseScene' | 'DistrictScene' | null = null;
  private currentDistrictLocation: DistrictLocationId = 'home_gate';
  private activeDistrictFocus: DistrictLocationId | 'overview' = 'overview';

  private decorMode = false;
  private selectedDecorSlotId: string | null = null;
  private slotAutoSelectedOnZoneSwitch = false;
  private currentQuality: GraphicsQuality = 'balanced';
  private perfHudVisible = false;

  private sniperMode = false;
  private lastPointerX = Math.round(window.innerWidth * 0.5);
  private lastPointerY = Math.round(window.innerHeight * 0.5);
  private sniperHitTimer: number | null = null;

  private lastSafeDays = -1;
  private lastCozyScore = -1;
  private sweepComboCount = 0;
  private sweepComboFever = false;
  private sweepComboBonusText = '';
  private lastSynergyKey = '';

  private transitionHideTimer: number | null = null;

  private elPhasePill = document.getElementById('phase-pill')!;
  private elWeatherPill = document.getElementById('weather-pill') as HTMLButtonElement;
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
  private elScrapedPill = document.getElementById('scraped-pill') as HTMLButtonElement;
  private elCartPill = document.getElementById('cart-pill')!;
  private elStatCart = document.getElementById('stat-cart')!;
  private elBtnClearCart = document.getElementById('btn-clear-cart') as HTMLButtonElement;

  private elRoomNavBar = document.getElementById('room-nav-bar')!;
  private elSynergyStrip = document.getElementById('synergy-strip')!;
  private elNavRoomsDivider: HTMLElement | null = null;
  private elNavRoomsGroup: HTMLElement | null = null;
  private elNavDistrictGroup: HTMLElement | null = null;

  private elInspectorPanel = document.getElementById('inspector-panel')!;
  private elInspectorTabs = document.getElementById('inspector-tabs')!;
  private elInspectorTitle = document.getElementById('inspector-title')!;
  private elInspectorSubtitle = document.getElementById('inspector-subtitle')!;
  private elInspectorMedBanner = document.getElementById('inspector-med-banner')!;
  private elInspectorMedCount = document.getElementById('inspector-med-count')!;
  private elBtnTreatScrape = document.getElementById('btn-treat-scrape') as HTMLButtonElement;
  private elInspectorCabinet = document.getElementById('inspector-cabinet')!;
  private elInspectorTiers = document.getElementById('inspector-tiers')!;
  private elInspectorFillLabel = document.getElementById('inspector-fill-label')!;
  private elInspectorFillBadge = document.getElementById('inspector-fill-badge')!;
  private elInspectorFillBar = document.getElementById('inspector-fill-bar')!;
  private elInspectorItemActions = document.getElementById('inspector-item-actions')!;
  private elInspectorSelectedName = document.getElementById('inspector-selected-name')!;
  private elBtnCloseItemActions = document.getElementById('btn-close-item-actions') as HTMLButtonElement;
  private elBtnItemConsume = document.getElementById('btn-item-consume') as HTMLButtonElement;
  private elBtnItemTake = document.getElementById('btn-item-take') as HTMLButtonElement;
  private elBtnItemDiscard = document.getElementById('btn-item-discard') as HTMLButtonElement;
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

  private elWeatherModal = document.getElementById('weather-modal')!;
  private elWeatherSummary = document.getElementById('weather-summary-line')!;
  private elWeatherCurrentCard = document.getElementById('weather-current-card')!;
  private elWeatherBadgesGrid = document.getElementById('weather-badges-grid')!;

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
  private elBtnRoomEventClue: HTMLButtonElement;
  private elGearModal = document.getElementById('gear-modal')!;
  private elGearStatusLine = document.getElementById('gear-status-line')!;
  private elGearLocationBar = document.getElementById('gear-location-bar')!;
  private elGearWeaponsGrid = document.getElementById('gear-weapons-grid')!;
  private elGearArmorsGrid = document.getElementById('gear-armors-grid')!;
  private elGearSniperGrid = document.getElementById('gear-sniper-grid')!;
  private elGearSniperAmmoBar = document.getElementById('gear-sniper-ammo-bar')!;
  private elGearModalFooter = document.getElementById('gear-modal-footer')!;
  private elFarmModal = document.getElementById('farm-modal')!;
  private elFarmStatusLine = document.getElementById('farm-status-line')!;
  private elFarmModalBody = document.getElementById('farm-modal-body')!;
  private elBtnCloseFarm = document.getElementById('btn-close-farm') as HTMLButtonElement;
  private elGardenModal = document.getElementById('garden-modal')!;
  private elGardenStatusLine = document.getElementById('garden-status-line')!;
  private elGardenModalBody = document.getElementById('garden-modal-body')!;
  private elBtnCloseGarden = document.getElementById('btn-close-garden') as HTMLButtonElement;
  private elFishingPromptPill = document.getElementById('fishing-prompt-pill') as HTMLButtonElement;
  private elFishingPromptText = document.getElementById('fishing-prompt-text')!;
  private elFishingPromptCount = document.getElementById('fishing-prompt-count')!;
  private elResetConfirmModal = document.getElementById('reset-confirm-modal')!;

  private elContextHint = document.getElementById('context-hint-text')!;
  private elSceneBadge = document.getElementById('scene-badge')!;
  private elBtnTravel = document.getElementById('btn-travel') as HTMLButtonElement;
  private elBtnStockAll = document.getElementById('btn-stock-all') as HTMLButtonElement;
  private elBtnDecor = document.getElementById('btn-decor') as HTMLButtonElement;
  private elBtnGear = document.getElementById('btn-gear') as HTMLButtonElement;
  private elBtnCombatAttack = document.getElementById('btn-combat-attack') as HTMLButtonElement;
  private elBtnCombatBlock = document.getElementById('btn-combat-block') as HTMLButtonElement;
  private elBtnCombatAlarm = document.getElementById('btn-combat-alarm') as HTMLButtonElement;
  private elCdCombatAttack = document.getElementById('cd-combat-attack')!;
  private elCdCombatBlock = document.getElementById('cd-combat-block')!;
  private elCdCombatAlarm = document.getElementById('cd-combat-alarm')!;
  private elCombatAttackIcon = document.getElementById('combat-attack-icon')!;
  private elCombatBlockLabel = document.getElementById('combat-block-label')!;
  private elCombatAlarmLabel = document.getElementById('combat-alarm-label')!;
  private elBtnPhone = document.getElementById('btn-phone') as HTMLButtonElement;
  private elBtnNextDay = document.getElementById('btn-next-day') as HTMLButtonElement;
  private elBtnQuality = document.getElementById('btn-quality') as HTMLButtonElement;
  private elBtnSound = document.getElementById('btn-sound') as HTMLButtonElement;

  private elPerfOverlay = document.getElementById('perf-overlay')!;
  private elSniperHud = document.getElementById('sniper-hud')!;
  private elSniperReticle = document.getElementById('sniper-reticle')!;
  private elSniperHitMarker = document.getElementById('sniper-hit-marker')!;
  private elSniperRifleName = document.getElementById('sniper-rifle-name')!;
  private elSniperZoomBadge = document.getElementById('sniper-zoom-badge')!;
  private elSniperBreathBadge = document.getElementById('sniper-breath-badge')!;
  private elSniperThreats = document.getElementById('sniper-threats')!;
  private elSniperKills = document.getElementById('sniper-kills')!;
  private elSniperAmmoPill = document.getElementById('sniper-ammo-pill')!;
  private elSniperAmmoReadout = document.getElementById('sniper-ammo-readout')!;
  private elSniperReloadTag = document.getElementById('sniper-reload-tag')!;
  private elSniperControlsBar = document.getElementById('sniper-controls-bar')!;
  private elBtnSniperWave = document.getElementById('btn-sniper-wave') as HTMLButtonElement;
  private elBtnSniperReload = document.getElementById('btn-sniper-reload') as HTMLButtonElement;
  private elBtnSniperExit = document.getElementById('btn-sniper-exit') as HTMLButtonElement;
  private elToastStack = document.getElementById('toast-stack')!;
  private elTransitionCurtain = document.getElementById('scene-transition-curtain')!;
  private elTransitionIcon = document.getElementById('transition-icon')!;
  private elTransitionLabel = document.getElementById('transition-label')!;
  private elDayBanner = document.getElementById('day-banner')!;
  private elDayBannerCard = document.getElementById('day-banner-card')!;
  private elDayBannerTag = document.getElementById('day-banner-tag')!;
  private elDayBannerTitle = document.getElementById('day-banner-title')!;
  private elDayBannerDesc = document.getElementById('day-banner-desc')!;
  private elDayBannerExtra = document.getElementById('day-banner-extra')!;

  constructor() {
    const existingClueBtn = document.getElementById('btn-room-event-clue') as HTMLButtonElement | null;
    if (existingClueBtn) {
      this.elBtnRoomEventClue = existingClueBtn;
    } else {
      const clueBtn = document.createElement('button');
      clueBtn.id = 'btn-room-event-clue';
      clueBtn.type = 'button';
      clueBtn.className = 'room-event-btn room-event-btn-clue hidden';
      this.elBtnRoomEventBarter.parentElement?.appendChild(clueBtn);
      this.elBtnRoomEventClue = clueBtn;
    }

    this.rebuildNavBarForScene(gameStore.getState().currentScene === 'SafeHouseScene');
    this.buildInspectorTabs();
    this.inspectorTabsBuilt = true;
    this.bindEvents();
    gameStore.setToastHandler((msg) => this.showToast(msg));

    gameStore.subscribe((state, metrics) => {
      this.renderHUD(state, metrics);
      if (state.safeHouseFloor !== this.activeFloor || state.safeHouseZone !== this.activeZone) {
        this.syncFloorAndZoneUI(state.safeHouseFloor, state.safeHouseZone);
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
      if (!this.elWeatherModal.classList.contains('hidden')) {
        this.renderWeatherModal();
      }
      if (!this.elGearModal.classList.contains('hidden')) {
        this.renderGearModal();
      }
      if (!this.elFarmModal.classList.contains('hidden')) {
        this.renderFarmModal();
      }
      if (!this.elGardenModal.classList.contains('hidden')) {
        this.renderGardenModal();
      }
      if (!this.elRoomEventModal.classList.contains('hidden') && this.activeRoomEventSource === 'radio') {
        this.syncRoomEventRadioClueButton();
      }
    });

    gameEvents.on('textures-ready', () => {
      if (!this.inspectorTabsBuilt) {
        this.buildInspectorTabs();
        this.inspectorTabsBuilt = true;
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
      if (!this.elWeatherModal.classList.contains('hidden')) {
        this.renderWeatherModal();
      }
    });

    gameEvents.on('open-gear-shop', () => {
      if (performance.now() - this.gearClosedAt < 80) return;
      this.openGearModal();
    });

    gameEvents.on('open-farm-modal', (focusPlotId) => {
      if (performance.now() - this.farmClosedAt < 80) return;
      this.openFarmModal(focusPlotId);
    });

    gameEvents.on('open-garden-modal', (focusSlotId) => {
      if (performance.now() - this.gardenClosedAt < 80) return;
      this.openGardenModal(focusSlotId);
    });

    gameEvents.on('fishing-state-changed', ({ phase, caughtToday, limit }) => {
      this.fishingPhase = phase;
      this.updateFishingPromptPill(phase, caughtToday, limit);
    });

    gameEvents.on('spring-water-changed', () => {
      const state = gameStore.getState();
      this.renderHUD(state, gameStore.getMetrics());
      if (!this.elGardenModal.classList.contains('hidden')) {
        this.renderGardenModal();
      }
      if (!this.elFarmModal.classList.contains('hidden')) {
        this.renderFarmModal();
      }
      if (!this.elCodexModal.classList.contains('hidden')) {
        this.renderCodexModal();
      }
      if (!this.elWeatherModal.classList.contains('hidden')) {
        this.renderWeatherModal();
      }
    });

    gameEvents.on('dog-fish-dig', () => {
      const state = gameStore.getState();
      this.renderHUD(state, gameStore.getMetrics());
      if (!this.elFarmModal.classList.contains('hidden')) {
        this.renderFarmModal();
      }
      if (!this.elGardenModal.classList.contains('hidden')) {
        this.renderGardenModal();
      }
      if (!this.elCodexModal.classList.contains('hidden')) {
        this.renderCodexModal();
      }
    });

    gameEvents.on('cableway-dispatched', ({ boxCount, itemCount }) => {
      const state = gameStore.getState();
      this.renderHUD(state, gameStore.getMetrics());
      this.showToast(`🚡 索道速运已发车！${itemCount} 件物资直运山顶（速运仓第 ${boxCount} 箱）`);
      if (!this.elCodexModal.classList.contains('hidden')) {
        this.renderCodexModal();
      }
      if (this.activeContainerId) {
        this.renderInspector(this.activeContainerId);
      }
    });

    gameEvents.on('cableway-unboxed', ({ moved, overflow }) => {
      const state = gameStore.getState();
      this.renderHUD(state, gameStore.getMetrics());
      if (moved > 0 && overflow > 0) {
        this.showToast(`📦 索道卸货完成！${moved} 件物资已自动归仓，另有 ${overflow} 件暂留推车/卸货箱`);
      } else if (moved > 0) {
        this.showToast(`📦 索道卸货完成！${moved} 件物资已自动分拣入库！`);
      } else if (overflow > 0) {
        this.showToast(`📦 对应货架已满，${overflow} 件索道物资暂留推车/卸货箱内`);
      }
      if (!this.elCodexModal.classList.contains('hidden')) {
        this.renderCodexModal();
      }
      if (this.activeContainerId) {
        this.renderInspector(this.activeContainerId);
      }
    });

    gameEvents.on('clue-discovered', ({ stashId, source, title, hint }) => {
      const state = gameStore.getState();
      this.renderHUD(state, gameStore.getMetrics());
      this.updateDistrictPillHighlights();
      const def = CLUE_STASH_MAP[stashId];
      const locLabel = def
        ? this.getDistrictLocationDisplayName(def.shopId ?? def.locationId)
        : '🏘️ 十字商业街';
      const sourceLabel =
        source === 'radio'
          ? '📡 短波电台破译'
          : source === 'watchtower'
            ? '🔭 哨塔瞭望发现'
            : source === 'pond_drift'
              ? '🍾 漂流瓶发现'
              : '🐕 阿柴刨出';
      this.showToast(`${sourceLabel}山下秘宝线索【${locLabel}】${title}：${hint}`);
      if (!this.elRoomEventModal.classList.contains('hidden') && this.activeRoomEventSource === 'radio') {
        this.syncRoomEventRadioClueButton();
      }
      if (!this.elCodexModal.classList.contains('hidden')) {
        this.renderCodexModal();
      }
      if (!this.elGardenModal.classList.contains('hidden')) {
        this.renderGardenModal();
      }
    });

    gameEvents.on('clue-claimed', ({ title, rewardSummary }) => {
      const state = gameStore.getState();
      this.renderHUD(state, gameStore.getMetrics());
      this.updateDistrictPillHighlights();
      this.showToast(`🗺️ 山下秘宝到手【${title}】！${rewardSummary}`);
      if (!this.elCodexModal.classList.contains('hidden')) {
        this.renderCodexModal();
      }
    });

    gameEvents.on('estate-feast', ({ tier, label, moodGain }) => {
      const state = gameStore.getState();
      this.renderHUD(state, gameStore.getMetrics());
      this.lastSynergyKey = '';
      this.renderSynergyStrip();
      const buffPill = this.elSynergyStrip.querySelector<HTMLElement>('.synergy-pill[data-synergy="expedition_buff"]');
      if (buffPill) {
        buffPill.classList.remove('synergy-pill-pop');
        void buffPill.offsetWidth;
        buffPill.classList.add('synergy-pill-pop');
      }
      if (!this.elCodexModal.classList.contains('hidden')) {
        this.renderCodexModal();
      }
      // Show a clean feast toast only if the emitter did not synchronously post one via notifyToast()
      queueMicrotask(() => {
        const alreadyToasted = this.activeToasts.some(
          (t) => t.msg.includes('庄园山珍全席盛宴') || t.msg.includes('丰盛农家火锅')
        );
        if (!alreadyToasted) {
          this.showToast(
            tier === 2
              ? `🌟 庄园山珍全席盛宴开席！心情 +${moodGain}% · 已激活【${label}】`
              : `🍲 丰盛农家火锅开锅！心情 +${moodGain}% · 已激活【${label}】`
          );
        }
      });
    });

    gameEvents.on('sweep-combo', ({ count, fever, bonusText }) => {
      const increased = count >= 2 && count !== this.sweepComboCount;
      this.sweepComboCount = Math.max(0, count);
      this.sweepComboFever = Boolean(fever && count >= 3);
      this.sweepComboBonusText = bonusText ?? '';
      this.renderSynergyStrip(increased);
    });

    gameEvents.on('game-reset', () => {
      if (this.sniperMode) {
        this.setSniperModeUI(false);
      }
      this.sweepComboCount = 0;
      this.sweepComboFever = false;
      this.sweepComboBonusText = '';
      this.lastSynergyKey = '';
      this.elRoomNavBar.querySelectorAll('.has-clue').forEach((el) => {
        el.classList.remove('has-clue');
      });
      this.updateDistrictPillHighlights();
      this.updateRooftopNavPill();
      this.renderSynergyStrip();
      if (this.activeRoomEventSource === 'radio') {
        this.syncRoomEventRadioClueButton();
      }
    });

    gameEvents.on('rooftop-changed', () => {
      const state = gameStore.getState();
      this.renderHUD(state, gameStore.getMetrics());
      this.updateRooftopNavPill();
      this.lastSynergyKey = '';
      this.renderSynergyStrip();
      if (this.sniperMode) {
        this.syncSniperHudFromStore();
      }
      if (!this.elCodexModal.classList.contains('hidden')) {
        this.renderCodexModal();
      }
      if (!this.elGearModal.classList.contains('hidden')) {
        this.renderGearModal();
      }
      if (!this.elPhoneModal.classList.contains('hidden')) {
        this.renderPhoneModal();
      }
      if (!this.elWeatherModal.classList.contains('hidden')) {
        this.renderWeatherModal();
      }
    });

    gameEvents.on('sniper-mode-change', (active) => {
      this.setSniperModeUI(active);
    });

    gameEvents.on('sniper-state-update', (payload) => {
      this.renderSniperHudState(payload);
    });

    gameEvents.on('sniper-kill', (payload) => {
      this.handleSniperKill(payload);
    });

    gameEvents.on('combat-hud-state', (hudState) => {
      this.combatHudState = hudState;
      this.renderCombatSkillCooldowns();
    });

    gameEvents.on('open-inspector', (containerId) => this.openInspector(containerId));
    gameEvents.on('close-inspector', () => this.closeInspector());

    gameEvents.on('switch-floor', (floor) => {
      this.syncFloorAndZoneUI(floor, gameStore.getState().safeHouseZone);
    });

    gameEvents.on('safehouse-zone-changed', (zone) => {
      this.syncZoneUI(zone);
    });

    gameEvents.on('enter-safehouse-zone', ({ zone, entry }) => {
      if (zone === 'rooftop' && this.decorMode) {
        gameEvents.emit('toggle-decor-mode', false);
        return;
      }
      if (!this.decorMode) return;
      this.slotAutoSelectedOnZoneSwitch = true;
      if (zone === 'yard' && entry) {
        const targetRoom: RoomId = entry === 'back' ? 'back_yard' : 'front_yard';
        const matchSlot = DECOR_SLOTS.find(
          (s) => s.floor === 'ground' && Boolean(s.outdoor) && s.roomId === targetRoom
        );
        if (matchSlot && matchSlot.id !== this.selectedDecorSlotId) {
          this.selectedDecorSlotId = matchSlot.id;
          this.slotAutoSelectedOnZoneSwitch = false;
          this.renderDecorPanel();
        }
      }
    });

    gameEvents.on('camera-mode', (mode) => {
      this.syncCameraModeUI(mode);
    });

    gameEvents.on('focus-room', (roomId) => {
      if (roomId !== 'overview') {
        const roomDef = ROOM_MAP[roomId];
        if (roomDef) {
          const nextZone: SafeHouseZone = isRooftopRoom(roomDef.id)
            ? 'rooftop'
            : isOutdoorRoom(roomDef.id)
              ? 'yard'
              : roomDef.floor === 'ground'
                ? 'interior'
                : this.activeZone;
          if (
            roomDef.floor !== this.activeFloor ||
            (roomDef.floor === 'ground' && nextZone !== this.activeZone)
          ) {
            this.syncFloorAndZoneUI(roomDef.floor, nextZone);
          }
        }
      }
      this.setActiveRoomPill(roomId);
    });

    gameEvents.on('current-room-changed', (roomId) => {
      this.setCurrentPlayerRoom(roomId);
      this.updateZoneFloorHighlights();
      this.updateSceneBadge(gameStore.getState());
      if (this.slotAutoSelectedOnZoneSwitch && this.decorMode && roomId) {
        this.slotAutoSelectedOnZoneSwitch = false;
        const preferredSlots = this.getPreferredSlotsForCurrentView();
        const roomSlot = preferredSlots.find((s) => s.roomId === roomId);
        if (roomSlot && roomSlot.id !== this.selectedDecorSlotId) {
          this.selectedDecorSlotId = roomSlot.id;
          this.renderDecorPanel();
        }
      }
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

    gameEvents.on('scene-transition', (payload) => {
      this.playSceneTransition(payload);
    });

    gameEvents.on('toggle-decor-mode', (explicit) => {
      const next = explicit === undefined ? !this.decorMode : explicit;
      this.applyDecorModeUI(next);
    });

    gameEvents.on('select-decor-slot', (slotId) => {
      this.slotAutoSelectedOnZoneSwitch = false;
      if (slotId && DECOR_SLOT_MAP[slotId]) {
        const slot = DECOR_SLOT_MAP[slotId];
        const targetZone: SafeHouseZone =
          slot.floor === 'ground' ? (slot.outdoor ? 'yard' : 'interior') : this.activeZone;
        this.selectedDecorSlotId = slotId;
        if (slot.floor !== this.activeFloor || (slot.floor === 'ground' && this.activeZone !== targetZone)) {
          this.syncFloorAndZoneUI(slot.floor, targetZone);
        }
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
    gameEvents.on('open-weather-modal', () => this.openWeatherModal());
    gameEvents.on('quality-changed', (quality) => this.syncQualityButton(quality));
    gameEvents.on('toggle-perf-hud', (explicit) => {
      const next = explicit === undefined ? !this.perfHudVisible : explicit;
      this.perfHudVisible = next;
      this.elPerfOverlay.classList.toggle('hidden', !this.perfHudVisible);
      if (this.perfHudVisible && !this.elPerfOverlay.textContent) {
        this.elPerfOverlay.innerHTML = `<span class="perf-fps perf-fps-good">FPS --</span><span class="perf-sep">·</span><span class="perf-meta">采样中… [${QUALITY_LABELS[this.currentQuality]}]</span>`;
      }
    });
    gameEvents.on('perf-stats', (stats) => this.renderPerfOverlay(stats));
    gameEvents.on('context-hint', (text) => {
      this.elContextHint.textContent = text.replace(/顶部提示/g, '底部提示');
    });
  }

  public isModalBlockingInput(): boolean {
    return (
      !this.elPhoneModal.classList.contains('hidden') ||
      !this.elCodexModal.classList.contains('hidden') ||
      !this.elWeatherModal.classList.contains('hidden') ||
      !this.elRoomEventModal.classList.contains('hidden') ||
      !this.elGearModal.classList.contains('hidden') ||
      !this.elFarmModal.classList.contains('hidden') ||
      !this.elGardenModal.classList.contains('hidden') ||
      !this.elResetConfirmModal.classList.contains('hidden') ||
      !this.elDayBanner.classList.contains('hidden')
    );
  }

  private syncModalLockState(): void {
    const dayBannerVisible = !this.elDayBanner.classList.contains('hidden');
    this.elBtnNextDay.disabled = dayBannerVisible;

    const blocked = this.isModalBlockingInput();
    document.body.classList.toggle('modal-open', blocked);
    if (blocked !== this.modalLocked) {
      this.modalLocked = blocked;
      gameEvents.emit('modal-lock-change', blocked);
    }
  }

  private renderThumbHtml(url: string | undefined, alt: string, fallbackIcon = '📦'): string {
    if (url) {
      return `<img class="thumb-3d" src="${url}" alt="${alt}" />`;
    }
    return `<div class="thumb-placeholder" aria-label="${alt}" title="${alt}"><span>${fallbackIcon}</span></div>`;
  }

  private escapeHtml(text: string): string {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  private escapeAttr(text: string): string {
    return this.escapeHtml(text).replace(/'/g, '&#39;');
  }

  private bindEvents(): void {
    this.elScrapedPill.addEventListener('click', () => {
      if (gameStore.getState().currentScene === 'SafeHouseScene') {
        this.handleTreatScrape();
      } else {
        sfx.playPop(2);
        this.showToast('🩹 轻度擦伤（移速 -18%）：返回山顶安全屋后点击顶部擦伤徽章或 1F 医药柜即可疗伤！');
      }
    });

    this.elBtnTreatScrape.addEventListener('click', () => {
      this.handleTreatScrape();
    });

    this.elBtnGear.addEventListener('click', () => this.toggleGearModal());
    document.getElementById('btn-close-gear')!.addEventListener('click', () => this.closeGearModal());
    this.elGearModal.addEventListener('click', (e) => {
      if (e.target === this.elGearModal) {
        this.closeGearModal();
      }
    });

    this.elBtnCloseFarm.addEventListener('click', () => this.closeFarmModal());
    this.elFarmModal.addEventListener('click', (e) => {
      if (e.target === this.elFarmModal) {
        this.closeFarmModal();
      }
    });

    this.elBtnCloseGarden.addEventListener('click', () => this.closeGardenModal());
    this.elGardenModal.addEventListener('click', (e) => {
      if (e.target === this.elGardenModal) {
        this.closeGardenModal();
      }
    });

    this.elFishingPromptPill.addEventListener('click', (e) => {
      e.stopPropagation();
      this.elFishingPromptPill.blur();
      gameEvents.emit('trigger-pond-cast');
    });

    this.elBtnCombatAttack.addEventListener('click', () => {
      this.elBtnCombatAttack.blur();
      gameEvents.emit('trigger-combat-action', 'attack');
    });

    this.elBtnCombatBlock.addEventListener('click', () => {
      this.elBtnCombatBlock.blur();
      gameEvents.emit('trigger-combat-action', 'block');
    });

    this.elBtnCombatAlarm.addEventListener('click', () => {
      this.elBtnCombatAlarm.blur();
      gameEvents.emit('trigger-combat-action', 'alarm');
    });

    this.elBtnClearCart.addEventListener('click', (e) => {
      e.stopPropagation();
      const res = gameStore.clearCartOverflow();
      if (res.removed > 0) {
        sfx.playUnbox();
        this.showToast(`🧹 已整理清理推车中 ${res.removed} 件物资，推车已恢复畅通！`);
      } else {
        this.showToast('🛒 当前推车已空，无需清理');
      }
    });

    this.elBtnCloseItemActions.addEventListener('click', () => {
      this.selectedInspectorItemId = null;
      this.resetInspectorHoverDetail();
      if (this.activeContainerId) {
        this.renderInspector(this.activeContainerId);
      }
    });

    this.elBtnItemConsume.addEventListener('click', () => {
      const cid = this.activeContainerId;
      const itemId = this.selectedInspectorItemId;
      if (!cid || !itemId) return;
      const res = gameStore.consumeContainerItem(cid, itemId);
      if (res.ok) {
        sfx.playPop(5);
      } else {
        sfx.playBonk();
      }
      this.showToast(res.message);
    });

    this.elBtnItemTake.addEventListener('click', () => {
      const cid = this.activeContainerId;
      const itemId = this.selectedInspectorItemId;
      if (!cid || !itemId) return;
      const res = gameStore.takeItemToCart(cid, itemId, 1);
      if (res.ok && res.moved > 0) {
        sfx.playPop(3);
        this.showToast(`🛒 已取出【${ITEM_MAP[itemId].name} ×${res.moved}】装回推车`);
      } else {
        sfx.playBonk();
        this.showToast(res.reason ?? '推车已满，请先一键上架或点击推车旁的「清理」！');
      }
    });

    this.elBtnItemDiscard.addEventListener('click', () => {
      const cid = this.activeContainerId;
      const itemId = this.selectedInspectorItemId;
      if (!cid || !itemId) return;
      const res = gameStore.discardContainerItem(cid, itemId, 1);
      if (res.ok && res.removed > 0) {
        sfx.playUnbox();
        this.showToast(`🧹 已打包整理【${ITEM_MAP[itemId].name} ×${res.removed}】，货架腾出空间！`);
      } else {
        sfx.playBonk();
      }
    });

    this.elBtnStockAll.addEventListener('click', () => {
      if (gameStore.getState().currentScene !== 'SafeHouseScene') {
        this.showToast('请先推车返回山顶安全屋，再一键分拣上架！');
        return;
      }
      gameEvents.emit('trigger-stock-all');
    });

    this.elBtnDecor.addEventListener('click', () => {
      const st = gameStore.getState();
      if (st.currentScene !== 'SafeHouseScene') {
        this.showToast('请先返回山顶安全屋，再开启装扮工坊布置房间！');
        return;
      }
      if (!this.decorMode && st.safeHouseFloor === 'ground' && st.safeHouseZone === 'rooftop') {
        sfx.playPop(2);
        this.showToast('🏔️ 装扮工坊支持前/后院与室内 1F/2F/B1，已为你保留当前天台视角');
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
    document.getElementById('btn-close-phone')!.addEventListener('click', () => this.closePhoneModal());
    this.elPhoneModal.addEventListener('click', (e) => {
      if (e.target === this.elPhoneModal) {
        this.closePhoneModal();
      }
    });

    document.getElementById('btn-codex')!.addEventListener('click', () => this.toggleCodexModal());
    document.getElementById('btn-close-codex')!.addEventListener('click', () => this.closeCodexModal());
    this.elCodexModal.addEventListener('click', (e) => {
      if (e.target === this.elCodexModal) {
        this.closeCodexModal();
      }
    });

    this.elWeatherPill.addEventListener('click', () => this.toggleWeatherModal());
    document.getElementById('btn-close-weather')!.addEventListener('click', () => this.closeWeatherModal());
    this.elWeatherModal.addEventListener('click', (e) => {
      if (e.target === this.elWeatherModal) {
        this.closeWeatherModal();
      }
    });

    document.getElementById('btn-close-room-event')!.addEventListener('click', () => this.closeRoomEventModal());
    this.elRoomEventModal.addEventListener('click', (e) => {
      if (e.target === this.elRoomEventModal) {
        this.closeRoomEventModal();
      }
    });
    this.elBtnRoomEventRefuse.addEventListener('click', () => this.handleRoomEventAction('refuse'));
    this.elBtnRoomEventBarter.addEventListener('click', () => this.handleRoomEventAction('barter'));
    this.elBtnRoomEventClue.addEventListener('click', () => this.handleRadioClueScan());

    document.getElementById('btn-close-inspector')!.addEventListener('click', () => this.closeInspector());

    this.elBtnNextDay.addEventListener('click', () => {
      if (!this.elDayBanner.classList.contains('hidden')) return;
      this.elBtnNextDay.blur();
      const info = gameStore.advanceDay();
      this.handleDayAdvanced(info);
      gameEvents.emit('day-advanced', info);
    });

    this.elDayBanner.addEventListener('click', () => {
      this.closeDayBanner();
    });

    this.elBtnTravel.addEventListener('click', () => {
      if (this.decorMode) {
        gameEvents.emit('toggle-decor-mode', false);
      }
      const target: SceneKey =
        gameStore.getState().currentScene === 'SafeHouseScene' ? 'DistrictScene' : 'SafeHouseScene';
      gameEvents.emit('travel-scene', target);
    });

    this.elBtnQuality.addEventListener('click', () => {
      this.elBtnQuality.blur();
      const idx = QUALITY_CYCLE.indexOf(this.currentQuality);
      const next = QUALITY_CYCLE[(idx + 1) % QUALITY_CYCLE.length];
      sfx.playPop(3);
      this.syncQualityButton(next);
      gameEvents.emit('set-quality', next);
      this.showToast(`⚡ 画质已切换为【${QUALITY_TOAST_LABELS[next]}】`);
    });

    this.elBtnSound.addEventListener('click', () => {
      const muted = sfx.toggleMute();
      this.elBtnSound.textContent = muted ? '🔇' : '🔊';
    });

    document.getElementById('btn-reset')!.addEventListener('click', () => {
      sfx.playOpenFridge();
      this.openResetConfirmModal();
    });

    document.getElementById('btn-close-reset-confirm')!.addEventListener('click', () => this.closeResetConfirmModal());
    document.getElementById('btn-cancel-reset')!.addEventListener('click', () => this.closeResetConfirmModal());
    this.elResetConfirmModal.addEventListener('click', (e) => {
      if (e.target === this.elResetConfirmModal) {
        this.closeResetConfirmModal();
      }
    });
    document.getElementById('btn-confirm-reset')!.addEventListener('click', () => this.executeGameReset());

    document.querySelectorAll('.phone-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = (btn as HTMLElement).dataset.tab as PhoneTab;
        this.activePhoneTab = tab;
        document.querySelectorAll('.phone-tab').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.renderPhoneModal();
      });
    });

    // Smooth cursor tracking for matte sniper scope reticle (zero layout reflow via translate3d)
    window.addEventListener(
      'pointermove',
      (e) => {
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
        if (this.sniperMode) {
          this.elSniperReticle.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0)`;
        }
      },
      { passive: true }
    );

    const stopSniperCanvasFire = (e: Event): void => {
      e.stopPropagation();
    };
    this.elSniperControlsBar.addEventListener('pointerdown', stopSniperCanvasFire);
    this.elSniperControlsBar.addEventListener('mousedown', stopSniperCanvasFire);
    this.elSniperControlsBar.addEventListener('click', stopSniperCanvasFire);
    this.elSniperControlsBar.addEventListener('pointerenter', () => {
      this.elSniperReticle.classList.add('is-over-controls');
    });
    this.elSniperControlsBar.addEventListener('pointerleave', () => {
      this.elSniperReticle.classList.remove('is-over-controls');
    });

    this.elBtnSniperWave.addEventListener('click', (e) => {
      e.stopPropagation();
      this.elBtnSniperWave.blur();
      sfx.playPop(4);
      gameEvents.emit('sniper-trigger-wave');
    });

    this.elBtnSniperReload.addEventListener('click', (e) => {
      e.stopPropagation();
      this.elBtnSniperReload.blur();
      gameEvents.emit('sniper-reload-request');
    });

    this.elBtnSniperExit.addEventListener('click', (e) => {
      e.stopPropagation();
      this.elBtnSniperExit.blur();
      sfx.playOpenFridge();
      gameEvents.emit('sniper-mode-change', false);
    });

    // Global keyboard shortcuts (P = Phone, Tab = Codex, Esc/Space/Enter for blocking overlays)
    window.addEventListener('keydown', (e) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }

      if (!this.elDayBanner.classList.contains('hidden')) {
        if (e.key === 'Escape' || e.key === ' ' || e.code === 'Space' || e.key === 'Enter') {
          e.preventDefault();
          this.closeDayBanner();
        } else if (e.key === 'p' || e.key === 'P' || e.key === 'g' || e.key === 'G' || e.key === 'Tab') {
          e.preventDefault();
          e.stopImmediatePropagation();
        }
        return;
      }

      if (!this.elResetConfirmModal.classList.contains('hidden')) {
        if (e.key === 'Escape') {
          e.preventDefault();
          this.closeResetConfirmModal();
        } else if (e.key === 'p' || e.key === 'P' || e.key === 'g' || e.key === 'G' || e.key === 'Tab') {
          e.preventDefault();
          e.stopImmediatePropagation();
        }
        return;
      }

      if (this.sniperMode) {
        if (e.key === 'p' || e.key === 'P' || e.key === 'g' || e.key === 'G' || e.key === 'Tab') {
          e.preventDefault();
          e.stopImmediatePropagation();
        } else if (e.key === 'Escape' && !this.isModalBlockingInput()) {
          e.preventDefault();
          gameEvents.emit('sniper-mode-change', false);
        }
        return;
      }

      if (e.key === 'p' || e.key === 'P') {
        e.preventDefault();
        this.togglePhoneModal();
      } else if (e.key === 'g' || e.key === 'G') {
        e.preventDefault();
        e.stopImmediatePropagation();
        this.toggleGearModal();
      } else if (e.key === 'Tab') {
        e.preventDefault();
        this.toggleCodexModal();
      } else if (e.key === 'Escape') {
        if (!this.elRoomEventModal.classList.contains('hidden')) {
          this.closeRoomEventModal();
        } else if (!this.elFarmModal.classList.contains('hidden')) {
          this.closeFarmModal();
        } else if (!this.elGardenModal.classList.contains('hidden')) {
          this.closeGardenModal();
        } else if (!this.elGearModal.classList.contains('hidden')) {
          this.closeGearModal();
        } else if (!this.elWeatherModal.classList.contains('hidden')) {
          this.closeWeatherModal();
        } else if (!this.elPhoneModal.classList.contains('hidden')) {
          this.closePhoneModal();
        } else if (!this.elCodexModal.classList.contains('hidden')) {
          this.closeCodexModal();
        } else if (this.decorMode) {
          gameEvents.emit('toggle-decor-mode', false);
        } else if (this.activeContainerId) {
          this.closeInspector();
        }
      }
    });
  }

  private clearSceneTransitionUI(): void {
    if (this.transitionHideTimer !== null) {
      window.clearTimeout(this.transitionHideTimer);
      this.transitionHideTimer = null;
    }
    this.elTransitionCurtain.classList.remove('is-active', 'visible', 'fading-out');
    this.elTransitionCurtain.classList.add('hidden');
    this.elTransitionCurtain.removeAttribute('data-weather');
    this.elTransitionCurtain.removeAttribute('data-direction');
  }

  private playSceneTransition(payload: SceneTransitionPayload): void {
    const { to, label, direction, durationMs, weather } = payload;
    this.clearSceneTransitionUI();

    const resolvedDirection: 'downhill' | 'uphill' =
      direction ?? (to === 'SafeHouseScene' ? 'uphill' : 'downhill');
    const resolvedWeather = weather ?? gameStore.getWeatherVisualMode();
    const totalMs = Math.max(480, Math.round(durationMs ?? 1180));

    this.elTransitionIcon.textContent = resolvedDirection === 'downhill' ? '🚡' : '🏔️';
    this.elTransitionLabel.textContent =
      label ||
      (resolvedDirection === 'downhill'
        ? '沿盘山峡谷下山进镇...'
        : '沿盘山道攀登 · 返回山顶安全屋...');

    this.elTransitionCurtain.dataset.weather = resolvedWeather;
    this.elTransitionCurtain.dataset.direction = resolvedDirection;
    this.elTransitionCurtain.style.setProperty('--transition-duration', `${totalMs}ms`);

    this.elTransitionCurtain.classList.remove('hidden');
    void this.elTransitionCurtain.offsetWidth;
    this.elTransitionCurtain.classList.add('is-active');

    this.transitionHideTimer = window.setTimeout(() => {
      this.clearSceneTransitionUI();
    }, totalMs + 40);
  }

  private updateSceneBadge(state: GameState): void {
    const isApoc = state.phase === 'apocalypse';
    const inHome = state.currentScene === 'SafeHouseScene';

    if (inHome) {
      if (this.activeFloor === 'basement') {
        this.elSceneBadge.textContent = '🛡️ B1 山腹战备库（恒温冷库·大宗仓）';
        return;
      }
      if (this.activeZone === 'rooftop') {
        this.elSceneBadge.textContent = '🏔️ 山顶安全屋 · 露天战术天台（太阳能·雨水·盆栽·狙击点）';
        return;
      }
      if (this.activeZone === 'yard') {
        if (this.currentPlayerRoom === 'back_yard') {
          this.elSceneBadge.textContent = '🎋 山顶庄园 · 后院园林（山泉池塘·盆栽露台）';
        } else {
          this.elSceneBadge.textContent = isApoc
            ? '🌻 山顶庄园 · 前院（电网防线·堡垒外景）'
            : '🌻 山顶庄园 · 前院（堡垒外景·菜地）';
        }
        return;
      }
      this.elSceneBadge.textContent = isApoc
        ? '🏠 山顶堡垒 · 室内生活层（电网封锁）'
        : '🏠 山顶安全屋 · 室内生活层（备灾中）';
      return;
    }

    const loc = this.currentDistrictLocation;
    if (loc === 'home_gate') {
      this.elSceneBadge.textContent = '⛰️ 上山盘山道口（返回山顶安全屋）';
      return;
    }
    if (loc === 'plaza') {
      this.elSceneBadge.textContent = '🏮 老街夜市小广场 · 露天摊位';
      return;
    }
    if (loc !== 'street') {
      const shop = SHOP_MAP[loc];
      if (shop) {
        this.elSceneBadge.textContent = `${shop.icon} ${shop.name} · 室内探索`;
        return;
      }
    }

    const weatherMode = gameStore.getWeatherVisualMode();
    const weatherBadge = DISTRICT_WEATHER_BADGES[weatherMode] ?? '🏘️ 山下十字商业街';
    this.elSceneBadge.textContent = isApoc
      ? `${weatherBadge}（7大商铺·零元购）`
      : `${weatherBadge}（7大商铺·夜市广场）`;
  }

  private syncQualityButton(quality: GraphicsQuality): void {
    this.currentQuality = quality;
    this.elBtnQuality.textContent = `⚡ ${QUALITY_LABELS[quality]}`;
    this.elBtnQuality.classList.toggle('q-low', quality === 'low');
    this.elBtnQuality.classList.toggle('q-balanced', quality === 'balanced');
    this.elBtnQuality.classList.toggle('q-ultra', quality === 'ultra');
  }

  private renderPerfOverlay(stats: PerfStats): void {
    if (!this.perfHudVisible) return;
    const fps = Math.round(stats.fps);
    const fpsClass = fps >= 50 ? 'perf-fps-good' : fps >= 30 ? 'perf-fps-mid' : 'perf-fps-low';
    const trisK = (stats.triangles / 1000).toFixed(1);
    const qualityLabel = QUALITY_LABELS[stats.quality] ?? QUALITY_LABELS[this.currentQuality];
    this.elPerfOverlay.innerHTML =
      `<span class="perf-fps ${fpsClass}">FPS ${fps} (${stats.frameMs.toFixed(1)}ms)</span>` +
      `<span class="perf-sep">·</span>` +
      `<span class="perf-meta">Calls ${stats.calls} · Tris ${trisK}k · Lights ${stats.activePointLights} · [${qualityLabel}]</span>`;
  }

  private renderCombatSkillCooldowns(): void {
    const atkPct = Math.max(0, Math.min(100, Math.round(this.combatHudState.attackCdRatio * 100)));
    const blkPct = Math.max(0, Math.min(100, Math.round(this.combatHudState.blockCdRatio * 100)));
    const almPct = Math.max(0, Math.min(100, Math.round(this.combatHudState.alarmCdRatio * 100)));

    this.elCdCombatAttack.style.width = `${atkPct}%`;
    this.elCdCombatBlock.style.width = `${blkPct}%`;
    this.elCdCombatAlarm.style.width = `${almPct}%`;
    this.elBtnCombatBlock.classList.toggle('is-blocking', this.combatHudState.blocking);
  }

  private handleTreatScrape(): void {
    const res = gameStore.treatScrapeAtMedCabinet();
    if (res.ok) {
      sfx.playFullChime();
    } else {
      sfx.playBonk();
    }
    this.showToast(res.message);
  }

  private renderHUD(state: GameState, metrics: DerivedMetrics): void {
    const isApoc = state.phase === 'apocalypse';
    this.elPhasePill.textContent = isApoc ? `D${state.day} 末日` : `D${state.day} 灾前`;
    this.elPhasePill.title = isApoc ? `Day ${state.day} · 末日降临` : `Day ${state.day} · 灾前疯抢`;
    this.elPhasePill.className = `phase-pill ${isApoc ? 'phase-apoc' : 'phase-pre'}`;

    if (!isApoc) {
      this.elWeatherPill.textContent = '🌤️ 晴朗';
      this.elWeatherPill.title = '灾前晴朗 · 点击查看末日气象站、天灾预警与满仓认证勋章';
      this.elWeatherPill.className = 'weather-pill weather-clear';
    } else if (state.weather.activeDisaster) {
      const def = DISASTER_MAP[state.weather.activeDisaster];
      this.elWeatherPill.textContent = `${def.icon} ${def.shortName}·${state.weather.daysRemaining}天`;
      this.elWeatherPill.title = `${def.icon} ${def.name} 进行中（剩余 ${state.weather.daysRemaining} 天）· 点击查看备灾档案`;
      this.elWeatherPill.className = `weather-pill weather-${def.id}`;
    } else if (state.weather.forecastDisaster) {
      const fDef = DISASTER_MAP[state.weather.forecastDisaster];
      this.elWeatherPill.textContent = `📡 预警:${fDef.icon}${fDef.shortName}`;
      this.elWeatherPill.title = `📡 明日天灾预警：${fDef.icon} ${fDef.name} · 点击查看备灾清单`;
      this.elWeatherPill.className = 'weather-pill weather-forecast';
    } else {
      this.elWeatherPill.textContent = '🌧️ 阴雨';
      this.elWeatherPill.title = '末日阴雨 · 点击查看末日气象站、天灾预警与满仓认证勋章';
      this.elWeatherPill.className = 'weather-pill weather-rain';
    }

    this.elStatDays.textContent = `${metrics.comfortableDays.toFixed(1)}天`;
    if (this.lastSafeDays >= 0 && metrics.comfortableDays > this.lastSafeDays) {
      this.elSafeDaysCard.classList.remove('stat-pulse');
      void this.elSafeDaysCard.offsetWidth;
      this.elSafeDaysCard.classList.add('stat-pulse');
    }
    this.lastSafeDays = metrics.comfortableDays;

    this.elStatPower.textContent = `${metrics.powerDays.toFixed(1)}天`;
    const rooftopStatus = gameStore.getRooftopStatus();
    if (this.elStatPower.parentElement) {
      this.elStatPower.parentElement.title = `双门冰柜保鲜供电储备（含天台太阳能 +${rooftopStatus.solarBonusPowerDays.toFixed(1)} 天${
        rooftopStatus.solarSnowBlocked ? '·暴雪积雪待清理' : rooftopStatus.solarCleanedToday ? '·追光满载' : ''
      }）`;
    }
    this.elStatWater.textContent = `${metrics.waterDays.toFixed(1)}天`;
    const springStatus = gameStore.getSpringWaterStatus();
    if (this.elStatWater.parentElement) {
      const rainNote = ` · 天台雨水塔 +${rooftopStatus.rainBonusWaterDays.toFixed(1)} 天`;
      this.elStatWater.parentElement.title = springStatus.sluiceOpen
        ? `安全屋净水与饮品储备（含山泉活水循环 +${springStatus.bonusWaterDays.toFixed(1)} 天${
            springStatus.maintainedToday ? '·满压' : ''
          }${rainNote}）`
        : `安全屋净水与饮品储备（山泉闸门已关闭${rainNote}）`;
    }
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
    this.elCashPill.style.opacity = '1';

    const inHome = state.currentScene === 'SafeHouseScene';
    this.elScrapedPill.classList.toggle('hidden', !state.scraped);
    if (state.scraped) {
      const medCount = gameStore.getMedSupplyCount();
      this.elScrapedPill.title = inHome
        ? `轻度擦伤（移速 -18%）：点击立即用 1F 医药柜治疗（当前可用医用物资 ×${medCount}）`
        : '轻度擦伤（移速 -18%）：返回山顶安全屋点击 1F 医药柜消耗医用物资即可治愈';
    }

    const isCartFull = metrics.cartCount >= state.cartCapacity;
    const hasBlockedCartItem =
      metrics.cartCount > 0 &&
      Object.entries(state.cart).some(([id, qty]) => {
        if ((qty ?? 0) <= 0) return false;
        const item = ITEM_MAP[id as ItemId];
        if (!item) return false;
        const free = SAFE_HOUSE_CONTAINERS.filter((c) => c.kind === item.category).reduce(
          (sum, c) => sum + Math.max(0, c.capacity - gameStore.getContainerCount(c.id)),
          0
        );
        return free <= 0;
      });
    const showClearCart = isCartFull || hasBlockedCartItem;

    this.elStatCart.textContent = `${metrics.cartCount}/${state.cartCapacity}`;
    this.elCartPill.classList.toggle('cart-has-items', metrics.cartCount > 0 && !showClearCart);
    this.elCartPill.classList.toggle('cart-full', showClearCart);
    this.elBtnClearCart.classList.toggle('hidden', !showClearCart);

    const nextNavMode = inHome ? 'SafeHouseScene' : 'DistrictScene';
    if (nextNavMode !== this.navSceneMode) {
      if (inHome) {
        this.currentDistrictLocation = 'home_gate';
        this.activeDistrictFocus = 'overview';
        this.sweepComboCount = 0;
        this.sweepComboFever = false;
        this.sweepComboBonusText = '';
        this.combatHudState = {
          attackCdRatio: 0,
          blockCdRatio: 0,
          blocking: false,
          alarmCdRatio: 0,
          nearbyDroppedCount: 0,
        };
        this.renderCombatSkillCooldowns();
      }
      this.rebuildNavBarForScene(inHome);
      if (!inHome) {
        this.notifyDistrictActiveClues();
      }
    } else if (!inHome) {
      this.updateDistrictPillHighlights();
    }

    // Dynamic scene action bar: swap home actions (R/B) for commercial street combat skills (F/Space/Q)
    this.elBtnStockAll.classList.toggle('hidden', !inHome);
    this.elBtnDecor.classList.toggle('hidden', !inHome);
    this.elBtnCombatAttack.classList.toggle('hidden', inHome);
    this.elBtnCombatBlock.classList.toggle('hidden', inHome);
    this.elBtnCombatAlarm.classList.toggle('hidden', inHome);

    this.elBtnStockAll.disabled = !inHome;
    this.elBtnDecor.disabled = !inHome;
    this.elBtnDecor.classList.toggle('active', inHome && this.decorMode);

    // Sync live combat skill readouts (weapon icon, armor shield, alarm count)
    const weapon = WEAPON_MAP[state.equippedWeapon];
    const armor = ARMOR_MAP[state.equippedArmor];
    const alarmCount = gameStore.getAlarmClockCount();
    this.elCombatAttackIcon.textContent = weapon.icon;
    this.elBtnCombatAttack.title = `按 F 挥击【${weapon.name}】（伤害 ${weapon.damage} · 范围 ${weapon.range}m · 眩晕 ${weapon.stunSec}s）`;
    this.elCombatBlockLabel.textContent = armor.maxShield > 0 ? `${state.armorShield}/${armor.maxShield}` : '弹反';
    this.elBtnCombatBlock.title =
      armor.maxShield > 0
        ? `当前防装【${armor.name}】护盾 ${state.armorShield}/${armor.maxShield} · 按 Space 主动举盾 1.0s 触发金色完美弹反`
        : '按 Space 主动举盾 1.0s 触发金色完美弹反（0伤0掉货，震晕周围丧尸）';
    this.elCombatAlarmLabel.textContent = alarmCount > 0 ? `⏰×${alarmCount}` : '🪨石';
    this.elBtnCombatAlarm.title =
      alarmCount > 0
        ? `按 Q 抛出【引怪发条闹钟】（剩余 ${alarmCount} 个，6s 远距引怪）`
        : '发条闹钟已用完：按 Q 扔应急小石子（2.2s 短距引怪，可在五金装备铺 ¥120 补给 3 连包）';

    this.updateSceneBadge(state);
    this.updateYardFarmNavPill();
    this.updateYardGardenNavPill();
    this.updateRooftopNavPill();
    this.renderSynergyStrip();
    this.elBtnTravel.textContent = inHome
      ? isApoc
        ? '⚠️ 下山零元购'
        : '🏘️ 下山进镇'
      : '⛰️ 返回山顶安全屋';
    this.elRoomNavBar.classList.remove('hidden');

    if (!inHome && this.sniperMode) {
      this.setSniperModeUI(false);
    }

    if (!inHome && this.decorMode) {
      gameEvents.emit('toggle-decor-mode', false);
    }
    if (!inHome && !this.elRoomEventModal.classList.contains('hidden')) {
      this.closeRoomEventModal();
    }
    if (!inHome && !this.elFarmModal.classList.contains('hidden')) {
      this.closeFarmModal();
    }
    if (!inHome && !this.elGardenModal.classList.contains('hidden')) {
      this.closeGardenModal();
    }
    if (!inHome && this.fishingPhase !== 'idle') {
      this.fishingPhase = 'idle';
      this.updateFishingPromptPill('idle', state.pondFishesCaughtToday, POND_DAILY_LIMIT);
    }
  }

  private rebuildNavBarForScene(inHome: boolean): void {
    this.navSceneMode = inHome ? 'SafeHouseScene' : 'DistrictScene';
    this.elRoomNavBar.innerHTML = '';
    this.elRoomNavBar.classList.toggle('is-district', !inHome);
    this.elNavRoomsDivider = null;
    this.elNavRoomsGroup = null;
    this.elNavDistrictGroup = null;

    if (inHome) {
      this.elRoomNavBar.setAttribute('aria-label', '安全屋多层视角与房间导航');
      this.buildSafeHouseNavBar();
    } else {
      this.elRoomNavBar.setAttribute('aria-label', '十字商业街视角与商铺快速导航');
      this.buildDistrictNavBar();
    }
  }

  private buildSafeHouseNavBar(): void {
    // Group 1: Estate Zone / Floor Switcher (Front Yard / Indoor 1F+2F / Back Yard / Basement B1)
    const floorGroup = document.createElement('div');
    floorGroup.className = 'nav-group nav-group-floors';

    const frontYardBtn = document.createElement('button');
    frontYardBtn.type = 'button';
    frontYardBtn.className = 'room-nav-pill floor-pill zone-pill';
    frontYardBtn.dataset.zone = 'front_yard';
    frontYardBtn.title = '前往山顶前院：查看堡垒全貌、高压电网防线与盘山闸门 (快捷键 0)';
    frontYardBtn.innerHTML = '<span>🌻 前院</span>';
    frontYardBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const st = gameStore.getState();
      if (
        st.safeHouseFloor === 'ground' &&
        st.safeHouseZone === 'yard' &&
        this.currentPlayerRoom !== 'back_yard'
      ) {
        if (this.activeRoomFocus !== 'overview') {
          this.setActiveRoomPill('overview');
          gameEvents.emit('camera-mode', 'follow');
        }
        return;
      }
      sfx.playOpenFridge();
      this.setActiveRoomPill('overview');
      gameEvents.emit('enter-safehouse-zone', { zone: 'yard', entry: 'front' });
    });

    const interiorBtn = document.createElement('button');
    interiorBtn.type = 'button';
    interiorBtn.className = 'room-nav-pill floor-pill zone-pill';
    interiorBtn.dataset.floor = 'ground';
    interiorBtn.dataset.zone = 'interior';
    interiorBtn.title = '掀开屋顶进入 1F 山顶生活层 + 2F 阳光水培温室 (快捷键 1)';
    interiorBtn.innerHTML = '<span>🏠 室内1F+2F</span><kbd>1</kbd>';
    interiorBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const st = gameStore.getState();
      if (st.safeHouseFloor === 'ground' && st.safeHouseZone === 'interior') {
        if (this.activeRoomFocus !== 'overview') {
          this.setActiveRoomPill('overview');
          gameEvents.emit('camera-mode', 'follow');
        }
        return;
      }
      sfx.playElevatorHum();
      this.setActiveRoomPill('overview');
      const entry = this.currentPlayerRoom === 'back_yard' ? 'back' : 'front';
      gameEvents.emit('enter-safehouse-zone', { zone: 'interior', entry });
    });

    const backYardBtn = document.createElement('button');
    backYardBtn.type = 'button';
    backYardBtn.className = 'room-nav-pill floor-pill zone-pill';
    backYardBtn.dataset.zone = 'back_yard';
    backYardBtn.title = '前往静谧后院园林：山泉池塘、原木钓鱼台与观景盆栽露台';
    backYardBtn.innerHTML = '<span>🎋 后院</span>';
    backYardBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const st = gameStore.getState();
      if (
        st.safeHouseFloor === 'ground' &&
        st.safeHouseZone === 'yard' &&
        this.currentPlayerRoom === 'back_yard'
      ) {
        if (this.activeRoomFocus !== 'overview') {
          this.setActiveRoomPill('overview');
          gameEvents.emit('camera-mode', 'follow');
        }
        return;
      }
      sfx.playOpenFridge();
      this.setActiveRoomPill('overview');
      gameEvents.emit('enter-safehouse-zone', { zone: 'yard', entry: 'back' });
    });

    const basementBtn = document.createElement('button');
    basementBtn.type = 'button';
    basementBtn.className = 'room-nav-pill floor-pill';
    basementBtn.dataset.floor = 'basement';
    basementBtn.title = '切换至 B1 山腹战备大冷库、干货仓与地下藏室 (快捷键 2)';
    basementBtn.innerHTML = '<span>🛡️ B1库</span><kbd>2</kbd>';
    basementBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (gameStore.getState().safeHouseFloor === 'basement') return;
      sfx.playElevatorHum();
      gameEvents.emit('switch-floor', 'basement');
    });

    const rooftopBtn = document.createElement('button');
    rooftopBtn.type = 'button';
    rooftopBtn.className = 'room-nav-pill floor-pill zone-pill';
    rooftopBtn.dataset.zone = 'rooftop';
    rooftopBtn.title = '攀上山顶露天战术天台：太阳能板 · 高空雨水塔 · 玻璃盆栽室 · 西侧高空狙击点 (快捷键 3)';
    rooftopBtn.innerHTML = '<span>🏔️ 天台</span><kbd>3</kbd>';
    rooftopBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const st = gameStore.getState();
      if (st.safeHouseFloor === 'ground' && st.safeHouseZone === 'rooftop') {
        if (this.activeRoomFocus !== 'overview') {
          this.setActiveRoomPill('overview');
          gameEvents.emit('camera-mode', 'follow');
        }
        return;
      }
      sfx.playElevatorHum();
      this.setActiveRoomPill('overview');
      gameEvents.emit('enter-safehouse-zone', { zone: 'rooftop', entry: 'front' });
    });

    floorGroup.append(frontYardBtn, interiorBtn, backYardBtn, basementBtn, rooftopBtn);

    const div1 = document.createElement('span');
    div1.className = 'nav-divider';

    // Group 2: Camera Mode Toggle (Follow / Overview)
    const camGroup = document.createElement('div');
    camGroup.className = 'nav-group nav-group-camera';

    const followBtn = document.createElement('button');
    followBtn.type = 'button';
    followBtn.className = 'room-nav-pill cam-pill';
    followBtn.dataset.camera = 'follow';
    followBtn.title = '跟随特写镜头：紧随角色探索庭院与室内房间细节 (按 V 切换)';
    followBtn.innerHTML = '<span>🎯 跟随</span>';
    followBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (
        this.activeCameraMode === 'follow' &&
        gameStore.getState().cameraMode === 'follow' &&
        this.activeRoomFocus === 'overview'
      ) {
        return;
      }
      sfx.playOpenFridge();
      this.setActiveRoomPill('overview');
      gameEvents.emit('camera-mode', 'follow');
    });

    const overviewBtn = document.createElement('button');
    overviewBtn.type = 'button';
    overviewBtn.className = 'room-nav-pill cam-pill';
    overviewBtn.dataset.camera = 'overview';
    overviewBtn.title = '俯瞰整座山顶庄园（前院·堡垒·后院·360°电网）与山下小镇全景 (按 V 切换)';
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
    this.elNavRoomsDivider = div2;

    // Group 3: Contextual Indoor / Basement Room Pills (hidden in Yard mode to avoid duplicating Front/Back Yard pills)
    this.elNavRoomsGroup = document.createElement('div');
    this.elNavRoomsGroup.className = 'nav-group nav-group-rooms';

    this.elRoomNavBar.append(floorGroup, div1, camGroup, div2, this.elNavRoomsGroup);

    this.syncFloorAndZoneUI(this.activeFloor, this.activeZone, true);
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
    overviewBtn.title = '俯瞰十字商业街、7大商铺、夜市广场与山顶堡垒全景 (V)';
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

    // Group 2: Crossroads Commercial Street Location Pills (Home Gate + 7 Shops + Night-Market Plaza)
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
        icon: '⛰️',
        label: '回堡垒',
        glowHex: '#e6b340',
        title: '⛰️ 上山盘山道口 — 推车回到道口按 E 或点击沿盘山道返回山顶安全屋',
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
      {
        id: 'plaza',
        icon: '🏮',
        label: '夜市广场',
        glowHex: '#e88462',
        title: '🏮 老街夜市小广场 — 东南角露天夜市热锅小吃摊与应急百货摊位',
        popStep: SHOP_BUILDINGS.length + 2,
      },
    ];

    for (const loc of locations) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'room-nav-pill';
      btn.dataset.shop = loc.id;
      btn.dataset.baseTitle = loc.title;
      btn.style.setProperty('--room-glow', loc.glowHex);
      btn.title = loc.title;

      const dot = document.createElement('span');
      dot.className = 'room-glow-dot';
      dot.style.background = loc.glowHex;

      const label = document.createElement('span');
      label.textContent = `${loc.icon} ${loc.label}`;

      const clueTag = document.createElement('span');
      clueTag.className = 'nav-clue-tag';
      clueTag.setAttribute('aria-hidden', 'true');
      clueTag.textContent = '🗺️';

      btn.append(dot, label, clueTag);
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

  private renderFloorRoomPills(floor: SafeHouseFloor, zone: SafeHouseZone): void {
    if (!this.elNavRoomsGroup) return;
    this.elNavRoomsGroup.innerHTML = '';

    if (floor === 'ground' && zone === 'yard') {
      // Single-pill Yard nav: Front Yard / Back Yard status is shown directly on the floor-group zone pills
      this.elNavRoomsGroup.classList.add('hidden');
      this.elNavRoomsDivider?.classList.add('hidden');
      this.updateYardFarmNavPill();
      this.updateYardGardenNavPill();
      return;
    }

    if (floor === 'ground' && zone === 'rooftop') {
      this.elNavRoomsGroup.classList.remove('hidden');
      this.elNavRoomsDivider?.classList.remove('hidden');
      const rooftopStations: {
        target: 'rooftop_solar' | 'rooftop_rain' | 'rooftop_conservatory' | 'rooftop_sniper';
        label: string;
        glowHex: string;
        title: string;
        popStep: number;
      }[] = [
        {
          target: 'rooftop_solar',
          label: '☀️ 光伏',
          glowHex: '#e6b340',
          title: '聚焦天台太阳能光伏阵列：清理除尘/铲雪校准，最高 +3.0 天全屋电力',
          popStep: 2,
        },
        {
          target: 'rooftop_rain',
          label: '🌧️ 雨水',
          glowHex: '#5aaed6',
          title: '聚焦高空雨水收集塔：收水入库 B1 与切换防酸雨过滤顶盖',
          popStep: 3,
        },
        {
          target: 'rooftop_conservatory',
          label: '🪴 盆栽',
          glowHex: '#5bbd7a',
          title: '聚焦东南露台玻璃盆栽室：照料采摘高山香草浆果 (+温馨度 & 温室鲜果)',
          popStep: 4,
        },
        {
          target: 'rooftop_sniper',
          label: '🎯 狙击',
          glowHex: '#e87a5e',
          title: '聚焦西侧天台狙击阵地：靠近按 E 开镜狙杀山下巡逻丧尸与武装入侵者！',
          popStep: 5,
        },
      ];
      for (const st of rooftopStations) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'room-nav-pill';
        btn.style.setProperty('--room-glow', st.glowHex);
        btn.title = st.title;
        const dot = document.createElement('span');
        dot.className = 'room-glow-dot';
        dot.style.background = st.glowHex;
        const label = document.createElement('span');
        label.textContent = st.label;
        btn.append(dot, label);
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          sfx.playPop(st.popStep);
          gameEvents.emit('focus-hilltop-target', st.target);
        });
        this.elNavRoomsGroup.appendChild(btn);
      }
      return;
    }

    this.elNavRoomsGroup.classList.remove('hidden');
    this.elNavRoomsDivider?.classList.remove('hidden');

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

  private isRoomValidForFloorZone(roomId: RoomId, floor: SafeHouseFloor, zone: SafeHouseZone): boolean {
    const def = ROOM_MAP[roomId];
    if (!def || def.floor !== floor) return false;
    if (floor === 'basement') return true;
    if (zone === 'rooftop') return isRooftopRoom(def.id);
    if (zone === 'yard') return isOutdoorRoom(def.id);
    return !isOutdoorRoom(def.id) && !isRooftopRoom(def.id);
  }

  private updateZoneFloorHighlights(): void {
    if (this.navSceneMode !== 'SafeHouseScene') return;
    const isBasement = this.activeFloor === 'basement';
    const isYard = this.activeFloor === 'ground' && this.activeZone === 'yard';
    const isInterior = this.activeFloor === 'ground' && this.activeZone === 'interior';
    const isRooftop = this.activeFloor === 'ground' && this.activeZone === 'rooftop';
    const inBackYard = isYard && this.currentPlayerRoom === 'back_yard';
    const inFrontYard = isYard && !inBackYard;

    this.elRoomNavBar.querySelectorAll('.floor-pill').forEach((el) => {
      const htmlEl = el as HTMLElement;
      const zoneAttr = htmlEl.dataset.zone;
      const floorAttr = htmlEl.dataset.floor;
      let active = false;
      if (zoneAttr === 'front_yard') {
        active = inFrontYard;
      } else if (zoneAttr === 'back_yard') {
        active = inBackYard;
      } else if (zoneAttr === 'interior') {
        active = isInterior;
      } else if (zoneAttr === 'rooftop') {
        active = isRooftop;
      } else if (floorAttr === 'basement') {
        active = isBasement;
      }
      el.classList.toggle('active', active);
    });
  }

  private syncZoneUI(zone: SafeHouseZone): void {
    const refreshed = this.syncFloorAndZoneUI(gameStore.getState().safeHouseFloor, zone);
    if (!refreshed && this.decorMode) {
      this.ensureValidSelectedSlot();
      this.renderDecorPanel();
    }
  }

  private syncFloorAndZoneUI(floor: SafeHouseFloor, zone: SafeHouseZone, forceRebuild = false): boolean {
    const floorChanged = this.activeFloor !== floor;
    const zoneChanged = this.activeZone !== zone;
    this.activeFloor = floor;
    this.activeZone = zone;
    let decorRefreshed = false;

    if (floorChanged || zoneChanged || forceRebuild) {
      if (this.activeRoomFocus !== 'overview') {
        if (!this.isRoomValidForFloorZone(this.activeRoomFocus, floor, zone)) {
          this.activeRoomFocus = 'overview';
        }
      }
      if (this.currentPlayerRoom) {
        if (!this.isRoomValidForFloorZone(this.currentPlayerRoom, floor, zone)) {
          this.currentPlayerRoom = null;
        }
      }
      this.renderFloorRoomPills(floor, zone);

      if (this.decorMode) {
        if (floor === 'ground' && zone === 'rooftop') {
          this.decorMode = false;
          this.slotAutoSelectedOnZoneSwitch = false;
          this.elDecorPanel.classList.add('hidden');
          this.elBtnDecor.classList.remove('active');
          decorRefreshed = true;
        } else {
          const prevSlotId = this.selectedDecorSlotId;
          const nextSlotId = this.ensureValidSelectedSlot();
          if (nextSlotId !== prevSlotId && (floorChanged || zoneChanged)) {
            this.slotAutoSelectedOnZoneSwitch = true;
          }
          this.renderDecorPanel();
          decorRefreshed = true;
        }
      }
    }

    this.updateZoneFloorHighlights();
    this.updateYardFarmNavPill();
    this.updateYardGardenNavPill();
    this.updateRooftopNavPill();
    this.updateSceneBadge(gameStore.getState());
    return decorRefreshed;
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

  private getDistrictLocationDisplayName(locId: DistrictLocationId, short = false): string {
    if (locId === 'plaza') return short ? '🏮夜市广场' : '🏮 老街夜市广场';
    if (locId === 'home_gate') return short ? '⛰️盘山道口' : '⛰️ 上山盘山道口';
    if (locId === 'street') return short ? '🏘️商业街' : '🏘️ 十字商业街';
    const shop = SHOP_MAP[locId];
    if (!shop) return short ? '🏘️商业街' : '🏘️ 十字商业街';
    return short ? `${shop.icon}${shop.shortName}` : `${shop.icon} ${shop.name}`;
  }

  private notifyDistrictActiveClues(): void {
    const activeClues = gameStore.getActiveTreasureClues();
    if (activeClues.length === 0) return;
    const seen = new Set<string>();
    const targets: string[] = [];
    for (const { def } of activeClues) {
      const label = this.getDistrictLocationDisplayName(def.shopId ?? def.locationId, true);
      if (!seen.has(label)) {
        seen.add(label);
        targets.push(label);
      }
    }
    this.showToast(`🗺️ 当前有 ${activeClues.length} 处山下秘宝线索待探索：${targets.join('、')}`);
  }

  private updateDistrictPillHighlights(): void {
    if (!this.elNavDistrictGroup) return;
    const activeClues = gameStore.getActiveTreasureClues();
    const cluesByLocation = new Map<DistrictLocationId, string[]>();
    for (const { def } of activeClues) {
      const targetLoc: DistrictLocationId = def.shopId ?? def.locationId;
      const list = cluesByLocation.get(targetLoc) ?? [];
      list.push(`${def.title}（${def.hint}）`);
      cluesByLocation.set(targetLoc, list);
    }

    this.elNavDistrictGroup.querySelectorAll<HTMLButtonElement>('.room-nav-pill').forEach((el) => {
      const id = el.dataset.shop as DistrictLocationId | undefined;
      el.classList.toggle('active', Boolean(id && id === this.activeDistrictFocus));
      el.classList.toggle('current-room', Boolean(id && id === this.currentDistrictLocation));

      const locClues = id ? cluesByLocation.get(id) : undefined;
      const hasClue = Boolean(locClues && locClues.length > 0);
      el.classList.toggle('has-clue', hasClue);

      const baseTitle = el.dataset.baseTitle ?? '';
      if (hasClue && locClues) {
        el.title = `${baseTitle}\n🗺️ 活跃秘宝线索：${locClues.join('；')}`;
      } else if (baseTitle) {
        el.title = baseTitle;
      }
    });
  }

  private applyDecorModeUI(nextActive: boolean): void {
    const state = gameStore.getState();
    const inHome = state.currentScene === 'SafeHouseScene';
    if (inHome && nextActive && state.safeHouseFloor === 'ground' && state.safeHouseZone === 'rooftop') {
      if (this.decorMode) {
        this.decorMode = false;
        this.slotAutoSelectedOnZoneSwitch = false;
        this.elDecorPanel.classList.add('hidden');
      }
      this.elBtnDecor.classList.remove('active');
      this.showToast('🏔️ 装扮工坊支持前/后院与室内 1F/2F/B1，已为你保留当前天台视角');
      gameEvents.emit('toggle-decor-mode', false);
      return;
    }
    const target = inHome ? nextActive : false;

    if (inHome && (state.safeHouseFloor !== this.activeFloor || state.safeHouseZone !== this.activeZone)) {
      this.syncFloorAndZoneUI(state.safeHouseFloor, state.safeHouseZone);
    }

    if (this.decorMode === target) {
      this.elBtnDecor.classList.toggle('active', inHome && this.decorMode);
      if (this.decorMode) {
        this.ensureValidSelectedSlot();
        this.elDecorPanel.classList.remove('hidden');
        this.renderDecorPanel();
      }
      return;
    }

    this.decorMode = target;
    this.elBtnDecor.classList.toggle('active', inHome && this.decorMode);

    if (this.decorMode) {
      // Mutually exclusive with #inspector-panel & modals
      if (this.activeContainerId) {
        this.activeContainerId = null;
        this.selectedInspectorItemId = null;
        this.elInspectorPanel.classList.add('hidden');
      }
      this.elPhoneModal.classList.add('hidden');
      this.elCodexModal.classList.add('hidden');
      this.elWeatherModal.classList.add('hidden');
      this.elGearModal.classList.add('hidden');
      this.elFarmModal.classList.add('hidden');
      this.focusedFarmPlotId = null;
      this.elGardenModal.classList.add('hidden');
      this.focusedGardenSlotId = null;
      this.elResetConfirmModal.classList.add('hidden');
      this.closeRoomEventModal();
      this.syncModalLockState();

      this.slotAutoSelectedOnZoneSwitch = false;
      this.ensureValidSelectedSlot();
      this.elDecorPanel.classList.remove('hidden');
      this.renderDecorPanel();
    } else {
      this.slotAutoSelectedOnZoneSwitch = false;
      this.elDecorPanel.classList.add('hidden');
    }

    requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
  }

  private getPreferredSlotsForCurrentView(): DecorSlotDef[] {
    const floorSlots = DECOR_SLOTS.filter((s) => s.floor === this.activeFloor);
    if (this.activeFloor !== 'ground') {
      return floorSlots;
    }
    if (this.activeZone === 'rooftop') {
      return [];
    }
    const wantOutdoor = this.activeZone === 'yard';
    const preferred = floorSlots.filter((s) => Boolean(s.outdoor) === wantOutdoor);
    return preferred.length > 0 ? preferred : floorSlots;
  }

  private getOrderedSlotsForCurrentFloor(): DecorSlotDef[] {
    const floorSlots = DECOR_SLOTS.filter((s) => s.floor === this.activeFloor);
    if (this.activeFloor !== 'ground') {
      return floorSlots;
    }
    if (this.activeZone === 'rooftop') {
      return [];
    }
    const outdoorSlots = floorSlots.filter((s) => Boolean(s.outdoor));
    const indoorSlots = floorSlots.filter((s) => !s.outdoor);
    return this.activeZone === 'yard' ? [...outdoorSlots, ...indoorSlots] : [...indoorSlots, ...outdoorSlots];
  }

  private ensureValidSelectedSlot(): string | null {
    const floorSlots = DECOR_SLOTS.filter((s) => s.floor === this.activeFloor);
    if (floorSlots.length === 0) {
      this.selectedDecorSlotId = null;
      return null;
    }
    const preferredSlots = this.getPreferredSlotsForCurrentView();
    if (preferredSlots.length === 0) {
      this.selectedDecorSlotId = null;
      return null;
    }
    if (this.selectedDecorSlotId && preferredSlots.some((s) => s.id === this.selectedDecorSlotId)) {
      return this.selectedDecorSlotId;
    }
    if (this.currentPlayerRoom) {
      const roomSlot = preferredSlots.find((s) => s.roomId === this.currentPlayerRoom);
      if (roomSlot) {
        this.selectedDecorSlotId = roomSlot.id;
        return roomSlot.id;
      }
    }
    this.selectedDecorSlotId = preferredSlots[0].id;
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
    const floorSlots = this.getOrderedSlotsForCurrentFloor();
    const matBadge = matCount > 0 ? ` · 🔧建材包×${matCount}` : '';
    if (floor === 'ground') {
      const outdoorCount = floorSlots.filter((s) => Boolean(s.outdoor)).length;
      const indoorCount = floorSlots.length - outdoorCount;
      this.elDecorFloorTag.textContent = `🌿 庭院(${outdoorCount}) · 🏠 室内(${indoorCount})${matBadge}`;
    } else {
      this.elDecorFloorTag.textContent = `🛡️ B1 山腹库槽位 (${floorSlots.length})${matBadge}`;
    }

    const activeSlotId = this.ensureValidSelectedSlot();

    // 1. Render Active Floor Slot Chips (active zone ordered first on ground floor)
    this.elDecorSlotTabs.innerHTML = '';
    floorSlots.forEach((slot, idx) => {
      const room = ROOM_MAP[slot.roomId];
      const filled = Boolean(state.placedDecorations[slot.id]);
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = `decor-slot-chip${slot.outdoor ? ' is-outdoor-slot' : ''}${slot.id === activeSlotId ? ' active' : ''}`;
      chip.title = `${room?.icon ?? '🛋️'} ${slot.name}（${DECOR_CATEGORY_LABELS[slot.category]}${slot.outdoor ? ' · 山顶庭院' : ''}）`;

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

    // 3. Render Matching Decorations Grid (2 columns; prioritize outdoor pieces on outdoor slots)
    this.elDecorCatalogGrid.innerHTML = '';
    const isApoc = state.phase === 'apocalypse';
    const barterPool = this.getBarterUnitsAvailable();
    const matchingCatalog = DECORATIONS.filter((d) => d.category === selectedSlot.category);
    const catalog = selectedSlot.outdoor
      ? [
          ...matchingCatalog.filter((d) => YARD_FEATURED_DECORS.has(d.id)),
          ...matchingCatalog.filter((d) => !YARD_FEATURED_DECORS.has(d.id)),
        ]
      : matchingCatalog;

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
          ${this.renderThumbHtml(DECOR_THUMB_URLS[decor.id], decor.name, '🛋️')}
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

  private resetInspectorHoverDetail(): void {
    this.elInspectorHover.innerHTML = DEFAULT_INSPECTOR_HINT;
  }

  private isItemDirectlyConsumable(itemId: ItemId): boolean {
    return DIRECTLY_CONSUMABLE_ITEMS.has(itemId);
  }

  public openInspector(containerId: string): void {
    if (this.decorMode) {
      gameEvents.emit('toggle-decor-mode', false);
    }
    const switched = this.activeContainerId !== containerId;
    this.activeContainerId = containerId;
    if (switched) {
      this.selectedInspectorItemId = null;
      this.resetInspectorHoverDetail();
    }
    this.elInspectorPanel.classList.remove('hidden');
    this.renderInspector(containerId);
    requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
  }

  public closeInspector(): void {
    this.activeContainerId = null;
    this.selectedInspectorItemId = null;
    this.elInspectorItemActions.classList.add('hidden');
    this.resetInspectorHoverDetail();
    this.elInspectorPanel.classList.add('hidden');
    requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
  }

  private renderInspectorItemActions(containerId: string, stock: Partial<Record<ItemId, number>>): void {
    const itemId = this.selectedInspectorItemId;
    const qty = itemId ? (stock[itemId] ?? 0) : 0;
    if (!itemId || qty <= 0) {
      this.elInspectorItemActions.classList.add('hidden');
      return;
    }

    const defItem = ITEM_MAP[itemId];
    if (!defItem) {
      this.elInspectorItemActions.classList.add('hidden');
      return;
    }

    const state = gameStore.getState();
    const cartFull = gameStore.getCartCount() >= state.cartCapacity;
    const consumable = this.isItemDirectlyConsumable(itemId);
    const isDrink = itemId === 'iced_cola' || itemId === 'orange_juice' || defItem.category === 'water';
    const isPetTreat = itemId === 'cat_food' || itemId === 'cat_can' || itemId === 'pet_care_kit';

    this.elInspectorSelectedName.textContent = `${defItem.name} · 库存 ×${qty}`;
    this.elInspectorHover.innerHTML = `<strong>${defItem.name} ×${qty}</strong> · ${defItem.description}`;
    this.elBtnItemConsume.textContent = isPetTreat ? '🐱 投喂' : isDrink ? '🥤 饮用' : '🍽️ 享用';
    this.elBtnItemConsume.classList.toggle('hidden', !consumable);
    this.elBtnItemTake.disabled = cartFull;
    this.elBtnItemTake.title = cartFull
      ? '推车已满，请先上架或清理推车后再取出'
      : `从【${CONTAINER_MAP[containerId]?.shortName ?? '货架'}】取出 1 件放回推车`;
    this.elBtnItemDiscard.title = `打包清理 1 件【${defItem.name}】，立即腾出货架空位`;
    this.elInspectorItemActions.classList.remove('hidden');
  }

  private renderInspector(containerId: string): void {
    const def = CONTAINER_MAP[containerId];
    if (!def) return;
    const state = gameStore.getState();
    const stock = state.containers[containerId] ?? {};
    const used = gameStore.getContainerCount(containerId);
    const pct = Math.min(100, Math.round((used / def.capacity) * 100));

    if (this.selectedInspectorItemId && (stock[this.selectedInspectorItemId] ?? 0) <= 0) {
      this.selectedInspectorItemId = null;
      this.resetInspectorHoverDetail();
    }

    // Active tab highlight
    this.elInspectorTabs.querySelectorAll('.inspector-tab').forEach((el) => {
      el.classList.toggle('active', (el as HTMLElement).dataset.cid === containerId);
    });

    this.elInspectorTitle.textContent = def.name;
    this.elInspectorSubtitle.textContent = def.subtitle;

    const showMedHeal = containerId === 'med_1' && state.scraped;
    this.elInspectorMedBanner.classList.toggle('hidden', !showMedHeal);
    if (showMedHeal) {
      const medCount = gameStore.getMedSupplyCount();
      this.elInspectorMedCount.textContent =
        medCount > 0
          ? `可用医用物资 ×${medCount}（消耗 1 份清零擦伤 + 提振心情）`
          : '当前暂无医用物资 · 前往 24H 仁心大药房即可搜集消毒/维C/急救药';
    }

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
            slot.className = `shelf-item-slot${this.selectedInspectorItemId === entry.id ? ' selected' : ''}`;
            slot.title = `点击操作【${defItem.name} ×${entry.qty}】`;

            const thumbUrl = ITEM_THUMB_URLS[entry.id];
            if (thumbUrl) {
              const img = document.createElement('img');
              img.className = 'thumb-3d';
              img.src = thumbUrl;
              img.alt = defItem.name;
              slot.appendChild(img);
            } else {
              const ph = document.createElement('div');
              ph.className = 'thumb-placeholder';
              ph.innerHTML = `<span>${CATEGORY_FALLBACK_ICONS[defItem.category] ?? '📦'}</span>`;
              slot.appendChild(ph);
            }

            if (i === share - 1) {
              const qtyBadge = document.createElement('span');
              qtyBadge.className = 'shelf-item-qty';
              qtyBadge.textContent = `×${entry.qty}`;
              slot.appendChild(qtyBadge);
            }

            slot.addEventListener('mouseenter', () => {
              this.elInspectorHover.innerHTML = `<strong>${defItem.name} ×${entry.qty}</strong> · ${defItem.description}`;
            });

            slot.addEventListener('mouseleave', () => {
              if (this.selectedInspectorItemId && (stock[this.selectedInspectorItemId] ?? 0) > 0) {
                const selItem = ITEM_MAP[this.selectedInspectorItemId];
                const selQty = stock[this.selectedInspectorItemId] ?? 0;
                this.elInspectorHover.innerHTML = `<strong>${selItem.name} ×${selQty}</strong> · ${selItem.description}`;
              }
            });

            slot.addEventListener('click', (e) => {
              e.stopPropagation();
              sfx.playPop(2);
              this.selectedInspectorItemId = this.selectedInspectorItemId === entry.id ? null : entry.id;
              if (!this.selectedInspectorItemId) {
                this.resetInspectorHoverDetail();
              }
              this.renderInspector(containerId);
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

    // Update fill progress footer & selected item actions
    this.elInspectorFillLabel.textContent = `满仓进度 ${used} / ${def.capacity} (${pct}%)`;
    this.elInspectorFillBar.style.width = `${pct}%`;

    const tier = gameStore.getContainerFillTier(containerId);
    const tierLabels = ['空置', '初具规模', '充盈安心', '★ 满溢爆仓'];
    this.elInspectorFillBadge.textContent = tierLabels[tier];
    this.elInspectorFillBadge.classList.toggle('full', tier >= 3);

    this.renderInspectorItemActions(containerId, stock);
  }

  private closePhoneModal(): void {
    this.elPhoneModal.classList.add('hidden');
    this.syncModalLockState();
  }

  private togglePhoneModal(): void {
    const isHidden = this.elPhoneModal.classList.contains('hidden');
    if (isHidden) {
      this.elCodexModal.classList.add('hidden');
      this.elWeatherModal.classList.add('hidden');
      this.elGearModal.classList.add('hidden');
      this.elFarmModal.classList.add('hidden');
      this.focusedFarmPlotId = null;
      this.elGardenModal.classList.add('hidden');
      this.focusedGardenSlotId = null;
      this.elResetConfirmModal.classList.add('hidden');
      this.closeRoomEventModal();
      this.elPhoneModal.classList.remove('hidden');
      this.renderPhoneModal();
      this.syncModalLockState();
    } else {
      this.closePhoneModal();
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
        ? '⚠️ 信号中断：全城快递已停运，末日后请下山前往十字商业街（7大商铺与夜市广场）免费“零元购”补货！'
        : '灾前倒计时极速仓配：点击下方「⚡ 闪电直达」整箱秒送家门口拆箱区，屋内按 R 即可一键入库！';
      this.elPhonePendingInfo.textContent = `门口待拆：${state.porchBoxes.length} 箱 · 次日待送：${state.pendingTomorrowBoxes.length} 箱`;
    }
    this.elPhoneCashInfo.textContent = `可用资金：¥${state.cash.toLocaleString('zh-CN')}`;

    this.elPhoneContent.innerHTML = '';

    if (this.activePhoneTab === 'shop') {
      // Convenient instant Sniper Ammo Pack restock card (works both pre-apocalypse & with bounty cash in apocalypse!)
      const rooftop = gameStore.getRooftopStatus();
      const canBuyAmmo = state.cash >= SNIPER_AMMO_PACK_COST;
      const ammoCard = document.createElement('div');
      ammoCard.className = 'shop-card shop-card-ammo';
      ammoCard.innerHTML = `
        <div class="shop-ammo-icon" aria-hidden="true">🎯</div>
        <div class="shop-card-info">
          <div class="shop-card-name">📦 狙击弹匣 ×${SNIPER_AMMO_PACK_COUNT}</div>
          <div class="shop-card-desc">天台狙击即时直充备弹 · 当前备弹 ${rooftop.sniperReserveAmmo} 发</div>
          <div class="shop-card-price">¥${SNIPER_AMMO_PACK_COST}</div>
        </div>
        <button type="button" class="px-btn px-btn-gold px-btn-sm${canBuyAmmo ? '' : ' unaffordable'}" ${canBuyAmmo ? '' : 'disabled'}>
          📦 狙击弹匣 ×${SNIPER_AMMO_PACK_COUNT} (¥${SNIPER_AMMO_PACK_COST})
        </button>
      `;
      ammoCard.querySelector('button')!.addEventListener('click', () => {
        const res = gameStore.buySniperAmmoPack();
        if (res.ok) {
          sfx.playBuy();
        } else {
          sfx.playBonk();
        }
        this.showToast(res.message);
      });
      this.elPhoneContent.appendChild(ammoCard);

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
          ${this.renderThumbHtml(ITEM_THUMB_URLS[id], item.name, CATEGORY_FALLBACK_ICONS[item.category])}
          <div class="shop-card-info">
            <div class="shop-card-name">${item.name} ×${item.bulkQty}</div>
            <div class="shop-card-desc">${CATEGORY_LABELS[item.category]} · 整箱直配</div>
            <div class="shop-card-price">¥${item.bulkPrice}</div>
          </div>
          <button class="px-btn px-btn-gold px-btn-sm" ${isApoc || state.cash < item.bulkPrice ? 'disabled' : ''}>
            ⚡ 闪电直达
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
            this.showToast(`💰 变卖【${res.name}】到账 +¥${res.amount?.toLocaleString('zh-CN')}！下山进镇把商业街买空吧！`);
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
          ${this.renderThumbHtml(DECOR_THUMB_URLS[decor.id], decor.name, '🛋️')}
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

  private closeCodexModal(): void {
    this.elCodexModal.classList.add('hidden');
    this.syncModalLockState();
  }

  private toggleCodexModal(): void {
    const isHidden = this.elCodexModal.classList.contains('hidden');
    if (isHidden) {
      this.elPhoneModal.classList.add('hidden');
      this.elWeatherModal.classList.add('hidden');
      this.elGearModal.classList.add('hidden');
      this.elFarmModal.classList.add('hidden');
      this.focusedFarmPlotId = null;
      this.elGardenModal.classList.add('hidden');
      this.focusedGardenSlotId = null;
      this.elResetConfirmModal.classList.add('hidden');
      this.closeRoomEventModal();
      this.elCodexModal.classList.remove('hidden');
      this.renderCodexModal();
      this.syncModalLockState();
    } else {
      this.closeCodexModal();
    }
  }

  private openWeatherModal(): void {
    this.elPhoneModal.classList.add('hidden');
    this.elCodexModal.classList.add('hidden');
    this.elGearModal.classList.add('hidden');
    this.elFarmModal.classList.add('hidden');
    this.focusedFarmPlotId = null;
    this.elGardenModal.classList.add('hidden');
    this.focusedGardenSlotId = null;
    this.elResetConfirmModal.classList.add('hidden');
    this.closeRoomEventModal();
    sfx.playOpenFridge();
    this.elWeatherModal.classList.remove('hidden');
    this.renderWeatherModal();
    this.syncModalLockState();
  }

  private closeWeatherModal(): void {
    this.elWeatherModal.classList.add('hidden');
    this.syncModalLockState();
  }

  private toggleWeatherModal(): void {
    if (this.elWeatherModal.classList.contains('hidden')) {
      this.openWeatherModal();
    } else {
      this.closeWeatherModal();
    }
  }

  private openGearModal(): void {
    if (!this.elDayBanner.classList.contains('hidden')) return;
    this.elPhoneModal.classList.add('hidden');
    this.elCodexModal.classList.add('hidden');
    this.elWeatherModal.classList.add('hidden');
    this.elFarmModal.classList.add('hidden');
    this.focusedFarmPlotId = null;
    this.elGardenModal.classList.add('hidden');
    this.focusedGardenSlotId = null;
    this.elResetConfirmModal.classList.add('hidden');
    this.closeRoomEventModal();
    sfx.playOpenFridge();
    this.elGearModal.classList.remove('hidden');
    this.renderGearModal();
    this.syncModalLockState();
  }

  private closeGearModal(): void {
    if (this.elGearModal.classList.contains('hidden')) return;
    this.gearClosedAt = performance.now();
    this.elGearModal.classList.add('hidden');
    this.syncModalLockState();
  }

  private toggleGearModal(): void {
    if (this.elGearModal.classList.contains('hidden')) {
      this.openGearModal();
    } else {
      this.closeGearModal();
    }
  }

  private travelToHardwareGearShop(): void {
    sfx.playOpenFridge();
    this.closeGearModal();
    if (gameStore.getState().currentScene === 'SafeHouseScene') {
      if (this.decorMode) {
        gameEvents.emit('toggle-decor-mode', false);
      }
      gameEvents.emit('travel-scene', 'DistrictScene');
      window.setTimeout(() => {
        gameEvents.emit('focus-district-shop', 'hardware');
      }, 240);
    } else {
      gameEvents.emit('focus-district-shop', 'hardware');
    }
    this.showToast('🧭 已前往山下商业街【🔧 铁匠铺五金建材】，进店或按 [G] 即可选购防身装备！');
  }

  private renderGearModal(): void {
    const state = gameStore.getState();
    const inDistrict = state.currentScene !== 'SafeHouseScene';
    const barterPool = gameStore.getBarterPoolCount();
    const alarmCount = gameStore.getAlarmClockCount();
    const plateCount = gameStore.getTotalItemCount('armor_plate');
    const equippedArmorDef = ARMOR_MAP[state.equippedArmor];

    const rooftop = gameStore.getRooftopStatus();
    const sniperKillNote =
      rooftop.totalSnipeKills > 0
        ? ` · 天台狙击：${rooftop.totalSnipeKills} 杀（爆头 ${rooftop.totalHeadshots}）`
        : '';

    this.elGearStatusLine.textContent = `商业街近战防暴护航 · 天台高空狙击步枪与弹药补给 · 累计击倒丧尸：${state.zombiesDefeatedTotal} 只${sniperKillNote}`;

    this.elGearLocationBar.classList.toggle('is-home-notice', !inDistrict);
    if (!inDistrict) {
      this.elGearLocationBar.innerHTML = `
        <span>📍 当前在山顶安全屋：可查看/换装装备、维修护盾，并可直接购置<strong>天台狙击步枪与弹药</strong>；购买近战/防暴护甲请前往商业街五金铺！</span>
        <button id="btn-gear-goto-hardware" type="button" class="px-btn px-btn-gold px-btn-sm">
          🏘️ 下山前往五金装备铺
        </button>
      `;
      this.elGearLocationBar
        .querySelector('#btn-gear-goto-hardware')
        ?.addEventListener('click', () => this.travelToHardwareGearShop());
    } else {
      const shieldText =
        equippedArmorDef.maxShield > 0
          ? `${state.armorShield}/${equippedArmorDef.maxShield}`
          : '0（未穿护甲）';
      this.elGearLocationBar.innerHTML = `
        <div class="gear-status-chips">
          <span class="gear-status-chip">💰 现金 ¥${state.cash.toLocaleString('zh-CN')}</span>
          <span class="gear-status-chip" title="可用泡面 / 冰镇可乐 / 加厚卷纸直接以物易物">🤝 可易物物资 ×${barterPool}</span>
          <span class="gear-status-chip">🛡️ 护盾 ${shieldText}</span>
          <span class="gear-status-chip">⏰ 发条闹钟 ×${alarmCount}</span>
        </div>
        <span style="font-size:11px;color:#5f6b7a;">商业街内可随时现金或易物购置并立刻换装</span>
      `;
    }

    // 1. Weapons Grid
    this.elGearWeaponsGrid.innerHTML = '';
    for (const weapon of WEAPONS) {
      const owned = state.ownedWeapons.includes(weapon.id);
      const equipped = state.equippedWeapon === weapon.id;
      const card = document.createElement('div');
      card.className = `gear-card${equipped ? ' is-equipped' : ''}`;
      card.style.setProperty('--gear-accent', weapon.accentHex);

      const perkHtml = weapon.chainStunRadius
        ? `<span class="gear-stat-chip is-perk">⚡ 连锁电晕 ${weapon.chainStunRadius}m</span>`
        : '';

      let actionsHtml = '';
      if (equipped) {
        actionsHtml = `<button type="button" class="px-btn shop-btn-owned" disabled>✓ 当前手持</button>`;
      } else if (owned) {
        actionsHtml = `<button type="button" class="px-btn px-btn-gold" data-act="equip">⚔️ 立即装备</button>`;
      } else {
        const canCash = inDistrict && state.cash >= weapon.price;
        const canBarter = inDistrict && barterPool >= weapon.barterCost;
        actionsHtml = `
          <button type="button" class="px-btn px-btn-gold${canCash ? '' : ' unaffordable'}" data-act="cash" title="${
            inDistrict ? `花费 ¥${weapon.price} 购买并立即装备` : '需前往商业街购买'
          }">¥${weapon.price}</button>
          <button type="button" class="px-btn px-btn-warm${canBarter ? '' : ' unaffordable'}" data-act="barter" title="${
            inDistrict
              ? `消耗 ${weapon.barterCost} 份泡面/可乐/卷纸易物兑换（当前可用 ×${barterPool}）`
              : '需前往商业街以物易物'
          }">🤝 易物×${weapon.barterCost}</button>
        `;
      }

      card.innerHTML = `
        <div class="gear-card-top">
          <span class="gear-card-icon">${weapon.icon}</span>
          <span class="gear-card-tag">${equipped ? '✓ 装备中' : owned ? '已拥有' : weapon.tag}</span>
        </div>
        <div class="gear-card-name">${weapon.name}</div>
        <div class="gear-stats-row">
          <span class="gear-stat-chip">伤害 ${weapon.damage}</span>
          <span class="gear-stat-chip">距离 ${weapon.range}m</span>
          <span class="gear-stat-chip">眩晕 ${weapon.stunSec}s</span>
          <span class="gear-stat-chip">冷却 ${weapon.cooldownSec}s</span>
          ${perkHtml}
        </div>
        <p class="gear-card-desc">${weapon.description}</p>
        <div class="gear-card-actions">${actionsHtml}</div>
      `;

      card.querySelectorAll<HTMLButtonElement>('button[data-act]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const act = btn.dataset.act;
          const res =
            act === 'barter'
              ? gameStore.buyOrEquipWeapon(weapon.id, 'barter')
              : gameStore.buyOrEquipWeapon(weapon.id, 'cash');
          if (res.ok) {
            sfx.playFullChime();
          } else {
            sfx.playBonk();
          }
          this.showToast(res.message);
        });
      });

      this.elGearWeaponsGrid.appendChild(card);
    }

    // 2. Armors Grid
    this.elGearArmorsGrid.innerHTML = '';
    const displayArmors = ARMORS.filter((a) => a.id !== 'none');
    for (const armor of displayArmors) {
      const owned = state.ownedArmors.includes(armor.id);
      const equipped = state.equippedArmor === armor.id;
      const card = document.createElement('div');
      card.className = `gear-card${equipped ? ' is-equipped' : ''}`;
      card.style.setProperty('--gear-accent', armor.accentHex);

      const perkHtml = armor.aoeCounterRadius
        ? `<span class="gear-stat-chip is-perk">⚡ 范围反震 ${armor.aoeCounterRadius}m</span>`
        : '';

      let actionsHtml = '';
      if (equipped) {
        actionsHtml = `<button type="button" class="px-btn shop-btn-owned" disabled>✓ 穿戴中 (${state.armorShield}/${armor.maxShield})</button>`;
      } else if (owned) {
        actionsHtml = `<button type="button" class="px-btn px-btn-gold" data-act="equip">🛡️ 立即穿戴</button>`;
      } else {
        const canCash = inDistrict && state.cash >= armor.price;
        const canBarter = inDistrict && barterPool >= armor.barterCost;
        actionsHtml = `
          <button type="button" class="px-btn px-btn-gold${canCash ? '' : ' unaffordable'}" data-act="cash" title="${
            inDistrict ? `花费 ¥${armor.price} 购买并立即穿戴（满护盾 ${armor.maxShield} 层）` : '需前往商业街购买'
          }">¥${armor.price}</button>
          <button type="button" class="px-btn px-btn-warm${canBarter ? '' : ' unaffordable'}" data-act="barter" title="${
            inDistrict
              ? `消耗 ${armor.barterCost} 份泡面/可乐/卷纸易物兑换（当前可用 ×${barterPool}）`
              : '需前往商业街以物易物'
          }">🤝 易物×${armor.barterCost}</button>
        `;
      }

      card.innerHTML = `
        <div class="gear-card-top">
          <span class="gear-card-icon">${armor.icon}</span>
          <span class="gear-card-tag">${equipped ? `✓ ${state.armorShield}/${armor.maxShield} 盾` : owned ? '已拥有' : armor.tag}</span>
        </div>
        <div class="gear-card-name">${armor.name}</div>
        <div class="gear-stats-row">
          <span class="gear-stat-chip">护盾 ${armor.maxShield} 层</span>
          <span class="gear-stat-chip">反震 ${armor.counterStunSec}s</span>
          <span class="gear-stat-chip">满修 ¥${armor.repairPrice}</span>
          ${perkHtml}
        </div>
        <p class="gear-card-desc">${armor.description}</p>
        <div class="gear-card-actions">${actionsHtml}</div>
      `;

      card.querySelectorAll<HTMLButtonElement>('button[data-act]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const act = btn.dataset.act;
          const res =
            act === 'barter'
              ? gameStore.buyOrEquipArmor(armor.id, 'barter')
              : gameStore.buyOrEquipArmor(armor.id, 'cash');
          if (res.ok) {
            sfx.playFullChime();
          } else {
            sfx.playBonk();
          }
          this.showToast(res.message);
        });
      });

      this.elGearArmorsGrid.appendChild(card);
    }

    // 2.5 Rooftop Sniper Rifles & Ammo Pack Section
    this.elGearSniperGrid.innerHTML = '';
    const rifleAccents: Record<string, string> = {
      air_hunter: '#67cba5',
      bolt_precision: '#78bce4',
      rail_sniper: '#a994dc',
    };
    const rifleTags: Record<string, string> = {
      air_hunter: '天台标配',
      bolt_precision: '高倍栓动',
      rail_sniper: '太阳能电磁',
    };
    for (const rifle of SNIPER_RIFLES) {
      const owned = rooftop.ownedSniperRifles.includes(rifle.id);
      const equipped = rooftop.sniperRifleId === rifle.id;
      const card = document.createElement('div');
      card.className = `gear-card${equipped ? ' is-equipped' : ''}`;
      card.style.setProperty('--gear-accent', rifleAccents[rifle.id] ?? '#78bce4');

      const displayName = rifle.name.replace(/^[^\u4e00-\u9fa5A-Za-z0-9]+/, '').trim() || rifle.name;
      let actionsHtml = '';
      if (equipped) {
        actionsHtml = `<button type="button" class="px-btn shop-btn-owned" disabled>✓ 天台装备中 (${rooftop.sniperMag}/${rifle.magSize})</button>`;
      } else if (owned) {
        actionsHtml = `<button type="button" class="px-btn px-btn-gold" data-sniper-act="equip">🎯 立即装备</button>`;
      } else {
        const canCash = state.cash >= rifle.cashCost;
        const canBarter = barterPool >= rifle.barterCost;
        actionsHtml = `
          <button type="button" class="px-btn px-btn-gold${canCash ? '' : ' unaffordable'}" data-sniper-act="cash" title="花费 ¥${rifle.cashCost} 购买并立即装备至天台狙击点">¥${rifle.cashCost}</button>
          <button type="button" class="px-btn px-btn-warm${canBarter ? '' : ' unaffordable'}" data-sniper-act="barter" title="消耗 ${rifle.barterCost} 份泡面/可乐/卷纸易物兑换（当前可用 ×${barterPool}）">🤝 易物×${rifle.barterCost}</button>
        `;
      }

      card.innerHTML = `
        <div class="gear-card-top">
          <span class="gear-card-icon">${rifle.icon}</span>
          <span class="gear-card-tag">${equipped ? '✓ 装备中' : owned ? '已拥有' : rifleTags[rifle.id] ?? '天台狙击'}</span>
        </div>
        <div class="gear-card-name">${displayName}</div>
        <div class="gear-stats-row">
          <span class="gear-stat-chip">躯干 ${rifle.bodyDamage}</span>
          <span class="gear-stat-chip is-perk">爆头 ${rifle.headDamage}</span>
          <span class="gear-stat-chip">弹匣 ${rifle.magSize}发</span>
          <span class="gear-stat-chip">射速 ${rifle.fireCooldown.toFixed(2)}s</span>
        </div>
        <p class="gear-card-desc">${rifle.desc}</p>
        <div class="gear-card-actions">${actionsHtml}</div>
      `;

      card.querySelectorAll<HTMLButtonElement>('button[data-sniper-act]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const act = btn.dataset.sniperAct;
          const mode = act === 'barter' ? 'barter' : 'cash';
          const res = gameStore.buyOrEquipSniperRifle(rifle.id, mode);
          if (res.ok) {
            sfx.playFullChime();
            gameEvents.emit('rooftop-changed', { action: 'rifle' });
          } else {
            sfx.playBonk();
          }
          this.showToast(res.message);
        });
      });

      this.elGearSniperGrid.appendChild(card);
    }

    const canBuySniperAmmo = state.cash >= SNIPER_AMMO_PACK_COST;
    this.elGearSniperAmmoBar.innerHTML = `
      <div class="gear-ammo-meta">
        <span class="gear-ammo-pill">🎯 弹匣 ${rooftop.sniperMag}/${rooftop.sniperMagMax} · 备弹 ${rooftop.sniperReserveAmmo} 发</span>
        <span class="gear-ammo-note">${
          rooftop.ammoCrateClaimedToday
            ? '今日天台免费弹药箱已领取 · 明日换日自动补满'
            : '💡 天台狙击点旁弹药箱每日可免费领取 +10 发！'
        }</span>
      </div>
      <button id="btn-buy-sniper-ammo" type="button" class="px-btn px-btn-gold px-btn-sm${
        canBuySniperAmmo ? '' : ' unaffordable'
      }">
        📦 狙击弹匣 ×${SNIPER_AMMO_PACK_COUNT} (¥${SNIPER_AMMO_PACK_COST})
      </button>
    `;
    this.elGearSniperAmmoBar.querySelector('#btn-buy-sniper-ammo')?.addEventListener('click', () => {
      const res = gameStore.buySniperAmmoPack();
      if (res.ok) {
        sfx.playBuy();
      } else {
        sfx.playBonk();
      }
      this.showToast(res.message);
    });

    // 3. Footer: Shield Repair, Unequip Armor & Alarm 3-Pack
    const needsRepair = equippedArmorDef.maxShield > 0 && state.armorShield < equippedArmorDef.maxShield;
    let repairHtml = '';
    if (equippedArmorDef.maxShield <= 0) {
      repairHtml = `<span style="color:#5f6b7a;">🛡️ 当前穿着便服 · 商业街按 <kbd>Space</kbd> 也可触发完美弹反</span>`;
    } else if (!needsRepair) {
      repairHtml = `
        <span style="color:#1d7d57;">🛡️ 【${equippedArmorDef.shortName}】护盾满格（${state.armorShield}/${equippedArmorDef.maxShield}）</span>
        <button id="btn-unequip-armor" type="button" class="px-btn px-btn-sm px-btn-subtle" title="脱下当前防暴护甲，换回轻松便服">🧥 脱下防装</button>
      `;
    } else {
      repairHtml = `
        <span>🛡️ 【${equippedArmorDef.shortName}】护盾 ${state.armorShield}/${equippedArmorDef.maxShield}：</span>
        <button id="btn-repair-cash" type="button" class="px-btn px-btn-gold px-btn-sm${
          state.cash >= equippedArmorDef.repairPrice ? '' : ' unaffordable'
        }">🔧 现金满修 ¥${equippedArmorDef.repairPrice}</button>
        <button id="btn-repair-plate" type="button" class="px-btn px-btn-materials px-btn-sm${
          plateCount > 0 ? '' : ' unaffordable'
        }">🔩 钢板满修 (余${plateCount})</button>
        <button id="btn-unequip-armor" type="button" class="px-btn px-btn-sm px-btn-subtle" title="脱下当前防暴护甲，换回轻松便服">🧥 脱下防装</button>
      `;
    }

    this.elGearModalFooter.innerHTML = `
      <div class="gear-footer-group">${repairHtml}</div>
      <div class="gear-footer-group">
        <span>⏰ 闹钟 ×${alarmCount}</span>
        <button id="btn-buy-alarm-pack" type="button" class="px-btn px-btn-warm px-btn-sm${
          state.cash >= ALARM_PACK_PRICE ? '' : ' unaffordable'
        }">⏰ 补给 ${ALARM_PACK_QTY} 连包 ¥${ALARM_PACK_PRICE}</button>
      </div>
    `;

    this.elGearModalFooter.querySelector('#btn-unequip-armor')?.addEventListener('click', () => {
      const res = gameStore.buyOrEquipArmor('none');
      if (res.ok) sfx.playOpenFridge();
      else sfx.playBonk();
      this.showToast(res.message);
    });

    this.elGearModalFooter.querySelector('#btn-repair-cash')?.addEventListener('click', () => {
      const res = gameStore.repairEquippedArmor('cash');
      if (res.ok) sfx.playFullChime();
      else sfx.playBonk();
      this.showToast(res.message);
    });

    this.elGearModalFooter.querySelector('#btn-repair-plate')?.addEventListener('click', () => {
      const res = gameStore.repairEquippedArmor('plate');
      if (res.ok) sfx.playFullChime();
      else sfx.playBonk();
      this.showToast(res.message);
    });

    this.elGearModalFooter.querySelector('#btn-buy-alarm-pack')?.addEventListener('click', () => {
      const res = gameStore.buyAlarmPack();
      if (res.ok) sfx.playBuy();
      else sfx.playBonk();
      this.showToast(res.message);
    });
  }

  private updateYardFarmNavPill(): void {
    if (this.navSceneMode !== 'SafeHouseScene') return;
    const summary = gameStore.getFarmSummary();
    const hasRipe = summary.ripeCount > 0;

    const frontZonePill = this.elRoomNavBar.querySelector<HTMLButtonElement>(
      '.zone-pill[data-zone="front_yard"]'
    );
    if (frontZonePill) {
      const labelEl = frontZonePill.querySelector<HTMLSpanElement>('span');
      if (labelEl) {
        labelEl.textContent = hasRipe ? `🌻 前院·${summary.ripeCount}熟` : '🌻 前院';
      }
      frontZonePill.classList.toggle('has-ripe', hasRipe);
      frontZonePill.title = hasRipe
        ? `🌻 山顶前院（快捷键 0）— 有 ${summary.ripeCount} 块菜地作物成熟可采摘（已种 ${summary.plantedCount}/6 · 待浇水 ${summary.dryCount} 块）`
        : `🌻 山顶前院（快捷键 0）— 堡垒外景、高压电网与前院菜地（已种 ${summary.plantedCount}/6 · 待浇水 ${summary.dryCount} 块）`;
    }
  }

  private updateRooftopNavPill(): void {
    if (this.navSceneMode !== 'SafeHouseScene') return;
    const rooftop = gameStore.getRooftopStatus();
    const weather = gameStore.getWeatherVisualMode();
    const needsAcidCover = weather === 'acid_rain' && !rooftop.rainCoverClosed;
    const hasAlert = rooftop.solarSnowBlocked || needsAcidCover;

    const roofPill = this.elRoomNavBar.querySelector<HTMLButtonElement>('.zone-pill[data-zone="rooftop"]');
    if (roofPill) {
      roofPill.classList.toggle('has-rooftop-alert', hasAlert);
      const alertText = rooftop.solarSnowBlocked
        ? '❄️ 暴雪积雪覆盖太阳能板，快上天台清雪！'
        : needsAcidCover
          ? '☣️ 酸雨天请上天台关闭雨水塔防酸雨顶盖！'
          : `☀️ 光伏 +${rooftop.solarBonusPowerDays.toFixed(1)}天 · 🌧️ 雨水蓄 ${rooftop.rainBufferJugs}桶 · 🪴 盆栽 ${rooftop.conservatoryReadyCount}熟 · 🎯 狙击 ${rooftop.totalSnipeKills}杀`;
      roofPill.title = `🏔️ 露天战术天台 (快捷键 3) — ${alertText}`;
    }
  }

  private renderSynergyStrip(forceComboPop = false): void {
    const state = gameStore.getState();
    const inHome = state.currentScene === 'SafeHouseScene';
    const onRooftop = inHome && this.activeFloor === 'ground' && this.activeZone === 'rooftop';
    const weather = gameStore.getWeatherVisualMode();
    const spring = gameStore.getSpringWaterStatus();
    const cw = gameStore.getCablewayStatus();
    const activeClues = gameStore.getActiveTreasureClues();
    const estateFeast = gameStore.getEstatePantryStatus();
    const rooftop = gameStore.getRooftopStatus();
    const { pantry, uniqueTypes, buff } = estateFeast;

    const showSpring = spring.sluiceOpen;
    const showCableway = cw.boxesCount > 0;
    const showClues = activeClues.length > 0;
    const showBuff = Boolean(buff?.active);
    const showFeastReady = !showBuff && inHome && uniqueTypes >= 2;
    const showCombo = !inHome && this.sweepComboCount >= 2;

    const needsAcidCover = weather === 'acid_rain' && !rooftop.rainCoverClosed;
    const showRoofSolar = inHome && (rooftop.solarSnowBlocked || onRooftop);
    const showRoofRain =
      inHome &&
      (needsAcidCover ||
        (rooftop.rainBufferJugs > 0 && !rooftop.rainHarvestedToday) ||
        (onRooftop && rooftop.rainBufferJugs > 0));
    const showRoofPot = onRooftop && rooftop.conservatoryReadyCount > 0;
    const showRoofSniper = rooftop.totalSnipeKills > 0;

    const clueIdsKey = activeClues.map((c) => c.def.id).join(',');
    const synergyKey = [
      inHome ? (onRooftop ? 'R' : 'H') : 'D',
      showSpring ? `S:${spring.bonusWaterDays.toFixed(1)}:${spring.autoWaterPlots}:${spring.maintainedToday ? 1 : 0}` : 'S:0',
      showCableway ? `C:${cw.boxesCount}:${cw.totalItems}:${cw.maxBoxes}` : 'C:0',
      showClues ? `L:${activeClues.length}:${clueIdsKey}` : 'L:0',
      showBuff && buff ? `B:${buff.tier}:${buff.expiresAfterDay}` : showFeastReady ? `F:${uniqueTypes}:${pantry.yardVeggies}/${pantry.greenhouseFresh}/${pantry.pondFish}` : 'F:0',
      showCombo ? `K:${this.sweepComboCount}:${this.sweepComboFever ? 1 : 0}` : 'K:0',
      showRoofSolar ? `RS:${rooftop.solarBonusPowerDays.toFixed(1)}:${rooftop.solarSnowBlocked ? 1 : 0}` : 'RS:0',
      showRoofRain ? `RR:${rooftop.rainBufferJugs}:${needsAcidCover ? 1 : 0}` : 'RR:0',
      showRoofPot ? `RP:${rooftop.conservatoryReadyCount}` : 'RP:0',
      showRoofSniper ? `RK:${rooftop.totalSnipeKills}:${rooftop.totalHeadshots}` : 'RK:0',
    ].join('|');

    const hasAny =
      showSpring ||
      showCableway ||
      showClues ||
      showBuff ||
      showFeastReady ||
      showCombo ||
      showRoofSolar ||
      showRoofRain ||
      showRoofPot ||
      showRoofSniper;
    if (!hasAny) {
      this.lastSynergyKey = '';
      this.elSynergyStrip.innerHTML = '';
      this.elSynergyStrip.classList.add('hidden');
      return;
    }

    if (synergyKey === this.lastSynergyKey && !forceComboPop) {
      this.elSynergyStrip.classList.remove('hidden');
      return;
    }
    this.lastSynergyKey = synergyKey;
    this.elSynergyStrip.innerHTML = '';

    // 1. Mountain Spring Water-Cycle Pill
    if (showSpring) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'synergy-pill is-spring';
      btn.dataset.synergy = 'spring';
      btn.textContent = `💧 活水 +${spring.bonusWaterDays.toFixed(1)}天`;
      btn.title = inHome
        ? `山泉活水循环运行中：B1 净水 +${spring.bonusWaterDays.toFixed(1)}天 · 前院晨露自灌 ${spring.autoWaterPlots} 块${
            spring.maintainedToday ? '（满压）' : ''
          } · 点击聚焦后院引泉闸轮`
        : `山顶山泉活水运行中：B1 净水 +${spring.bonusWaterDays.toFixed(1)}天 · 前院晨露自灌 ${spring.autoWaterPlots} 块`;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (gameStore.getState().currentScene === 'SafeHouseScene') {
          sfx.playPop(3);
          gameEvents.emit('focus-hilltop-target', 'spring_sluice');
        } else {
          sfx.playPop(2);
          this.showToast(
            `💧 山顶山泉活水运行中：B1 净水 +${spring.bonusWaterDays.toFixed(1)} 天、前院晨露自灌 ${spring.autoWaterPlots} 块！`
          );
        }
      });
      this.elSynergyStrip.appendChild(btn);
    }

    // 2. Cableway Unload Cargo Pill (warm butter-gold when boxes > 0)
    if (showCableway) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'synergy-pill is-cableway';
      btn.dataset.synergy = 'cableway';
      btn.textContent = `🚡 索道待收 ×${cw.boxesCount}箱`;
      btn.title = inHome
        ? `山顶前院索道卸货台待收 ${cw.boxesCount}/${cw.maxBoxes} 箱（共 ${cw.totalItems} 件物资）· 点击聚焦索道卸货台（屋内按 R 可一键全收）`
        : `山顶前院索道卸货台已有 ${cw.boxesCount}/${cw.maxBoxes} 箱（${cw.totalItems} 件物资），回山顶前院可一键收货！`;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (gameStore.getState().currentScene === 'SafeHouseScene') {
          sfx.playPop(4);
          gameEvents.emit('focus-hilltop-target', 'cableway_landing');
        } else {
          sfx.playPop(2);
          this.showToast(`🚡 回山顶前院可一键收货（当前待收 ${cw.boxesCount} 箱 / ${cw.totalItems} 件物资）`);
        }
      });
      this.elSynergyStrip.appendChild(btn);
    }

    // 3. Active Treasure Clues Pill
    if (showClues) {
      const targets: string[] = [];
      const seen = new Set<string>();
      for (const { def } of activeClues) {
        const locLabel = this.getDistrictLocationDisplayName(def.shopId ?? def.locationId, true);
        if (!seen.has(locLabel)) {
          seen.add(locLabel);
          targets.push(locLabel);
        }
      }
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'synergy-pill is-clue';
      btn.dataset.synergy = 'clues';
      btn.textContent = `🗺️ 秘宝线索 ×${activeClues.length}`;
      btn.title = inHome
        ? `活跃山下秘宝线索（${targets.join('、')}）· 点击查看目标商铺清单`
        : `活跃山下秘宝线索（${targets.join('、')}）· 点击快速定位首个线索商铺`;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const liveClues = gameStore.getActiveTreasureClues();
        if (liveClues.length === 0) {
          this.renderSynergyStrip();
          return;
        }
        if (gameStore.getState().currentScene === 'DistrictScene') {
          const first = liveClues[0].def;
          const targetLoc = first.shopId ?? first.locationId;
          const locName = this.getDistrictLocationDisplayName(targetLoc, true);
          sfx.playPop(5);
          gameEvents.emit('focus-district-shop', targetLoc);
          this.showToast(`🗺️ 已定位秘宝线索【${locName}】${first.title}：${first.hint}`);
        } else {
          const liveTargets: string[] = [];
          const liveSeen = new Set<string>();
          for (const { def } of liveClues) {
            const name = this.getDistrictLocationDisplayName(def.shopId ?? def.locationId, true);
            if (!liveSeen.has(name)) {
              liveSeen.add(name);
              liveTargets.push(name);
            }
          }
          sfx.playPop(3);
          this.showToast(`🗺️ 当前有 ${liveClues.length} 处山下秘宝线索待探索：${liveTargets.join('、')}（下山进镇寻宝！）`);
        }
      });
      this.elSynergyStrip.appendChild(btn);
    }

    // 4. Active Expedition Buff OR Estate Feast Ready Pill
    if (showBuff && buff) {
      const speedPct = Math.round((buff.moveSpeedMult - 1) * 100);
      const lootPct = Math.round(buff.bonusLootChance * 100);
      const buffDetail = `${buff.label}：移速 +${speedPct}%${
        buff.extraSweep > 0 ? ` · 扫货每次 +${buff.extraSweep}` : ''
      } · 连击窗 +${buff.comboWindowBonus.toFixed(1)}s · 额外加赠 ${lootPct}%（持续至 Day ${buff.expiresAfterDay}）`;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'synergy-pill is-buff';
      btn.dataset.synergy = 'expedition_buff';
      btn.textContent = '🌟 远征Buff生效';
      btn.title = buffDetail;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        sfx.playPop(5);
        this.showToast(`🌟 ${buffDetail}`);
      });
      this.elSynergyStrip.appendChild(btn);
    } else if (showFeastReady) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'synergy-pill is-feast-ready';
      btn.dataset.synergy = 'feast_ready';
      btn.textContent = `🍲 盛宴准备 ${uniqueTypes}/3`;
      btn.title = `庄园自产食材已备齐 ${uniqueTypes}/3 类（菜地 ${pantry.yardVeggies} / 温室 ${pantry.greenhouseFresh} / 山泉鱼 ${pantry.pondFish}）· 点击聚焦 1F 火锅开席激活远征 Buff！`;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        sfx.playPop(4);
        gameEvents.emit('focus-hilltop-target', 'hotpot');
      });
      this.elSynergyStrip.appendChild(btn);
    }

    // 5. District Scavenging Combo / FEVER Badge
    if (showCombo) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `synergy-pill ${this.sweepComboFever ? 'is-fever' : 'is-combo'}${
        forceComboPop ? ' synergy-pill-pop' : ''
      }`;
      btn.dataset.synergy = 'sweep_combo';
      btn.textContent = this.sweepComboFever
        ? `🔥 FEVER ×${this.sweepComboCount}!`
        : `🔥 扫货连击 ×${this.sweepComboCount}`;
      btn.title = this.sweepComboFever
        ? `🔥 FEVER 狂热扫货中！每次扫货额外 +1 件，每 3 连白嫖加赠 1 件物资！${
            this.sweepComboBonusText ? `（${this.sweepComboBonusText}）` : ''
          }`
        : '继续快速扫货达成 ×3 即可激活 🔥 FEVER 狂热连击增益！';
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        sfx.playPop(6);
        this.showToast(btn.title);
      });
      this.elSynergyStrip.appendChild(btn);
    }

    // 6. Rooftop Compact Status Pills (only when actionable or on rooftop, keeping strip zero-overlap)
    if (showRoofSolar) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `synergy-pill ${rooftop.solarSnowBlocked ? 'is-solar-snow' : 'is-solar'}`;
      btn.dataset.synergy = 'rooftop_solar';
      btn.textContent = rooftop.solarSnowBlocked
        ? '❄️ 光伏积雪'
        : `☀️ 天台发电 +${rooftop.solarBonusPowerDays.toFixed(1)}天`;
      btn.title = rooftop.solarSnowBlocked
        ? '暴雪积雪覆盖天台太阳能阵列（出力降至 +0.5 天）· 点击聚焦天台光伏板铲雪恢复 +2.5 天！'
        : `天台太阳能光伏发电加成 +${rooftop.solarBonusPowerDays.toFixed(1)} 天${
            rooftop.solarCleanedToday ? '（今日已除尘追光满载）' : '（点击聚焦除尘追光升至 +3.0 天）'
          }`;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        sfx.playPop(4);
        gameEvents.emit('focus-hilltop-target', 'rooftop_solar');
      });
      this.elSynergyStrip.appendChild(btn);
    }

    if (showRoofRain) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `synergy-pill ${needsAcidCover ? 'is-rain-alert' : 'is-rain'}`;
      btn.dataset.synergy = 'rooftop_rain';
      btn.textContent = needsAcidCover ? '☣️ 关防酸雨盖' : '🌧️ 雨水待收';
      btn.title = needsAcidCover
        ? '当前正值酸雨且天台雨水塔顶盖敞开！点击聚焦雨水塔关闭防酸雨过滤盖'
        : `天台雨水收集塔已蓄 ${rooftop.rainBufferJugs} 桶净水待导流至 B1 水电机房 · 点击聚焦雨水塔`;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        sfx.playPop(3);
        gameEvents.emit('focus-hilltop-target', 'rooftop_rain');
      });
      this.elSynergyStrip.appendChild(btn);
    }

    if (showRoofPot) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'synergy-pill is-rooftop-pot';
      btn.dataset.synergy = 'rooftop_conservatory';
      btn.textContent = `🪴 盆栽可摘 ×${rooftop.conservatoryReadyCount}`;
      btn.title = `天台玻璃盆栽室有 ${rooftop.conservatoryReadyCount} 盆高山植物成熟可摘 · 点击聚焦盆栽室`;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        sfx.playPop(4);
        gameEvents.emit('focus-hilltop-target', 'rooftop_conservatory');
      });
      this.elSynergyStrip.appendChild(btn);
    }

    if (showRoofSniper) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'synergy-pill is-sniper';
      btn.dataset.synergy = 'rooftop_sniper';
      btn.textContent = `🎯 狙击击杀 ${rooftop.totalSnipeKills}`;
      btn.title = `天台高空狙击战绩：累计击杀 ${rooftop.totalSnipeKills}（精准爆头 ${rooftop.totalHeadshots} · 击退入侵者 ${rooftop.totalRaidersRepelled}）${
        inHome ? ' · 点击聚焦天台狙击点' : ''
      }`;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (gameStore.getState().currentScene === 'SafeHouseScene') {
          sfx.playPop(5);
          gameEvents.emit('focus-hilltop-target', 'rooftop_sniper');
        } else {
          sfx.playPop(3);
          this.showToast(
            `🎯 天台狙击累计击杀 ${rooftop.totalSnipeKills}（精准爆头 ${rooftop.totalHeadshots} · 击退入侵者 ${rooftop.totalRaidersRepelled}）！`
          );
        }
      });
      this.elSynergyStrip.appendChild(btn);
    }

    this.elSynergyStrip.classList.remove('hidden');
  }

  private openFarmModal(focusPlotId?: string): void {
    if (!this.elDayBanner.classList.contains('hidden')) return;
    if (this.decorMode) {
      gameEvents.emit('toggle-decor-mode', false);
    }
    this.elPhoneModal.classList.add('hidden');
    this.elCodexModal.classList.add('hidden');
    this.elWeatherModal.classList.add('hidden');
    this.elGearModal.classList.add('hidden');
    this.elGardenModal.classList.add('hidden');
    this.focusedGardenSlotId = null;
    this.elResetConfirmModal.classList.add('hidden');
    this.closeRoomEventModal();

    this.focusedFarmPlotId = focusPlotId ?? null;
    sfx.playOpenFridge();
    this.elFarmModal.classList.remove('hidden');
    this.renderFarmModal();
    this.syncModalLockState();
  }

  private closeFarmModal(): void {
    if (this.elFarmModal.classList.contains('hidden')) return;
    this.farmClosedAt = performance.now();
    this.elFarmModal.classList.add('hidden');
    this.focusedFarmPlotId = null;
    this.syncModalLockState();
  }

  private renderFarmModal(): void {
    const state = gameStore.getState();
    const isApoc = state.phase === 'apocalypse';
    const weather = gameStore.getWeatherVisualMode();
    const summary = gameStore.getFarmSummary();
    const spring = gameStore.getSpringWaterStatus();
    const selectedCrop = FARM_CROP_MAP[this.selectedCropId] ?? FARM_CROPS[0];

    this.elFarmStatusLine.textContent = `已种 ${summary.plantedCount}/6 块 · ✨ 可采摘 ${summary.ripeCount} 块 · 💧 待浇水 ${summary.dryCount} 块 · ${
      isApoc ? '末日自留种子免费播种' : `现金 ¥${state.cash.toLocaleString('zh-CN')}`
    }`;

    // 1. Weather Crop Hint & Quick Action Bar
    let weatherHintText: string;
    let weatherTone: 'rain' | 'protected' | 'danger' | 'bonus' | 'clear';
    if (weather === 'rain_calm') {
      weatherHintText = '🌧️ 细雨天然灌溉中（已种菜畦自动湿润）';
      weatherTone = 'rain';
    } else if (weather === 'blizzard' || weather === 'acid_rain') {
      if (state.farmCanopyClosed) {
        weatherHintText = '🛡️ 保温防雨棚已开启（极端天气照常生长）';
        weatherTone = 'protected';
      } else {
        weatherHintText = '⚠️ 极端天气：建议开启保温棚防停长';
        weatherTone = 'danger';
      }
    } else if (weather === 'drought') {
      weatherHintText = '☀️ 干旱晴日：浇水收获享 +1 额外丰收！';
      weatherTone = 'bonus';
    } else {
      weatherHintText = '🌤️ 山顶阳光充足，浇水后次日茁壮成长';
      weatherTone = 'clear';
    }

    const severeWeatherOpen = !state.farmCanopyClosed && (weather === 'blizzard' || weather === 'acid_rain');
    const springDewBadgeHtml = spring.sluiceOpen
      ? `<div class="farm-spring-dew-badge${spring.maintainedToday ? ' is-full' : ''}" title="北崖山泉渡槽引水至前院雨水桶：每日自动晨露浇灌 ${spring.autoWaterPlots} 块未浇水菜畦${
          spring.maintainedToday ? '（满压活水额外促生）' : '（前往后院疏通闸轮可升级至 6 块满压自灌）'
        }">💧 山泉晨露自灌中 (每日自动浇灌 ${spring.autoWaterPlots} 块)</div>`
      : '';

    // 2. Seed Selector Cards HTML
    const seedsHtml = FARM_CROPS.map((crop) => {
      const isSelected = crop.id === selectedCrop.id;
      const yieldShort = FARM_YIELD_SHORT_NAMES[crop.yieldItemId] ?? ITEM_MAP[crop.yieldItemId]?.name ?? crop.shortName;
      const priceLabel = isApoc ? '免费' : `¥${crop.seedPrice}`;
      const canAfford = isApoc || state.cash >= crop.seedPrice;
      return `
        <button
          type="button"
          class="farm-seed-card${isSelected ? ' is-selected' : ''}${canAfford ? '' : ' is-unaffordable'}"
          data-seed-id="${crop.id}"
          style="--crop-accent: ${crop.accentHex}"
          title="${crop.icon} ${crop.name} — ${crop.description}"
        >
          <div class="farm-seed-top">
            <span class="farm-seed-icon">${crop.icon}</span>
            <span class="farm-seed-price${isApoc ? ' is-free' : ''}">${priceLabel}</span>
          </div>
          <div class="farm-seed-name">${crop.name}</div>
          <div class="farm-seed-meta">
            <span>⏱️ ${crop.growDays}天</span>
            <span>产出×${crop.yieldQty} ${yieldShort}</span>
          </div>
        </button>
      `;
    }).join('');

    // 3. 2×3 Raised Farm Bed Grid HTML
    const plotsHtml = FARM_PLOT_DEFS.map((plotDef) => {
      const plot = state.farmPlots.find((p) => p.id === plotDef.id) ?? {
        id: plotDef.id,
        cropId: null,
        stage: 0 as const,
        wateredToday: false,
        progressDays: 0,
      };
      const crop = plot.cropId ? FARM_CROP_MAP[plot.cropId] : null;
      const isEmpty = !crop || plot.stage === 0;
      const isRipe = Boolean(crop && plot.stage >= 3);
      const isFocused = this.focusedFarmPlotId === plotDef.id;
      const accentHex = crop ? crop.accentHex : selectedCrop.accentHex;

      let stageBadgeText = '空地';
      let stageBadgeClass = 'stage-empty';
      if (crop) {
        if (plot.stage >= 3) {
          stageBadgeText = '✨ 已成熟!';
          stageBadgeClass = 'stage-ripe';
        } else if (plot.stage === 2) {
          stageBadgeText = '🌿 成长中';
          stageBadgeClass = 'stage-growing';
        } else {
          stageBadgeText = '🌱 幼苗';
          stageBadgeClass = 'stage-sprout';
        }
      }

      let bodyHtml = '';
      let actionHtml = '';

      if (isEmpty) {
        const seedCost = isApoc ? 0 : selectedCrop.seedPrice;
        const canAfford = seedCost === 0 || state.cash >= seedCost;
        bodyHtml = `
          <div class="farm-plot-main is-empty">
            <span class="farm-plot-crop-icon">🪴</span>
            <div class="farm-plot-crop-info">
              <div class="farm-plot-crop-name">肥沃黑土 · 可播种</div>
              <div class="farm-plot-chips">
                <span class="farm-plot-chip">待播：${selectedCrop.icon} ${selectedCrop.shortName}</span>
                <span class="farm-plot-chip">${seedCost > 0 ? `¥${seedCost}` : '免费自留'}</span>
              </div>
            </div>
          </div>
          <div class="farm-plot-progress-track">
            <div class="farm-plot-progress-bar" style="width: 0%"></div>
          </div>
        `;
        actionHtml = `
          <button
            type="button"
            class="px-btn px-btn-sm farm-plot-btn farm-btn-plant${canAfford ? '' : ' unaffordable'}"
            data-plot-act="plant"
            data-plot-id="${plotDef.id}"
            title="在${plotDef.label}播下【${selectedCrop.name}】（${seedCost > 0 ? `消耗 ¥${seedCost}` : '末日免费'}）"
          >
            🌱 播下【${selectedCrop.shortName}】
          </button>
        `;
      } else if (crop) {
        const curDays = isRipe ? crop.growDays : Math.min(plot.progressDays, crop.growDays);
        const pct = isRipe ? 100 : Math.max(18, Math.round((curDays / Math.max(1, crop.growDays)) * 100));
        const moistureChip = isRipe
          ? weather === 'drought'
            ? `<span class="farm-plot-chip is-bonus">☀️ 干旱+1丰收</span>`
            : `<span class="farm-plot-chip is-ripe-chip">✨ 可采摘</span>`
          : plot.wateredToday
            ? `<span class="farm-plot-chip is-watered">💧 已浇水</span>`
            : `<span class="farm-plot-chip is-dry">⏳ 待浇水</span>`;

        bodyHtml = `
          <div class="farm-plot-main">
            <span class="farm-plot-crop-icon">${crop.icon}</span>
            <div class="farm-plot-crop-info">
              <div class="farm-plot-crop-name">${crop.name}</div>
              <div class="farm-plot-chips">
                ${moistureChip}
                <span class="farm-plot-chip">${curDays}/${crop.growDays} 天</span>
              </div>
            </div>
          </div>
          <div class="farm-plot-progress-track">
            <div class="farm-plot-progress-bar${isRipe ? ' is-ripe' : ''}" style="width: ${pct}%"></div>
          </div>
        `;

        if (isRipe) {
          actionHtml = `
            <button
              type="button"
              class="px-btn px-btn-gold px-btn-sm farm-plot-btn farm-btn-harvest"
              data-plot-act="harvest"
              data-plot-id="${plotDef.id}"
              title="采摘${plotDef.label}的【${crop.name}】（收获 ×${crop.yieldQty + (weather === 'drought' ? 1 : 0)}）"
            >
              🧺 立即采摘
            </button>
          `;
        } else if (!plot.wateredToday) {
          actionHtml = `
            <button
              type="button"
              class="px-btn px-btn-sm farm-plot-btn farm-btn-water"
              data-plot-act="water"
              data-plot-id="${plotDef.id}"
              title="给${plotDef.label}浇足山泉水"
            >
              💧 浇水
            </button>
          `;
        } else {
          actionHtml = `
            <button
              type="button"
              class="px-btn px-btn-sm farm-plot-btn farm-btn-watered"
              disabled
            >
              💧 今日已浇水 · 待次日成长
            </button>
          `;
        }
      }

      return `
        <div
          class="farm-plot-card${isRipe ? ' is-ripe' : ''}${isFocused ? ' is-focused' : ''}${isEmpty ? ' is-empty' : ''}"
          style="--crop-accent: ${accentHex}"
          data-plot-id="${plotDef.id}"
        >
          <div class="farm-plot-head">
            <span class="farm-plot-label">${plotDef.label}${isFocused ? ' · 当前' : ''}</span>
            <span class="farm-stage-badge ${stageBadgeClass}">${stageBadgeText}</span>
          </div>
          ${bodyHtml}
          ${actionHtml}
        </div>
      `;
    }).join('');

    // 4. Bottom Cozy Guard Dog Card HTML
    const dogPetStatusHtml = state.dogPettedToday
      ? '<span class="farm-dog-chip is-active">❤️ 今日已摸头夸奖</span>'
      : '<span class="farm-dog-chip">🐾 今日未摸头（可获 +4% 心情）</span>';
    const dogGuardStatusHtml = state.dogFedToday
      ? '<span class="farm-dog-chip is-buff">🛡️ 看家护门减伤 50% Buff 生效中</span>'
      : '<span class="farm-dog-chip">🥣 未加餐 · 喂食激活今夜护门减伤 50%</span>';
    const dogFishChipHtml = spring.dogFishDigDoneToday
      ? '<span class="farm-dog-chip is-fish-done">🐟 今日已吃山泉鲜鱼·寻宝完成</span>'
      : spring.pondFishStock > 0
        ? `<span class="farm-dog-chip is-fish-ready">🐟 后院鲜鱼库存 ×${spring.pondFishStock}（可喂食寻宝）</span>`
        : '';
    const dogFishBtnHtml =
      spring.pondFishStock > 0 && !spring.dogFishDigDoneToday
        ? `<button
            id="btn-dog-feed-fish"
            type="button"
            class="px-btn px-btn-gold px-btn-sm farm-btn-dog-fish"
            title="消耗 1 尾后院山泉鲜鱼（当前库存 ×${spring.pondFishStock}）喂给阿柴，+10%心情并触发开心刨土寻宝！"
          >
            🐟 喂阿柴山泉鲜鱼（刨土寻宝）
          </button>`
        : '';

    this.elFarmModalBody.innerHTML = `
      <div class="farm-toolbar">
        <div class="farm-toolbar-badges">
          <div class="farm-weather-badge is-${weatherTone}">${weatherHintText}</div>
          ${springDewBadgeHtml}
        </div>
        <div class="farm-toolbar-actions">
          <button
            id="btn-farm-water-all"
            type="button"
            class="px-btn px-btn-sm farm-btn-water"
            ${summary.dryCount === 0 ? 'disabled' : ''}
            title="一键为所有待浇水的已种菜畦浇透山泉水"
          >
            💧 一键全部浇水${summary.dryCount > 0 ? ` (${summary.dryCount})` : ''}
          </button>
          <button
            id="btn-farm-harvest-all"
            type="button"
            class="px-btn px-btn-sm${summary.ripeCount > 0 ? ' px-btn-gold farm-btn-harvest' : ''}"
            ${summary.ripeCount === 0 ? 'disabled' : ''}
            title="一键采摘全部已成熟作物并自动入库"
          >
            🧺 一键全部采摘${summary.ripeCount > 0 ? ` (${summary.ripeCount})` : ''}
          </button>
          <button
            id="btn-farm-canopy"
            type="button"
            class="px-btn px-btn-sm farm-btn-canopy${state.farmCanopyClosed ? ' is-closed' : ''}${severeWeatherOpen ? ' is-urgent' : ''}"
            title="暴雪或酸雨天拉起透明保温防雨棚，保证露天菜地照常生长"
          >
            ${state.farmCanopyClosed ? '🛡️ 收起保温防雨棚' : '🛡️ 开启保温防雨棚'}
          </button>
        </div>
      </div>

      <section class="farm-section">
        <div class="farm-section-head">
          <span class="farm-section-title">🌱 选择播种种子</span>
          <span class="farm-section-hint">${selectedCrop.icon} ${selectedCrop.description}</span>
        </div>
        <div class="farm-seed-grid">${seedsHtml}</div>
      </section>

      <section class="farm-section">
        <div class="farm-section-head">
          <span class="farm-section-title">🪴 露天原木菜畦（2×3 种植区）</span>
          <span class="farm-section-hint">点击空地一键播种当前所选种子 · 浇水后睡一觉次日成长</span>
        </div>
        <div class="farm-plot-grid">${plotsHtml}</div>
      </section>

      <section class="farm-dog-card${state.dogFedToday ? ' is-guarded' : ''}">
        <div class="farm-dog-left">
          <div class="farm-dog-avatar" aria-hidden="true">🐕</div>
          <div class="farm-dog-info">
            <div class="farm-dog-title">守护柴犬 · ${GUARD_DOG_INFO.name}</div>
            <div class="farm-dog-chips">
              ${dogPetStatusHtml}
              ${dogGuardStatusHtml}
              ${dogFishChipHtml}
            </div>
          </div>
        </div>
        <div class="farm-dog-actions">
          ${dogFishBtnHtml}
          <button
            id="btn-dog-pet"
            type="button"
            class="px-btn px-btn-sm farm-btn-dog-pet"
            ${state.dogPettedToday ? 'disabled' : ''}
            title="摸头夸奖阿柴，每天首次提升幸福度 +4%"
          >
            ${state.dogPettedToday ? '✓ 今日已摸头' : '🖐️ 摸头夸奖 (+4%心情)'}
          </button>
          <button
            id="btn-dog-feed"
            type="button"
            class="px-btn px-btn-sm ${state.dogFedToday ? 'shop-btn-owned' : 'px-btn-warm'}"
            ${state.dogFedToday ? 'disabled' : ''}
            title="优先投喂库存罐头/猫粮/肉食（+¥75），无库存则免费喂热乎狗粮（+¥40），激活今夜装甲门损耗减半"
          >
            ${state.dogFedToday ? '✓ 护门减伤生效中' : '🦴 喂食加餐 (今夜护门减伤)'}
          </button>
        </div>
      </section>
    `;

    // Bind quick action buttons
    this.elFarmModalBody.querySelector('#btn-farm-water-all')?.addEventListener('click', () => {
      const res = gameStore.waterAllFarmPlots();
      if (res.ok) {
        sfx.playWaterSplash();
        gameEvents.emit('farm-changed', { action: 'water' });
      } else {
        sfx.playBonk();
      }
      this.showToast(res.msg);
    });

    this.elFarmModalBody.querySelector('#btn-farm-harvest-all')?.addEventListener('click', () => {
      const res = gameStore.harvestAllFarmPlots();
      if (res.ok) {
        sfx.playFullChime();
        gameEvents.emit('farm-changed', { action: 'harvest' });
      } else {
        sfx.playBonk();
      }
      this.showToast(res.msg);
    });

    this.elFarmModalBody.querySelector('#btn-farm-canopy')?.addEventListener('click', () => {
      const res = gameStore.toggleFarmCanopy();
      if (res.ok) {
        sfx.playDecorPlace();
        gameEvents.emit('farm-changed', { action: 'canopy' });
      } else {
        sfx.playBonk();
      }
      this.showToast(res.msg);
    });

    // Bind seed selector cards
    this.elFarmModalBody.querySelectorAll<HTMLButtonElement>('.farm-seed-card[data-seed-id]').forEach((btn, idx) => {
      btn.addEventListener('click', () => {
        const cropId = btn.dataset.seedId as FarmCropId | undefined;
        if (!cropId || !(cropId in FARM_CROP_MAP)) return;
        if (this.selectedCropId === cropId) return;
        this.selectedCropId = cropId;
        sfx.playPop((idx + 1) % 8);
        this.renderFarmModal();
      });
    });

    // Bind plot 1-click contextual buttons
    this.elFarmModalBody.querySelectorAll<HTMLButtonElement>('button[data-plot-act]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const act = btn.dataset.plotAct;
        const plotId = btn.dataset.plotId;
        if (!act || !plotId) return;

        if (act === 'plant') {
          const res = gameStore.plantFarmPlot(plotId, this.selectedCropId);
          if (res.ok) {
            this.focusedFarmPlotId = plotId;
            sfx.playPlantSeed();
            gameEvents.emit('farm-changed', { plotId, action: 'plant' });
          } else {
            sfx.playBonk();
          }
          this.showToast(res.msg);
        } else if (act === 'water') {
          const res = gameStore.waterFarmPlot(plotId);
          if (res.ok) {
            this.focusedFarmPlotId = plotId;
            sfx.playWaterSplash();
            gameEvents.emit('farm-changed', { plotId, action: 'water' });
          } else {
            sfx.playBonk();
          }
          this.showToast(res.msg);
        } else if (act === 'harvest') {
          const res = gameStore.harvestFarmPlot(plotId);
          if (res.ok) {
            this.focusedFarmPlotId = plotId;
            sfx.playFullChime();
            gameEvents.emit('farm-changed', { plotId, action: 'harvest' });
          } else {
            sfx.playBonk();
          }
          this.showToast(res.msg);
        }
      });
    });

    // Bind guard dog quick buttons
    this.elFarmModalBody.querySelector('#btn-dog-pet')?.addEventListener('click', () => {
      const res = gameStore.petGuardDog();
      if (res.ok) {
        sfx.playDogBark();
        gameEvents.emit('dog-interacted', { action: 'pet' });
      } else {
        sfx.playBonk();
      }
      this.showToast(res.msg);
    });

    this.elFarmModalBody.querySelector('#btn-dog-feed')?.addEventListener('click', () => {
      const res = gameStore.feedGuardDog();
      if (res.ok) {
        sfx.playDogBark();
        gameEvents.emit('dog-interacted', { action: 'feed' });
      } else {
        sfx.playBonk();
      }
      this.showToast(res.msg);
    });

    this.elFarmModalBody.querySelector('#btn-dog-feed-fish')?.addEventListener('click', () => {
      const res = gameStore.feedDogFreshFish();
      if (res.ok) {
        sfx.playTreasureDiscover();
        gameEvents.emit('dog-fish-dig', { rewardText: res.rewardText ?? res.message });
      } else {
        sfx.playBonk();
      }
      this.showToast(res.message);
    });
  }

  private updateFishingPromptPill(
    phase: 'idle' | 'waiting' | 'bite',
    caughtToday: number,
    limit: number
  ): void {
    if (phase === 'idle') {
      this.elFishingPromptPill.classList.add('hidden');
      this.elFishingPromptPill.classList.remove('is-waiting', 'is-bite');
      return;
    }

    const remain = Math.max(0, limit - caughtToday);
    this.elFishingPromptPill.classList.remove('hidden');
    this.elFishingPromptPill.classList.toggle('is-waiting', phase === 'waiting');
    this.elFishingPromptPill.classList.toggle('is-bite', phase === 'bite');

    if (phase === 'bite') {
      this.elFishingPromptText.textContent = '🐟 咬钩啦！立即点击或按 [E] 收杆！';
      this.elFishingPromptCount.textContent = `余 ${remain}/${limit}`;
      this.elFishingPromptPill.title = '鱼儿咬钩啦！立即点击此提示或按 [E] 提杆收鱼！';
    } else {
      this.elFishingPromptText.textContent = '🎣 浮漂已入水，静候鱼儿咬钩...';
      this.elFishingPromptCount.textContent = `余 ${remain}/${limit}`;
      this.elFishingPromptPill.title = '山泉浮漂漂浮中 · 耐心静候鱼儿咬钩（点击或按 [E] 可收线）';
    }
  }

  private updateYardGardenNavPill(): void {
    if (this.navSceneMode !== 'SafeHouseScene') return;
    const state = gameStore.getState();
    const summary = gameStore.getGardenSummary();
    const spring = gameStore.getSpringWaterStatus();
    const fishRemaining = Math.max(0, POND_DAILY_LIMIT - state.pondFishesCaughtToday);
    const hasBloom = summary.cozyBonus > 0;
    const springHint = spring.sluiceOpen
      ? `山泉活水 +${spring.bonusWaterDays.toFixed(1)}天${
          spring.driftKind && !spring.driftClaimedToday ? ' · 有漂流宝物待捞！' : ''
        }`
      : '山泉闸门已关闭';

    const backZonePill = this.elRoomNavBar.querySelector<HTMLButtonElement>(
      '.zone-pill[data-zone="back_yard"]'
    );
    if (backZonePill) {
      const labelEl = backZonePill.querySelector<HTMLSpanElement>('span');
      if (labelEl) {
        labelEl.textContent = hasBloom ? `🎋 后院·+${summary.cozyBonus}温馨` : '🎋 后院';
      }
      backZonePill.classList.toggle('has-bloom', hasBloom);
      backZonePill.title = `🎋 山顶后院园林 — ${springHint} · 盛放 ${summary.bloomingCount}/6 处（+${summary.cozyBonus} 温馨度 · 待照料 ${summary.dryCount} 处）· 山泉垂钓余 ${fishRemaining}/${POND_DAILY_LIMIT} 次`;
    }
  }

  private openGardenModal(focusSlotId?: string): void {
    if (!this.elDayBanner.classList.contains('hidden')) return;
    if (this.decorMode) {
      gameEvents.emit('toggle-decor-mode', false);
    }
    this.elPhoneModal.classList.add('hidden');
    this.elCodexModal.classList.add('hidden');
    this.elWeatherModal.classList.add('hidden');
    this.elGearModal.classList.add('hidden');
    this.elFarmModal.classList.add('hidden');
    this.focusedFarmPlotId = null;
    this.elResetConfirmModal.classList.add('hidden');
    this.closeRoomEventModal();

    this.focusedGardenSlotId = focusSlotId ?? null;
    sfx.playOpenFridge();
    this.elGardenModal.classList.remove('hidden');
    this.renderGardenModal();
    this.syncModalLockState();
  }

  private closeGardenModal(): void {
    if (this.elGardenModal.classList.contains('hidden')) return;
    this.gardenClosedAt = performance.now();
    this.elGardenModal.classList.add('hidden');
    this.focusedGardenSlotId = null;
    this.syncModalLockState();
  }

  private renderGardenModal(): void {
    const state = gameStore.getState();
    const isApoc = state.phase === 'apocalypse';
    const weather = gameStore.getWeatherVisualMode();
    const summary = gameStore.getGardenSummary();
    const spring = gameStore.getSpringWaterStatus();
    const selectedSp = GARDEN_SPECIES_MAP[this.selectedGardenSpeciesId] ?? GARDEN_SPECIES[0];
    const fishRemaining = Math.max(0, POND_DAILY_LIMIT - state.pondFishesCaughtToday);
    const hasBloomingNightOrchid = state.gardenSlots.some(
      (s) => s.speciesId === 'moon_orchid' && s.stage >= 3
    );

    const flowStateText = !spring.sluiceOpen
      ? '闸门已关闭'
      : spring.maintainedToday
        ? '活水满压运行'
        : '活水运行中';
    const flowStateClass = !spring.sluiceOpen ? 'is-closed' : spring.maintainedToday ? 'is-max' : 'is-open';
    const biteBoostPct = Math.max(0, Math.round((1 - spring.fishBiteSpeedMult) * 100));
    const hasDrift = Boolean(spring.driftKind && !spring.driftClaimedToday);
    const driftKindLabel = spring.driftKind === 'crate' ? '防水漂流补给箱' : '山谷瀑布漂流瓶';
    const latestClue =
      spring.discoveredClueNotes.length > 0
        ? spring.discoveredClueNotes[spring.discoveredClueNotes.length - 1]
        : null;
    const allCluesTitle = spring.discoveredClueNotes.map((note, idx) => `${idx + 1}. ${note}`).join('\n');

    const maintainBtnHtml =
      spring.sluiceOpen && !spring.maintainedToday
        ? `<button
            id="btn-spring-maintain"
            type="button"
            class="px-btn px-btn-sm spring-btn-maintain"
            title="清理北崖引泉闸轮青苔与落叶：立即 +4% 心情，并将山泉水压升至满压（B1净水 +3.5天 / 前院 6 块自灌 / 每日注水 +2 桶）"
          >
            🔧 疏通山泉闸轮 (+4%心情·满压)
          </button>`
        : spring.sluiceOpen
          ? `<button
              id="btn-spring-maintain"
              type="button"
              class="px-btn px-btn-sm shop-btn-owned"
              disabled
              title="今日已完成闸轮疏通，山泉活水循环正处于满压运行状态"
            >
              ✓ 闸轮已疏通·满压中
            </button>`
          : '';

    const driftBtnHtml = hasDrift
      ? `<button
          id="btn-spring-drift"
          type="button"
          class="px-btn px-btn-gold px-btn-sm spring-btn-drift-ready"
          title="顺着西北峡谷瀑布冲入后院池塘的【${driftKindLabel}】正漂浮在水面！立即打捞领取补给与山下探索线索"
        >
          🍾 打捞漂流宝物
        </button>`
      : `<button
          id="btn-spring-drift"
          type="button"
          class="px-btn px-btn-sm spring-btn-drift-idle"
          disabled
          title="${
            spring.driftClaimedToday
              ? '今日瀑布漂流宝物已打捞完毕，明日换日将随活水刷新'
              : '保持山泉闸门开启，每日有高概率顺瀑布漂来漂流瓶或防水补给箱'
          }"
        >
          ${spring.driftClaimedToday ? '✓ 今日漂流物已打捞' : '🌊 静候漂流宝物'}
        </button>`;

    const clueNoteHtml = latestClue
      ? `<div class="spring-clue-note" title="${this.escapeAttr(
          `已收集山谷探索线索（共 ${spring.discoveredClueNotes.length} 条）：\n${allCluesTitle}`
        )}">
          <span class="spring-clue-badge">🗺️ 山谷线索 (${spring.discoveredClueNotes.length})</span>
          <span class="spring-clue-text">${this.escapeHtml(latestClue)}</span>
        </div>`
      : '';

    const springCardHtml = `
      <section class="spring-synergy-card ${flowStateClass}" aria-label="山泉活水大循环联动总览">
        <div class="spring-synergy-head">
          <div class="spring-synergy-title-row">
            <span class="spring-synergy-title">💧 山泉活水大循环（瀑布 ↔ 池塘 ↔ 前院 ↔ B1净水）</span>
            <span class="spring-flow-pill ${flowStateClass}">${flowStateText}</span>
          </div>
          <div class="spring-actions-row">
            ${maintainBtnHtml}
            <button
              id="btn-spring-toggle"
              type="button"
              class="px-btn px-btn-sm spring-btn-toggle${spring.sluiceOpen ? '' : ' is-reopen'}"
              title="${
                spring.sluiceOpen
                  ? '关闭北崖山泉引水闸门（将暂停 B1 净水加成与晨露自灌）'
                  : '重新开启北崖山泉引水闸门，恢复全庄园瀑布活水循环'
              }"
            >
              ${spring.sluiceOpen ? '🚰 关闸' : '🚰 开闸'}
            </button>
            ${driftBtnHtml}
          </div>
        </div>
        <div class="spring-bonus-row">
          <span
            class="spring-bonus-pill${spring.sluiceOpen ? ' is-on' : ''}"
            title="山泉直供 B1 净水机房，每日换日自动补给 +${spring.dailyWaterJugFill} 桶大桶水${
              spring.b1FilterFlushedToday ? '（今日 B1 滤芯已冲洗）' : '（前往 B1 机房冲洗滤芯还可额外 +1 桶水）'
            }"
          >
            🚰 B1 净水 +${spring.bonusWaterDays.toFixed(1)}天
          </span>
          <span
            class="spring-bonus-pill${spring.autoWaterPlots > 0 ? ' is-on' : ''}"
            title="北崖渡槽分流至前院雨水桶，每日换日自动晨露浇灌 ${spring.autoWaterPlots} 块未浇水菜畦"
          >
            🌱 前院晨露自灌 ${spring.autoWaterPlots}块
          </span>
          <span
            class="spring-bonus-pill${spring.autoWaterGardens > 0 ? ' is-on' : ''}"
            title="后院阶梯叠水雾气每日自动润泽 ${spring.autoWaterGardens} 处待浇水盆栽"
          >
            🪴 盆栽润泽 ${spring.autoWaterGardens}处
          </span>
          <span
            class="spring-bonus-pill${biteBoostPct > 0 ? ' is-on' : ''}"
            title="活水高溶氧令山泉鱼儿更活跃：咬钩提速 ${biteBoostPct}%，稀有鱼概率 ×${spring.rareFishWeightMult.toFixed(2)}"
          >
            🎣 垂钓提速 ${biteBoostPct > 0 ? `+${biteBoostPct}%` : '未激活'}
          </span>
          <span
            class="spring-bonus-pill${spring.pollinatedGreenhouseBonus > 0 ? ' is-bloom' : ''}"
            title="${
              spring.pollinatedGreenhouseBonus > 0
                ? '后院盛放盆栽 ≥3 处，山风携粉授粉使 2F 阳光温室每次采摘额外 +1！'
                : '后院盆栽盛放达到 3 处后，山风授粉将令 2F 阳光温室收获额外 +1！'
            }"
          >
            ${
              spring.pollinatedGreenhouseBonus > 0
                ? `🌸 温室授粉 +${spring.pollinatedGreenhouseBonus}`
                : '🌸 温室授粉 (需3盆盛放)'
            }
          </span>
        </div>
        ${clueNoteHtml}
      </section>
    `;

    this.elGardenStatusLine.textContent = `盛放 ${summary.bloomingCount}/6 处 · 🌸 常驻 +${summary.cozyBonus} 温馨度 · 💧 待照料 ${summary.dryCount} 处 · 🎣 垂钓余 ${fishRemaining}/${POND_DAILY_LIMIT} 次 · ${
      isApoc ? '末日自育苗木免费' : `现金 ¥${state.cash.toLocaleString('zh-CN')}`
    }`;

    let weatherTagHtml = '';
    if (weather === 'rain_calm') {
      weatherTagHtml = `<span class="garden-weather-note is-rain">🌧️ 细雨天然润叶 · 稀有鱼概率提升</span>`;
    } else if (weather === 'blackout') {
      weatherTagHtml = hasBloomingNightOrchid
        ? `<span class="garden-weather-note is-glow">✨ 停电夜兰星光绽放 · 稀有鱼概率提升</span>`
        : `<span class="garden-weather-note is-glow">⚡ 停电夜垂钓稀有概率提升 · 推荐栽荧光夜兰</span>`;
    } else if (weather === 'drought') {
      weatherTagHtml = `<span class="garden-weather-note is-drought">☀️ 干旱日 · 玉露多肉耐旱自动生长</span>`;
    }

    // 1. 5-Species Selector Strip
    const speciesHtml = GARDEN_SPECIES.map((sp) => {
      const isSelected = sp.id === selectedSp.id;
      const priceLabel = isApoc ? '免费' : `¥${sp.seedPrice}`;
      const canAfford = isApoc || state.cash >= sp.seedPrice;

      let perkTag = `<span class="garden-perk-tag is-bouquet">💐 +¥${sp.bouquetCash}</span>`;
      if (sp.droughtResilient) {
        perkTag = `<span class="garden-perk-tag is-drought">🌵 耐旱</span>`;
      } else if (sp.nightGlow) {
        perkTag = `<span class="garden-perk-tag is-glow">✨ 停电夜光</span>`;
      } else if (sp.bouquetMaterials) {
        perkTag = `<span class="garden-perk-tag is-mat">🔧 赠建材</span>`;
      }

      return `
        <button
          type="button"
          class="garden-species-card${isSelected ? ' is-selected' : ''}${canAfford ? '' : ' is-unaffordable'}"
          data-species-id="${sp.id}"
          style="--species-accent: ${sp.accentHex}"
          title="${sp.icon} ${sp.name} — ${sp.description}"
        >
          <div class="garden-species-top">
            <span class="garden-species-icon">${sp.icon}</span>
            <span class="garden-species-price${isApoc ? ' is-free' : ''}">${priceLabel}</span>
          </div>
          <div class="garden-species-name">${sp.shortName}</div>
          <div class="garden-species-meta">
            <span>⏱️ ${sp.growDays}天</span>
            <span class="garden-cozy-tag">+${sp.cozyBonus}温馨</span>
          </div>
          <div class="garden-species-perk-row">${perkTag}</div>
        </button>
      `;
    }).join('');

    // 2. 2×3 Backyard Bonsai & Flower Slot Grid
    const slotsHtml = GARDEN_SLOT_DEFS.map((slotDef) => {
      const slot = state.gardenSlots.find((s) => s.id === slotDef.id) ?? {
        id: slotDef.id,
        speciesId: null,
        stage: 0 as const,
        wateredToday: false,
        progressDays: 0,
      };
      const sp = slot.speciesId ? GARDEN_SPECIES_MAP[slot.speciesId] : null;
      const isEmpty = !sp || slot.stage === 0;
      const isBlooming = Boolean(sp && slot.stage >= 3);
      const isFocused = this.focusedGardenSlotId === slotDef.id;
      const isNightGlowing = Boolean(isBlooming && sp?.nightGlow);
      const accentHex = sp ? sp.accentHex : selectedSp.accentHex;

      let stageBadgeText = '空盆';
      let stageBadgeClass = 'stage-empty';
      if (sp) {
        if (slot.stage >= 3) {
          stageBadgeText = `🌸 盛放 +${sp.cozyBonus}温馨`;
          stageBadgeClass = 'stage-blooming';
        } else if (slot.stage === 2) {
          stageBadgeText = '🌿 含苞';
          stageBadgeClass = 'stage-budding';
        } else {
          stageBadgeText = '🌱 幼苗';
          stageBadgeClass = 'stage-seedling';
        }
      }

      let bodyHtml = '';
      let actionHtml = '';

      if (isEmpty) {
        const seedCost = isApoc ? 0 : selectedSp.seedPrice;
        const canAfford = seedCost === 0 || state.cash >= seedCost;
        bodyHtml = `
          <div class="garden-slot-main is-empty">
            <span class="garden-slot-icon">🏺</span>
            <div class="garden-slot-info">
              <div class="garden-slot-name">素雅空盆 · 可移栽</div>
              <div class="garden-slot-chips">
                <span class="garden-slot-chip">待栽：${selectedSp.icon} ${selectedSp.shortName}</span>
                <span class="garden-slot-chip">${seedCost > 0 ? `¥${seedCost}` : '免费自育'}</span>
              </div>
            </div>
          </div>
          <div class="garden-slot-progress-track">
            <div class="garden-slot-progress-bar" style="width: 0%"></div>
          </div>
        `;
        actionHtml = `
          <button
            type="button"
            class="px-btn px-btn-sm garden-slot-btn garden-btn-plant${canAfford ? '' : ' unaffordable'}"
            data-garden-act="plant"
            data-slot-id="${slotDef.id}"
            title="在${slotDef.label}移栽【${selectedSp.name}】（${seedCost > 0 ? `消耗 ¥${seedCost}` : '末日免费'}）"
          >
            🪴 移栽【${selectedSp.shortName}】
          </button>
        `;
      } else if (sp) {
        const curDays = isBlooming ? sp.growDays : Math.min(slot.progressDays, sp.growDays);
        const pct = isBlooming ? 100 : Math.max(20, Math.round((curDays / Math.max(1, sp.growDays)) * 100));

        let moistureChip = '';
        if (isBlooming) {
          moistureChip =
            sp.nightGlow && weather === 'blackout'
              ? `<span class="garden-slot-chip is-glow-chip">✨ 停电夜光中</span>`
              : `<span class="garden-slot-chip is-bloom-chip">🌸 常驻+${sp.cozyBonus}温馨</span>`;
        } else if (slot.wateredToday) {
          moistureChip = sp.droughtResilient
            ? `<span class="garden-slot-chip is-drought-chip">🌵 耐旱自润</span>`
            : `<span class="garden-slot-chip is-watered">💧 已照料</span>`;
        } else if (sp.droughtResilient) {
          moistureChip = `<span class="garden-slot-chip is-drought-chip">🌵 耐旱免浇</span>`;
        } else {
          moistureChip = `<span class="garden-slot-chip is-dry">⏳ 待浇水</span>`;
        }

        bodyHtml = `
          <div class="garden-slot-main">
            <span class="garden-slot-icon">${sp.icon}</span>
            <div class="garden-slot-info">
              <div class="garden-slot-name">${sp.name}</div>
              <div class="garden-slot-chips">
                ${moistureChip}
                <span class="garden-slot-chip">${curDays}/${sp.growDays} 天</span>
              </div>
            </div>
          </div>
          <div class="garden-slot-progress-track">
            <div class="garden-slot-progress-bar${isBlooming ? ' is-blooming' : ''}" style="width: ${pct}%"></div>
          </div>
        `;

        if (isBlooming) {
          const bouquetLabel = sp.bouquetMaterials
            ? `💐 剪枝花束 (+¥${sp.bouquetCash}+建材 · -${sp.cozyBonus}温馨)`
            : `💐 剪枝花束 (+¥${sp.bouquetCash} · -${sp.cozyBonus}温馨)`;
          actionHtml = `
            <button
              type="button"
              class="px-btn px-btn-sm garden-slot-btn garden-btn-bouquet"
              data-garden-act="bouquet"
              data-slot-id="${slotDef.id}"
              title="修剪【${sp.name}】鲜花束换取 +¥${sp.bouquetCash}${sp.bouquetMaterials ? ` + 装潢建材包×${sp.bouquetMaterials}` : ''}，暂扣 -${sp.cozyBonus} 温馨度（多年生保留花桩，浇水 1 天复花恢复）"
            >
              ${bouquetLabel}
            </button>
          `;
        } else if (!slot.wateredToday) {
          actionHtml = `
            <button
              type="button"
              class="px-btn px-btn-sm garden-slot-btn garden-btn-water"
              data-garden-act="water"
              data-slot-id="${slotDef.id}"
              title="为${slotDef.label}的【${sp.name}】浇灌山泉水并修剪枯叶"
            >
              💧 浇水修叶
            </button>
          `;
        } else {
          actionHtml = `
            <button
              type="button"
              class="px-btn px-btn-sm garden-slot-btn garden-btn-watered"
              disabled
            >
              💧 已照料 · 待明日绽放
            </button>
          `;
        }
      }

      return `
        <div
          class="garden-slot-card${isBlooming ? ' is-blooming' : ''}${isFocused ? ' is-focused' : ''}${isEmpty ? ' is-empty' : ''}${isNightGlowing ? ' is-night-glow' : ''}"
          style="--species-accent: ${accentHex}"
          data-slot-id="${slotDef.id}"
        >
          <div class="garden-slot-head">
            <span class="garden-slot-label">${slotDef.label}${isFocused ? ' · 当前' : ''}</span>
            <span class="garden-stage-badge ${stageBadgeClass}">${stageBadgeText}</span>
          </div>
          ${bodyHtml}
          ${actionHtml}
        </div>
      `;
    }).join('');

    // 3. Bottom Mountain Spring Pond Catch Log Strip (5 compact badges)
    const pondBadgesHtml = POND_CATCHES.map((catchDef) => {
      const discovered = state.pondCaughtSpecies.includes(catchDef.id);
      const shortLabel = POND_CATCH_SHORT_NAMES[catchDef.id] ?? catchDef.name;
      const rarityLabel =
        catchDef.rarity === 'rare' ? '稀有' : catchDef.rarity === 'uncommon' ? '珍稀' : '常见';
      return `
        <div
          class="pond-catch-badge${discovered ? ' is-discovered' : ' is-locked'} rarity-${catchDef.rarity}"
          style="--catch-accent: ${catchDef.accentHex}"
          title="${
            discovered
              ? `${catchDef.icon} ${catchDef.name}（${rarityLabel}）— ${catchDef.description}`
              : `未钓获（${rarityLabel}）— 在后院山泉池塘抛竿垂钓即可点亮图鉴！`
          }"
        >
          <span class="pond-catch-icon">${catchDef.icon}</span>
          <span class="pond-catch-name">${discovered ? shortLabel : '？？？'}</span>
          <span class="pond-catch-check">${discovered ? '✓' : rarityLabel}</span>
        </div>
      `;
    }).join('');

    this.elGardenModalBody.innerHTML = `
      ${springCardHtml}

      <div class="garden-toolbar">
        <div class="garden-toolbar-left">
          <div class="garden-cozy-badge">🌸 后院盆栽常驻温馨度 +${summary.cozyBonus}</div>
          ${weatherTagHtml}
        </div>
        <div class="garden-toolbar-actions">
          <button
            id="btn-garden-water-all"
            type="button"
            class="px-btn px-btn-sm farm-btn-water"
            ${summary.dryCount === 0 ? 'disabled' : ''}
            title="一键为所有待照料的后院盆栽与花坛喷淋山泉水"
          >
            💧 一键全部浇水${summary.dryCount > 0 ? ` (${summary.dryCount})` : ''}
          </button>
          <button
            id="btn-garden-goto-pond"
            type="button"
            class="px-btn px-btn-sm garden-btn-pond${fishRemaining <= 0 ? ' is-limit' : ''}"
            title="${
              fishRemaining > 0
                ? `关闭面板前往后院山泉钓鱼台立即抛竿（今日剩余 ${fishRemaining}/${POND_DAILY_LIMIT} 次）`
                : `今日山泉池塘已钓满 ${POND_DAILY_LIMIT} 次，明日再来垂钓`
            }"
          >
            🎣 去池塘抛竿 (${fishRemaining}/${POND_DAILY_LIMIT})
          </button>
        </div>
      </div>

      <section class="garden-section">
        <div class="garden-section-head">
          <span class="garden-section-title">🌸 挑选庭院花木</span>
          <span class="garden-section-hint">${selectedSp.icon} ${selectedSp.name}：${selectedSp.description}</span>
        </div>
        <div class="garden-species-grid">${speciesHtml}</div>
      </section>

      <section class="garden-section">
        <div class="garden-section-head">
          <span class="garden-section-title">🪴 后院盆栽架与双石花坛（2×3 景观位）</span>
          <span class="garden-section-hint">盛放期间永久累加安全屋温馨度 · 剪枝花束换现金/建材且保留花桩可复花</span>
        </div>
        <div class="garden-slot-grid">${slotsHtml}</div>
      </section>

      <section class="pond-log-strip">
        <div class="pond-log-head">
          <span class="pond-log-title">🎣 山泉池塘渔获志</span>
          <div class="pond-log-stats">
            <span class="pond-stat-chip">累计渔获 ${state.pondTotalCatches} 次</span>
            <span class="pond-stat-chip${fishRemaining > 0 ? ' is-ready' : ''}">今日剩余 ${fishRemaining}/${POND_DAILY_LIMIT} 次</span>
            <span class="pond-stat-chip">图鉴 ${state.pondCaughtSpecies.length}/${POND_CATCHES.length}</span>
            ${
              spring.pondFishStock > 0
                ? `<span class="pond-stat-chip is-fish" title="鲜鱼库存可前往前院喂给护院阿柴触发刨土寻宝">🐟 鲜鱼库存 ×${spring.pondFishStock}</span>`
                : ''
            }
          </div>
        </div>
        <div class="pond-catch-list">${pondBadgesHtml}</div>
      </section>
    `;

    // Bind Mountain Spring Water-Cycle interactive buttons
    this.elGardenModalBody.querySelector('#btn-spring-maintain')?.addEventListener('click', () => {
      const res = gameStore.maintainSpringSluice();
      if (res.ok) {
        sfx.playWaterSluice(true);
        gameEvents.emit('spring-water-changed', { action: 'maintain' });
      } else {
        sfx.playBonk();
      }
      this.showToast(res.message);
    });

    this.elGardenModalBody.querySelector('#btn-spring-toggle')?.addEventListener('click', () => {
      const res = gameStore.toggleSpringSluice();
      if (res.ok) {
        sfx.playWaterSluice(res.open);
        gameEvents.emit('spring-water-changed', { action: 'toggle' });
      } else {
        sfx.playBonk();
      }
      this.showToast(res.message);
    });

    this.elGardenModalBody.querySelector('#btn-spring-drift')?.addEventListener('click', () => {
      const res = gameStore.claimPondDrift();
      if (res.ok) {
        sfx.playTreasureDiscover();
        gameEvents.emit('spring-water-changed', { action: 'drift' });
      } else {
        sfx.playBonk();
      }
      this.showToast(res.message);
    });

    // Bind Top Bar quick actions
    this.elGardenModalBody.querySelector('#btn-garden-water-all')?.addEventListener('click', () => {
      const res = gameStore.waterAllGardenSlots();
      if (res.ok) {
        sfx.playWaterSplash();
        gameEvents.emit('garden-changed', { action: 'water' });
      } else {
        sfx.playBonk();
      }
      this.showToast(res.msg);
    });

    this.elGardenModalBody.querySelector('#btn-garden-goto-pond')?.addEventListener('click', () => {
      this.closeGardenModal();
      const st = gameStore.getState();
      if (st.currentScene === 'SafeHouseScene') {
        if (
          st.safeHouseFloor !== 'ground' ||
          st.safeHouseZone !== 'yard' ||
          this.currentPlayerRoom !== 'back_yard'
        ) {
          gameEvents.emit('enter-safehouse-zone', { zone: 'yard', entry: 'back' });
        }
        if (this.activeCameraMode !== 'follow' || this.activeRoomFocus !== 'overview') {
          this.setActiveRoomPill('overview');
          gameEvents.emit('camera-mode', 'follow');
        }
        gameEvents.emit('trigger-pond-cast');
      }
    });

    // Bind 5-species selector strip
    this.elGardenModalBody
      .querySelectorAll<HTMLButtonElement>('.garden-species-card[data-species-id]')
      .forEach((btn, idx) => {
        btn.addEventListener('click', () => {
          const speciesId = btn.dataset.speciesId as GardenSpeciesId | undefined;
          if (!speciesId || !(speciesId in GARDEN_SPECIES_MAP)) return;
          if (this.selectedGardenSpeciesId === speciesId) return;
          this.selectedGardenSpeciesId = speciesId;
          sfx.playPop((idx + 1) % 8);
          this.renderGardenModal();
        });
      });

    // Bind 2×3 slot 1-click action buttons
    this.elGardenModalBody
      .querySelectorAll<HTMLButtonElement>('button[data-garden-act]')
      .forEach((btn) => {
        btn.addEventListener('click', () => {
          const act = btn.dataset.gardenAct;
          const slotId = btn.dataset.slotId;
          if (!act || !slotId) return;

          if (act === 'plant') {
            const res = gameStore.plantGardenSlot(slotId, this.selectedGardenSpeciesId);
            if (res.ok) {
              this.focusedGardenSlotId = slotId;
              sfx.playPlantSeed();
              gameEvents.emit('garden-changed', { slotId, action: 'plant' });
            } else {
              sfx.playBonk();
            }
            this.showToast(res.msg);
          } else if (act === 'water') {
            const res = gameStore.waterGardenSlot(slotId);
            if (res.ok) {
              this.focusedGardenSlotId = slotId;
              sfx.playWaterSplash();
              gameEvents.emit('garden-changed', { slotId, action: 'water' });
            } else {
              sfx.playBonk();
            }
            this.showToast(res.msg);
          } else if (act === 'bouquet') {
            const res = gameStore.harvestGardenBouquet(slotId);
            if (res.ok) {
              this.focusedGardenSlotId = slotId;
              sfx.playTrimFlower();
              gameEvents.emit('garden-changed', { slotId, action: 'bouquet' });
            } else {
              sfx.playBonk();
            }
            this.showToast(res.msg);
          }
        });
      });
  }

  private openResetConfirmModal(): void {
    this.elPhoneModal.classList.add('hidden');
    this.elCodexModal.classList.add('hidden');
    this.elWeatherModal.classList.add('hidden');
    this.elGearModal.classList.add('hidden');
    this.elFarmModal.classList.add('hidden');
    this.focusedFarmPlotId = null;
    this.elGardenModal.classList.add('hidden');
    this.focusedGardenSlotId = null;
    this.closeRoomEventModal();
    this.elResetConfirmModal.classList.remove('hidden');
    this.syncModalLockState();
  }

  private closeResetConfirmModal(): void {
    this.elResetConfirmModal.classList.add('hidden');
    this.syncModalLockState();
  }

  private executeGameReset(): void {
    this.elResetConfirmModal.classList.add('hidden');
    this.elPhoneModal.classList.add('hidden');
    this.elCodexModal.classList.add('hidden');
    this.elWeatherModal.classList.add('hidden');
    this.elGearModal.classList.add('hidden');
    this.elFarmModal.classList.add('hidden');
    this.focusedFarmPlotId = null;
    this.selectedCropId = 'lettuce';
    this.elGardenModal.classList.add('hidden');
    this.focusedGardenSlotId = null;
    this.selectedGardenSpeciesId = 'sakura_bonsai';
    this.fishingPhase = 'idle';
    this.updateFishingPromptPill('idle', 0, POND_DAILY_LIMIT);
    this.clearSceneTransitionUI();
    this.elDayBanner.classList.add('hidden');
    this.closeRoomEventModal();
    if (this.sniperMode) {
      this.setSniperModeUI(false);
      gameEvents.emit('sniper-mode-change', false);
    }
    if (this.decorMode) {
      gameEvents.emit('toggle-decor-mode', false);
    }
    this.selectedInspectorItemId = null;
    this.elInspectorItemActions.classList.add('hidden');
    this.resetInspectorHoverDetail();
    this.selectedDecorSlotId = null;
    this.slotAutoSelectedOnZoneSwitch = false;
    this.currentPlayerRoom = null;
    this.currentDistrictLocation = 'home_gate';
    this.activeDistrictFocus = 'overview';
    this.sweepComboCount = 0;
    this.sweepComboFever = false;
    this.sweepComboBonusText = '';
    this.lastSynergyKey = '';
    this.setActiveRoomPill('overview');
    this.syncModalLockState();
    gameStore.resetGame();
    this.elRoomNavBar.querySelectorAll('.has-clue').forEach((el) => {
      el.classList.remove('has-clue');
    });
    this.syncFloorAndZoneUI('ground', 'yard', true);
    this.renderSynergyStrip();
    this.showToast('↺ 已重置存档，重新开始末日前 3 天疯狂囤货！');
    gameEvents.emit('game-reset');
  }

  private renderWeatherModal(): void {
    const state = gameStore.getState();
    const survived = state.weather.survivedDisasters;
    const spring = gameStore.getSpringWaterStatus();
    const springWeatherStripHtml = `
      <div class="weather-spring-strip${spring.sluiceOpen ? ' is-active' : ''}">
        <span>💧 山泉活水大循环：${
          spring.sluiceOpen
            ? `B1 净水 <strong>+${spring.bonusWaterDays.toFixed(1)}天</strong> · 前院晨露自灌 ${spring.autoWaterPlots} 块${
                spring.maintainedToday ? ' · 满压运行中' : ''
              }`
            : '闸门已关闭（前往后院开启闸门可恢复 +2.0~3.5 天净水与晨露自灌）'
        }</span>
      </div>
    `;
    this.elWeatherSummary.textContent = `已通过满仓认证：${survived.length} / ${DISASTERS.length} 场天灾 · 天灾绝不破门毁物，只为检验囤货安全感！`;

    const activeId = state.weather.activeDisaster;
    const forecastId = state.weather.forecastDisaster;
    const targetId = activeId ?? forecastId;

    if (state.phase === 'pre' || !targetId) {
      const firstDef = DISASTER_MAP.blizzard;
      this.elWeatherCurrentCard.style.setProperty('--disaster-accent', '#5ca8d6');
      this.elWeatherCurrentCard.innerHTML = `
        <div class="weather-card-top">
          <div class="weather-card-title-col">
            <span class="weather-stage-tag">${state.phase === 'pre' ? '🌤️ 灾前黄金备灾期' : '🌧️ 末日平稳间歇日'}</span>
            <h3 class="weather-card-title">末日气象雷达待命中</h3>
          </div>
          <span class="readiness-badge ready">🛡️ 全屋安稳无忧</span>
        </div>
        <p class="weather-card-tip">
          末日降临（Day 1）起，安全屋将按序轮换迎来 5 场主题天灾（极寒暴雪 / 全城停电 / 市政断水 / 酸雨毒雾 / 红月尸潮）。
          每场天灾都会<strong>提前 1 天播报预警</strong>，且绝不摧毁货架物资！满仓达标过关即可赢取认证勋章与<strong>免费限定家居装饰</strong>。
        </p>
        ${springWeatherStripHtml}
        <div class="weather-card-footer">
          <div class="weather-reward-preview">
            ${this.renderThumbHtml(DECOR_THUMB_URLS[firstDef.rewardDecorId], DECORATION_MAP[firstDef.rewardDecorId]?.name ?? '', '🏆')}
            <div class="weather-reward-text">
              <span class="weather-reward-badge">首场预警预告：${firstDef.icon} ${firstDef.name}</span>
              <span class="weather-reward-sub">趁灾前多囤电力、肥牛火锅与饮用水，末日躺平更爽快！</span>
            </div>
          </div>
        </div>
      `;
    } else {
      const def = DISASTER_MAP[targetId];
      const isActive = activeId === targetId;
      const { ready, checks } = gameStore.evaluateDisasterReadiness(targetId);
      const shop = SHOP_MAP[def.recommendedShop];
      const rewardDecor = DECORATION_MAP[def.rewardDecorId];
      const alreadyOwned = state.unlockedDecorations.includes(def.rewardDecorId);

      this.elWeatherCurrentCard.style.setProperty('--disaster-accent', def.accentHex);

      const checksHtml = checks
        .map(
          (chk) => `
          <div class="readiness-row ${chk.ok ? 'is-ok' : 'is-warn'}">
            <span class="readiness-left">
              <span>${chk.ok ? '✅' : '⚠️'}</span>
              <span>${chk.label}</span>
            </span>
            <span class="readiness-detail">${chk.detail}</span>
          </div>
        `
        )
        .join('');

      this.elWeatherCurrentCard.innerHTML = `
        <div class="weather-card-top">
          <div class="weather-card-title-col">
            <span class="weather-stage-tag">${
              isActive
                ? `🚨 当前天灾进行中 · 剩余 ${state.weather.daysRemaining} 天`
                : '📡 明日天灾预警 · 提前 1 天备灾'
            }</span>
            <h3 class="weather-card-title">${def.icon} ${def.name}</h3>
          </div>
          <span class="readiness-badge ${ready ? 'ready' : 'warn'}">${
            ready ? '🛡️ 满仓就绪 · 稳如泰山' : '🛒 建议今日补货'
          }</span>
        </div>
        <p class="weather-card-tip">${isActive ? def.activeDesc : def.forecastTip}</p>
        <div class="weather-checks-list">${checksHtml}</div>
        ${springWeatherStripHtml}
        <div class="weather-card-footer">
          <div class="weather-reward-preview">
            ${this.renderThumbHtml(DECOR_THUMB_URLS[def.rewardDecorId], rewardDecor?.name ?? '', '🏆')}
            <div class="weather-reward-text">
              <span class="weather-reward-badge">认证勋章：${def.badgeTitle}</span>
              <span class="weather-reward-sub">${
                alreadyOwned
                  ? `限定家具【${rewardDecor?.name ?? ''}】已拥有 · 通关改赠稀有物资大礼包`
                  : `首通免费解锁限定家具：${rewardDecor?.name ?? ''}`
              }</span>
            </div>
          </div>
          <button id="btn-weather-goto-shop" type="button" class="px-btn px-btn-gold px-btn-sm">
            推荐前往：${shop.icon} ${shop.name}
          </button>
        </div>
      `;

      const gotoBtn = this.elWeatherCurrentCard.querySelector('#btn-weather-goto-shop') as HTMLButtonElement | null;
      gotoBtn?.addEventListener('click', () => {
        sfx.playOpenFridge();
        this.closeWeatherModal();
        if (gameStore.getState().currentScene === 'SafeHouseScene') {
          if (this.decorMode) {
            gameEvents.emit('toggle-decor-mode', false);
          }
          gameEvents.emit('travel-scene', 'DistrictScene');
          window.setTimeout(() => {
            gameEvents.emit('focus-district-shop', def.recommendedShop);
          }, 220);
        } else {
          gameEvents.emit('focus-district-shop', def.recommendedShop);
        }
        this.showToast(`🧭 已前往补货推荐门店【${shop.icon} ${shop.name}】！`);
      });
    }

    // Render 5 Disaster Survival Medals Wall
    this.elWeatherBadgesGrid.innerHTML = '';
    for (const d of DISASTERS) {
      const earned = survived.includes(d.id);
      const rewardName = DECORATION_MAP[d.rewardDecorId]?.name ?? '';
      const card = document.createElement('div');
      card.className = `medal-card ${earned ? 'earned' : 'pending'}`;
      card.style.setProperty('--disaster-accent', d.accentHex);
      card.title = `${d.icon} ${d.name} · ${d.badgeTitle}（首通奖励：${rewardName}）`;
      card.innerHTML = `
        <span class="medal-status">${earned ? '✓ 已认证' : '未经历'}</span>
        <div class="medal-icon">${d.icon}</div>
        <div class="medal-name">${earned ? d.badgeTitle : d.name}</div>
        <div class="medal-sub">${earned ? `${d.name} 圆满通关` : `奖：${rewardName}`}</div>
      `;
      this.elWeatherBadgesGrid.appendChild(card);
    }
  }

  private handleDayAdvanced(info: DayAdvancePayload): void {
    const state = gameStore.getState();

    // Play matching celebration / alert SFX
    if (info.settlement?.passed) {
      sfx.playDisasterVictory();
    } else if (info.activeDisaster || info.forecastDisaster) {
      sfx.playWeatherAlert();
    } else {
      sfx.playFullChime();
    }

    if (info.settlement) {
      gameEvents.emit('disaster-settled', info.settlement);
    }

    if (info.settlement) {
      const settledDef = DISASTER_MAP[info.settlement.disasterId];
      const tag = info.settlement.passed
        ? `🏆 满仓认证通关 · DAY ${info.day}`
        : `${settledDef.icon} 天灾过境结算 · DAY ${info.day}`;
      const nextForecastNote = info.forecastDisaster
        ? `📡 明日天灾预警：${DISASTER_MAP[info.forecastDisaster].icon} ${DISASTER_MAP[info.forecastDisaster].name}（推荐去【${SHOP_MAP[DISASTER_MAP[info.forecastDisaster].recommendedShop].name}】补货）`
        : '';
      const extraText = [
        info.settlement.passed ? `🎁 结算奖励：${info.settlement.rewardText}` : `🛡️ ${info.settlement.rewardText}`,
        nextForecastNote,
      ]
        .filter(Boolean)
        .join('\n');

      this.showDayBanner(
        tag,
        info.settlement.headline,
        info.settlement.summary,
        extraText,
        info.settlement.passed ? '#f6ca54' : settledDef.accentHex
      );

      if (info.settlement.passed) {
        this.showToast(
          info.settlement.newlyEarnedBadge
            ? `🏆 获得天灾满仓认证与免费家居奖励！${info.settlement.rewardText}`
            : `🏆 再次满仓度过【${settledDef.name}】！${info.settlement.rewardText}`
        );
      }
      return;
    }

    if (info.activeDisaster) {
      const def = DISASTER_MAP[info.activeDisaster];
      const isFirstDay = state.weather.daysRemaining >= def.durationDays;
      const tag = isFirstDay
        ? `${def.icon} 天灾降临 · DAY ${info.day}`
        : `${def.icon} ${def.shortName}持续 · DAY ${info.day}`;
      const { ready } = gameStore.evaluateDisasterReadiness(info.activeDisaster);
      const extra = ready
        ? `🛡️ 安全屋满仓就绪！点击顶部气象站查看应对状态，尽情享受末日宅家反差乐趣`
        : `🛒 建议前往【${SHOP_MAP[def.recommendedShop].icon} ${SHOP_MAP[def.recommendedShop].name}】补货达标，点击顶部气象站查看详情`;
      this.showDayBanner(tag, info.headline, info.description, extra, def.accentHex);
      return;
    }

    if (info.forecastDisaster) {
      const fDef = DISASTER_MAP[info.forecastDisaster];
      const shop = SHOP_MAP[fDef.recommendedShop];
      const tag = `📡 明日预警 · DAY ${info.day}`;
      const extra = `明日将迎来【${fDef.icon} ${fDef.name}】· 推荐今日前往【${shop.icon} ${shop.name}】备货`;
      this.showDayBanner(tag, info.headline, info.description, extra, fDef.accentHex);
      return;
    }

    this.showDayBanner(
      info.day < 0 ? `DAY ${info.day} · 倒计时` : `DAY ${info.day} · 末日生存`,
      info.headline,
      info.description
    );
  }

  private openRoomEventModal(source: RoomEventSource): void {
    this.activeRoomEventSource = source;
    this.elPhoneModal.classList.add('hidden');
    this.elCodexModal.classList.add('hidden');
    this.elWeatherModal.classList.add('hidden');
    this.elGearModal.classList.add('hidden');
    this.elFarmModal.classList.add('hidden');
    this.focusedFarmPlotId = null;
    this.elGardenModal.classList.add('hidden');
    this.focusedGardenSlotId = null;
    this.elResetConfirmModal.classList.add('hidden');

    const state = gameStore.getState();
    const isApoc = state.phase === 'apocalypse';
    const activeDisaster = state.weather.activeDisaster;
    const forecastDisaster = state.weather.forecastDisaster;
    const hasWater =
      gameStore.getTotalItemCount('water_case') > 0 || gameStore.getTotalItemCount('water_jug') > 0;
    const isDroughtWaterDeal = activeDisaster === 'drought' && hasWater;

    this.elBtnRoomEventBarter.classList.toggle('drought-deal', isDroughtWaterDeal);

    if (source === 'peephole') {
      this.elRoomEventBox.className = 'pixel-modal room-event-modal-box event-peephole';
      this.elRoomEventVisual.className = 'room-event-visual visual-peephole';
      this.elRoomEventEmoji.textContent = '👁️';
      this.elRoomEventTitle.textContent = '防盗门猫眼监控';
      this.elRoomEventSubtitle.textContent = '三级防弹猫眼 · 隔门观察山顶装甲门外访客动静';
      this.elRoomEventTag.textContent = 'PEEP-CAM · LIVE';
      this.elRoomEventStatus.textContent =
        activeDisaster === 'blood_moon'
          ? '红月尸潮警戒 · 装甲门稳固'
          : activeDisaster === 'drought'
            ? '断水期 · 山门外高价求水'
            : activeDisaster === 'blizzard'
              ? '暴雪山道警戒 · 装甲门稳固'
              : isApoc
                ? '山顶堡垒外警戒中'
                : '装甲正门已反锁';
      this.elRoomEventSceneIcon.textContent = '🚪';
      this.elRoomEventNarrative.textContent = isDroughtWaterDeal
        ? '全城断水一水难求！透过山顶堡垒防弹猫眼，你看到沿盘山道登门的山下商客拎着太阳能组件、装潢建材包和消炎药站在装甲门外，急切地想高溢价换你 1 份矿泉水！'
        : isApoc
          ? '山顶装甲门外传来急促叩门声！透过防弹猫眼望去，高压电网门外站着披着防风斗篷的登山访客——既有人想隔门白嫖蹭吃喝，也有靠谱商客亮出了随身携带的储能电池、复古卡带与消炎药！'
          : '“笃笃笃——”透过三级防盗装甲门猫眼，你看到几位沿盘山道慕名而来的山下访客提着大包小包站在山顶堡垒大门外，小声询问能否白借点口粮，或者拿手里的储能电池与医药包和你等价置换。';
      this.elBtnRoomEventRefuse.textContent = '🧊 隔门高冷拒绝白嫖（心情 +6%）';
      this.elBtnRoomEventBarter.textContent = isDroughtWaterDeal
        ? '💧 断水高溢价易物（1份矿泉水 换 太阳能板+建材包+消炎药！）'
        : '🤝 山顶访客以物易物（2份泡面/可乐/卷纸 换 储能电池+卡带+消炎药）';
      this.elBtnRoomEventClue.classList.add('hidden');
    } else {
      this.elRoomEventBox.className = 'pixel-modal room-event-modal-box event-radio';
      this.elRoomEventVisual.className = 'room-event-visual visual-radio';
      this.elRoomEventEmoji.textContent = '📻';
      this.elRoomEventTitle.textContent = '复古短波末日电台';
      this.elRoomEventSubtitle.textContent = 'SW 7.2MHz · 避难所加密短波与紧急气象频道';
      this.elRoomEventTag.textContent = activeDisaster
        ? 'EMERGENCY · WEATHER ALERT'
        : forecastDisaster
          ? 'FORECAST · WEATHER CHANNEL'
          : 'SHORTWAVE · SIGNAL 98%';
      this.elRoomEventStatus.textContent = activeDisaster
        ? `${DISASTER_MAP[activeDisaster].icon} ${DISASTER_MAP[activeDisaster].shortName}应急广播中`
        : forecastDisaster
          ? `📡 明日预警：${DISASTER_MAP[forecastDisaster].shortName}`
          : isApoc
            ? '末日应急广播中'
            : '怀旧音乐频道在线';
      this.elRoomEventSceneIcon.textContent = '📡';

      if (activeDisaster) {
        const d = DISASTER_MAP[activeDisaster];
        this.elRoomEventNarrative.textContent = isDroughtWaterDeal
          ? `【📡 紧急气象广播】${d.icon} ${d.name}持续中（剩余 ${state.weather.daysRemaining} 天）：全城供水枯竭！短波商队正在高价收购饮用水，1 份矿泉水即可直换太阳能板 + 建材包 + 消炎药！`
          : `【📡 紧急气象广播】${d.icon} ${d.name}持续中（剩余 ${state.weather.daysRemaining} 天）：${d.activeDesc} 频道内同时有舒缓老歌与商队以物易物呼叫。`;
      } else if (forecastDisaster) {
        const f = DISASTER_MAP[forecastDisaster];
        this.elRoomEventNarrative.textContent = `【📡 紧急气象预警】${f.forecastHeadline} ${f.forecastTip} 顺便还可收听舒缓老歌或与附近商队以物易物！`;
      } else {
        this.elRoomEventNarrative.textContent = isApoc
          ? '窗外狂风骤雨，复古电台亮起温暖的翠绿荧光。频道里一边循环着舒缓老歌安抚人心，一边传来靠谱商队的交易呼叫：可用泡面、可乐或卷纸置换高阶能源与药品！'
          : '拧动短波收音机调谐旋钮，微弱电流声后传出治愈的怀旧金曲与社区囤货互助电台——附近商队正在用稀缺储能电池、卡带和消炎药换取日常紧俏物资。';
      }

      this.elBtnRoomEventRefuse.textContent = '🎵 收听末日舒缓老歌（心情 +6%）';
      this.elBtnRoomEventBarter.textContent = isDroughtWaterDeal
        ? '💧 断水高溢价易物（1份矿泉水 换 太阳能板+建材包+消炎药！）'
        : '📡 电台商队以物易物（2份泡面/可乐/卷纸 换 储能电池+卡带+消炎药）';
      this.syncRoomEventRadioClueButton();
    }

    sfx.playOpenFridge();
    this.elRoomEventModal.classList.remove('hidden');
    this.syncModalLockState();
  }

  private syncRoomEventRadioClueButton(): void {
    if (this.activeRoomEventSource !== 'radio') {
      this.elBtnRoomEventClue.classList.add('hidden');
      return;
    }
    const state = gameStore.getState();
    const activeClues = gameStore.getActiveTreasureClues();
    const scannedToday = Boolean(state.radioClueScannedToday);

    this.elBtnRoomEventClue.classList.remove('hidden');
    this.elBtnRoomEventClue.disabled = scannedToday;
    this.elBtnRoomEventClue.classList.toggle('is-scanned', scannedToday);

    if (scannedToday) {
      this.elBtnRoomEventClue.textContent = '📡 破译加密空投频段（今日已破译 · 明日刷新）';
      this.elBtnRoomEventClue.title = '今日短波加密空投频段已破译，明日换日后可再次解码山下秘宝线索';
    } else if (activeClues.length >= 3) {
      this.elBtnRoomEventClue.textContent = `📡 破译加密空投频段（当前活跃线索已达 ${activeClues.length}/3）`;
      this.elBtnRoomEventClue.title = '当前活跃的山下秘宝线索已满 3 处，请先下山商业街领取后再继续破译';
    } else {
      this.elBtnRoomEventClue.textContent = '📡 破译加密空投频段（解锁山下秘宝线索）';
      this.elBtnRoomEventClue.title = '破译避难所加密短波空投坐标，解锁 1 处山下十字商业街金色秘宝线索（每日 1 次 · +3% 心情）';
    }
  }

  private handleRadioClueScan(): void {
    if (this.activeRoomEventSource !== 'radio') return;
    const res = gameStore.scanRadioForClue();
    if (res.ok && res.def) {
      sfx.playTreasureDiscover();
      gameEvents.emit('clue-discovered', {
        stashId: res.def.id,
        source: 'radio',
        title: res.def.title,
        hint: res.def.hint,
      });
      this.syncRoomEventRadioClueButton();
    } else if (res.ok) {
      sfx.playTreasureDiscover();
      this.showToast(res.message);
      this.syncRoomEventRadioClueButton();
    } else {
      sfx.playBonk();
      this.showToast(res.message);
      this.syncRoomEventRadioClueButton();
    }
  }

  private closeRoomEventModal(): void {
    this.activeRoomEventSource = null;
    this.elRoomEventModal.classList.add('hidden');
    this.syncModalLockState();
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
    const farmSum = gameStore.getFarmSummary();
    const gardenSum = gameStore.getGardenSummary();
    const spring = gameStore.getSpringWaterStatus();
    const cw = gameStore.getCablewayStatus();
    const activeClues = gameStore.getActiveTreasureClues();
    const estateFeast = gameStore.getEstatePantryStatus();
    const rooftop = gameStore.getRooftopStatus();
    const equippedRifle = SNIPER_RIFLE_MAP[rooftop.sniperRifleId] ?? SNIPER_RIFLES[0];
    const inHome = state.currentScene === 'SafeHouseScene';
    const outdoorSlots = DECOR_SLOTS.filter((s) => Boolean(s.outdoor));
    const outdoorPlaced = outdoorSlots.filter((s) => Boolean(state.placedDecorations[s.id])).length;

    this.elCodexSummary.textContent = `已解锁 ${metrics.discoveredCount} / ${metrics.totalItemsCount} 种物资 · 当前安全屋总囤货 ${metrics.totalStoredUnits} 件 · 预计可躺平 ${metrics.comfortableDays.toFixed(1)} 天`;

    this.elCodexGrid.innerHTML = '';

    const estateBanner = document.createElement('section');
    estateBanner.className = 'codex-estate-banner';
    estateBanner.setAttribute('aria-label', '山顶庄园庭院进度总览');

    const canopyText = state.farmCanopyClosed ? '防雨棚已开' : '防雨棚收起';
    const dogStatusText = `${state.dogPettedToday ? '已摸头' : '待摸头'} · ${state.dogFedToday ? '已喂食' : '未喂食'}`;
    const dogMetaText = state.dogFedToday ? '🛡️ 今夜门损减半' : '喂食激活护门减伤';
    const outdoorMetaText =
      outdoorPlaced >= outdoorSlots.length
        ? '✨ 前后院全部摆满'
        : outdoorPlaced > 0
          ? '前院·后院装扮中'
          : '按 B 布置庭院家具';
    const hasDriftReady = Boolean(spring.driftKind && !spring.driftClaimedToday);
    const springValText = spring.sluiceOpen
      ? `净水 +${spring.bonusWaterDays.toFixed(1)}天${spring.maintainedToday ? '·满压' : ''}`
      : '闸门已关闭';
    const springMetaText = hasDriftReady
      ? `漂流宝物待捞 · 线索 ${spring.discoveredClueNotes.length}条`
      : `线索 ${spring.discoveredClueNotes.length}条 · 自灌${spring.autoWaterPlots}块`;
    const pollinationPillHtml =
      spring.pollinatedGreenhouseBonus > 0
        ? `<div
            class="codex-estate-pill is-active"
            style="--estate-accent: #e07aa0"
            title="后院盛放盆栽 ≥3 处，山风携粉授粉使 2F 阳光水培温室每次采摘额外 +${spring.pollinatedGreenhouseBonus} 份鲜蔬鲜果！"
          >
            <span class="codex-estate-pill-label">🌸 盆栽授粉</span>
            <span class="codex-estate-pill-val">温室收获 +${spring.pollinatedGreenhouseBonus}</span>
            <span class="codex-estate-pill-meta">2F 温室山风授粉中</span>
          </div>`
        : '';

    const powerBoostBadgeHtml = cw.powerBoostActive
      ? `<span class="codex-m2-tag is-power" title="B1 电力储备 ≥8 天，索道速运仓已自动扩容至 9 箱！">⚡ B1电力扩容9箱</span>`
      : '';
    const cablewayDescText =
      cw.boxesCount > 0
        ? inHome
          ? '已送达山顶前院索道卸货台，可一键自动分拣入库！'
          : '已送达山顶前院卸货台 · 返回安全屋即可一键收货入库'
        : cw.powerBoostActive
          ? '山下 NW 索道装货台装车直运山顶（已激活 B1 电力 9 箱扩容）'
          : '山下 NW 索道装货台装车直运山顶（B1 电力 ≥8 天自动扩容至 9 箱）';
    const cablewayUnboxBtnHtml =
      cw.boxesCount > 0 && inHome
        ? `<button id="btn-codex-unbox-cableway" type="button" class="px-btn px-btn-gold px-btn-sm codex-unbox-btn">📦 一键收货入库</button>`
        : '';

    const { pantry, uniqueTypes, buff: feastBuff } = estateFeast;
    const feastStripClass = feastBuff?.active ? ' is-buff' : uniqueTypes >= 2 ? ' is-ready' : '';
    const feastStatusBadge = feastBuff?.active
      ? `🌟 ${feastBuff.label}（至 Day ${feastBuff.expiresAfterDay}）`
      : uniqueTypes >= 3
        ? '🌟 3/3 齐备 · 1F火锅可开山珍全席!'
        : uniqueTypes === 2
          ? '🍲 2/3 可开农家火锅（缺1类满席）'
          : `已集 ${uniqueTypes}/3 类 · 2类起激活远征Buff`;
    const feastGoBtnHtml =
      inHome && uniqueTypes >= 2 && !feastBuff?.active
        ? `<button id="btn-codex-goto-hotpot" type="button" class="px-btn px-btn-gold px-btn-sm codex-feast-go-btn">🔥 去1F火锅开席</button>`
        : '';

    const rifleShortName =
      equippedRifle.name.replace(/^[^\u4e00-\u9fa5A-Za-z0-9]+/, '').trim() || equippedRifle.name;
    const rooftopGoBtnHtml = inHome
      ? `<button id="btn-codex-goto-rooftop" type="button" class="px-btn px-btn-sm codex-rooftop-go-btn">🏔️ 上天台</button>`
      : '';
    const rooftopStripHtml = `
      <div class="codex-rooftop-strip" title="山顶露天战术天台总览：太阳能光伏发电 · 高空雨水收集塔 · 玻璃盆栽室 · 西侧狙击阵地">
        <div class="codex-rooftop-left">
          <span class="codex-rooftop-title">🏔️ 露天战术天台</span>
          <div class="codex-rooftop-chips">
            <span class="codex-rooftop-chip${rooftop.solarSnowBlocked ? ' is-warn' : rooftop.solarCleanedToday ? ' is-highlight' : ''}">
              ☀️ 光伏 +${rooftop.solarBonusPowerDays.toFixed(1)}天${rooftop.solarSnowBlocked ? ' (积雪)' : ''}
            </span>
            <span class="codex-rooftop-chip${rooftop.rainBufferJugs > 0 ? ' is-highlight' : ''}">
              🌧️ 雨水 ${rooftop.rainBufferJugs}桶 · ${rooftop.rainCoverClosed ? '防酸雨盖已闭' : '集水开启'}
            </span>
            <span class="codex-rooftop-chip${rooftop.conservatoryReadyCount > 0 ? ' is-highlight' : ''}">
              🪴 盆栽 ${rooftop.conservatoryReadyCount}熟 (+${rooftop.conservatoryCozyBonus}温馨)
            </span>
            <span class="codex-rooftop-chip">
              🎯 ${this.escapeHtml(rifleShortName)} · 击杀 ${rooftop.totalSnipeKills} (爆头 ${rooftop.totalHeadshots})
            </span>
          </div>
        </div>
        ${rooftopGoBtnHtml}
      </div>
    `;

    const clueListHtml =
      activeClues.length > 0
        ? `<ul class="codex-clue-list">${activeClues
            .map(({ def }) => {
              const locLabel = this.getDistrictLocationDisplayName(def.shopId ?? def.locationId, true);
              return `<li class="codex-clue-item" title="${this.escapeAttr(`${locLabel} · ${def.title}：${def.hint}`)}">
                <span class="codex-clue-loc">${this.escapeHtml(locLabel)}</span>
                <span class="codex-clue-body"><strong>${this.escapeHtml(def.title)}</strong> · ${this.escapeHtml(def.hint)}</span>
              </li>`;
            })
            .join('')}</ul>`
        : `<div class="codex-m2-empty">暂无活跃线索 · 可通过后院漂流瓶、前院哨塔/2F望远镜、1F短波电台或喂阿柴鲜鱼破译解锁！</div>`;

    estateBanner.innerHTML = `
      <div class="codex-estate-head">
        <span class="codex-estate-title">🏡 山顶庄园庭院进度</span>
        <span class="codex-estate-note">菜地自给 · 柴犬护门 · 山泉活水 · 索道速运 · 山下秘宝</span>
      </div>
      <div class="codex-estate-pills">
        <div
          class="codex-estate-pill${farmSum.ripeCount > 0 || state.farmCanopyClosed ? ' is-active' : ''}"
          style="--estate-accent: #56b882"
          title="前院露天菜地：已种 ${farmSum.plantedCount}/${FARM_PLOT_DEFS.length} 块，成熟 ${farmSum.ripeCount} 块，${canopyText}"
        >
          <span class="codex-estate-pill-label">🌻 前院菜地</span>
          <span class="codex-estate-pill-val">已种 ${farmSum.plantedCount}/${FARM_PLOT_DEFS.length} · ${farmSum.ripeCount}熟</span>
          <span class="codex-estate-pill-meta">${canopyText}</span>
        </div>
        <div
          class="codex-estate-pill${state.dogFedToday ? ' is-active' : ''}"
          style="--estate-accent: #e6b340"
          title="护院柴犬「${GUARD_DOG_INFO.name}」：${dogStatusText}（${dogMetaText}）"
        >
          <span class="codex-estate-pill-label">🐕 护院阿柴</span>
          <span class="codex-estate-pill-val">${dogStatusText}</span>
          <span class="codex-estate-pill-meta">${dogMetaText}</span>
        </div>
        <div
          class="codex-estate-pill${spring.sluiceOpen ? ' is-active' : ''}"
          style="--estate-accent: #42a8b8"
          title="山泉活水大循环：${springValText}，前院每日自动晨露灌溉 ${spring.autoWaterPlots} 块，已收集山谷探索线索 ${spring.discoveredClueNotes.length} 条"
        >
          <span class="codex-estate-pill-label">💧 山泉活水</span>
          <span class="codex-estate-pill-val">${springValText}</span>
          <span class="codex-estate-pill-meta">${springMetaText}</span>
        </div>
        <div
          class="codex-estate-pill${state.pondCaughtSpecies.length > 0 ? ' is-active' : ''}"
          style="--estate-accent: #5baad6"
          title="后院山泉池塘：已集齐 ${state.pondCaughtSpecies.length}/${POND_CATCHES.length} 种渔获图鉴，累计钓获 ${state.pondTotalCatches} 尾"
        >
          <span class="codex-estate-pill-label">🎣 山泉池塘</span>
          <span class="codex-estate-pill-val">物种 ${state.pondCaughtSpecies.length}/${POND_CATCHES.length}</span>
          <span class="codex-estate-pill-meta">累计 ${state.pondTotalCatches} 尾</span>
        </div>
        <div
          class="codex-estate-pill${gardenSum.bloomingCount > 0 ? ' is-active' : ''}"
          style="--estate-accent: #e07aa0"
          title="后院园林盆栽：盛放 ${gardenSum.bloomingCount}/${GARDEN_SLOT_DEFS.length} 处，提供常驻 +${gardenSum.cozyBonus} 温馨度"
        >
          <span class="codex-estate-pill-label">🌸 园林盆栽</span>
          <span class="codex-estate-pill-val">盛放 ${gardenSum.bloomingCount}/${GARDEN_SLOT_DEFS.length}</span>
          <span class="codex-estate-pill-meta">常驻 +${gardenSum.cozyBonus} 温馨度</span>
        </div>
        ${pollinationPillHtml}
        <div
          class="codex-estate-pill${outdoorPlaced > 0 ? ' is-active' : ''}"
          style="--estate-accent: #53b896"
          title="山顶前后院户外装潢：已摆放 ${outdoorPlaced}/${outdoorSlots.length} 处庭院家具与摆件"
        >
          <span class="codex-estate-pill-label">🛋️ 庭院装潢</span>
          <span class="codex-estate-pill-val">已摆 ${outdoorPlaced}/${outdoorSlots.length}</span>
          <span class="codex-estate-pill-meta">${outdoorMetaText}</span>
        </div>
      </div>
      <div
        class="codex-feast-strip${feastStripClass}"
        title="收获前院菜地、2F阳光温室与后院山泉鲜鱼自动存入庄园自产食材库；集齐 2 类在 1F 火锅开农家火锅，集齐 3 类开山珍全席盛宴激活强力远征 Buff！"
      >
        <span class="codex-feast-pantry">🍲 自产食材: 菜地 ${pantry.yardVeggies} / 温室 ${pantry.greenhouseFresh} / 山泉鱼 ${pantry.pondFish}</span>
        <div class="codex-feast-right">
          <span class="codex-feast-status">${feastStatusBadge}</span>
          ${feastGoBtnHtml}
        </div>
      </div>
      ${rooftopStripHtml}
      <div class="codex-m2-grid">
        <div class="codex-m2-card codex-cableway-card${cw.boxesCount > 0 || cw.powerBoostActive ? ' is-active' : ''}">
          <div class="codex-m2-head">
            <span class="codex-m2-title">🚡 索道速运仓</span>
            <div class="codex-m2-badges">
              <span class="codex-m2-count${cw.boxesCount > 0 ? ' is-loaded' : ''}">${cw.boxesCount}/${cw.maxBoxes} 箱 (${cw.totalItems}件)</span>
              ${powerBoostBadgeHtml}
            </div>
          </div>
          <div class="codex-m2-footer">
            <span class="codex-m2-desc">${cablewayDescText}</span>
            ${cablewayUnboxBtnHtml}
          </div>
        </div>
        <div class="codex-m2-card codex-clues-card${activeClues.length > 0 ? ' is-active' : ''}">
          <div class="codex-m2-head">
            <span class="codex-m2-title">🗺️ 山下秘宝线索</span>
            <span class="codex-m2-count${activeClues.length > 0 ? ' is-clues' : ''}">活跃 ${cw.activeCluesCount} / 累计找到 ${cw.claimedCluesTotal}</span>
          </div>
          ${clueListHtml}
        </div>
      </div>
    `;

    estateBanner.querySelector('#btn-codex-goto-hotpot')?.addEventListener('click', () => {
      sfx.playPop(4);
      this.closeCodexModal();
      gameEvents.emit('focus-hilltop-target', 'hotpot');
    });

    estateBanner.querySelector('#btn-codex-goto-rooftop')?.addEventListener('click', () => {
      sfx.playElevatorHum();
      this.closeCodexModal();
      gameEvents.emit('enter-safehouse-zone', { zone: 'rooftop', entry: 'front' });
    });

    estateBanner.querySelector('#btn-codex-unbox-cableway')?.addEventListener('click', () => {
      const res = gameStore.unboxCablewayCargo();
      if (res.ok && (res.moved > 0 || res.overflow > 0)) {
        sfx.playUnbox();
        if (res.moved > 0) {
          sfx.playPop(4);
        }
        gameEvents.emit('cableway-unboxed', { moved: res.moved, overflow: res.overflow });
      } else {
        sfx.playBonk();
        this.showToast(res.message);
      }
    });

    this.elCodexGrid.appendChild(estateBanner);

    for (const item of ITEMS) {
      const unlocked = state.discovered.includes(item.id);
      const owned = gameStore.getTotalItemCount(item.id);
      const card = document.createElement('div');
      card.className = `codex-card ${unlocked ? 'unlocked' : 'locked'}`;
      card.innerHTML = `
        ${this.renderThumbHtml(ITEM_THUMB_URLS[item.id], item.name, unlocked ? CATEGORY_FALLBACK_ICONS[item.category] : '❓')}
        <div class="codex-name">${unlocked ? item.name : '？？？'}</div>
        <div class="codex-meta">${CATEGORY_LABELS[item.category]} · 当前 ×${owned}</div>
      `;
      this.elCodexGrid.appendChild(card);
    }
  }

  private removeToastEntry(entry: ActiveToast): void {
    if (entry.hideTimer !== null) {
      window.clearTimeout(entry.hideTimer);
      entry.hideTimer = null;
    }
    if (entry.removeTimer !== null) {
      window.clearTimeout(entry.removeTimer);
      entry.removeTimer = null;
    }
    entry.el.remove();
    const idx = this.activeToasts.indexOf(entry);
    if (idx >= 0) {
      this.activeToasts.splice(idx, 1);
    }
  }

  private scheduleToastDismiss(entry: ActiveToast): void {
    if (entry.hideTimer !== null) {
      window.clearTimeout(entry.hideTimer);
      entry.hideTimer = null;
    }
    if (entry.removeTimer !== null) {
      window.clearTimeout(entry.removeTimer);
      entry.removeTimer = null;
    }
    entry.el.style.transition = '';
    entry.el.style.opacity = '1';
    entry.hideTimer = window.setTimeout(() => {
      entry.hideTimer = null;
      entry.el.style.transition = 'opacity 0.25s ease';
      entry.el.style.opacity = '0';
      entry.removeTimer = window.setTimeout(() => {
        this.removeToastEntry(entry);
      }, 260);
    }, TOAST_DURATION_MS);
  }

  private showToast(msg: string): void {
    const existing = this.activeToasts.find((t) => t.msg === msg);
    if (existing) {
      existing.count += 1;
      existing.countEl.textContent = `×${existing.count}`;
      existing.countEl.classList.remove('hidden');
      existing.el.classList.remove('toast-bump');
      void existing.el.offsetWidth;
      existing.el.classList.add('toast-bump');
      this.scheduleToastDismiss(existing);
      return;
    }

    while (this.activeToasts.length >= MAX_TOASTS) {
      this.removeToastEntry(this.activeToasts[0]);
    }

    const el = document.createElement('div');
    el.className = 'toast-item';
    const textEl = document.createElement('span');
    textEl.className = 'toast-text';
    textEl.textContent = msg;
    const countEl = document.createElement('span');
    countEl.className = 'toast-count hidden';
    el.append(textEl, countEl);
    this.elToastStack.appendChild(el);

    const entry: ActiveToast = {
      msg,
      count: 1,
      el,
      textEl,
      countEl,
      hideTimer: null,
      removeTimer: null,
    };
    this.activeToasts.push(entry);
    this.scheduleToastDismiss(entry);
  }

  private closeDayBanner(): void {
    if (this.elDayBanner.classList.contains('hidden')) return;
    this.elDayBanner.classList.add('hidden');
    this.syncModalLockState();
  }

  private showDayBanner(
    tag: string,
    title: string,
    desc: string,
    extra?: string,
    accentHex = '#f6ca54'
  ): void {
    this.elPhoneModal.classList.add('hidden');
    this.elCodexModal.classList.add('hidden');
    this.elWeatherModal.classList.add('hidden');
    this.elGearModal.classList.add('hidden');
    this.elFarmModal.classList.add('hidden');
    this.focusedFarmPlotId = null;
    this.elGardenModal.classList.add('hidden');
    this.focusedGardenSlotId = null;
    this.elResetConfirmModal.classList.add('hidden');
    this.activeRoomEventSource = null;
    this.elRoomEventModal.classList.add('hidden');

    this.elDayBannerCard.style.setProperty('--banner-accent', accentHex);
    this.elDayBannerTag.textContent = tag;
    this.elDayBannerTitle.textContent = title;
    this.elDayBannerDesc.textContent = desc;
    if (extra) {
      this.elDayBannerExtra.textContent = extra;
      this.elDayBannerExtra.classList.remove('hidden');
    } else {
      this.elDayBannerExtra.textContent = '';
      this.elDayBannerExtra.classList.add('hidden');
    }
    this.elDayBanner.classList.remove('hidden');
    this.syncModalLockState();
  }

  // ==================== Nintendo Matte-Tactical Rooftop Sniper Scope HUD ====================

  private syncSniperHudFromStore(): void {
    const rooftop = gameStore.getRooftopStatus();
    const rifle = SNIPER_RIFLE_MAP[rooftop.sniperRifleId] ?? SNIPER_RIFLES[0];
    this.elSniperRifleName.textContent = rifle.name;
    this.elSniperKills.textContent = `🏆 击杀 ${rooftop.totalSnipeKills} (爆头 ${rooftop.totalHeadshots})`;
    this.elSniperAmmoReadout.textContent = `弹匣 ${rooftop.sniperMag}/${rooftop.sniperMagMax} · 备弹 ${rooftop.sniperReserveAmmo}`;
    this.elSniperAmmoPill.classList.toggle('is-empty', rooftop.sniperMag <= 0);
    this.elBtnSniperReload.disabled =
      rooftop.sniperMag >= rooftop.sniperMagMax || rooftop.sniperReserveAmmo <= 0;
  }

  private setSniperModeUI(active: boolean): void {
    if (active) {
      // Close any open drawers/modals so the optical scope has a clean viewport
      if (this.activeContainerId) {
        this.closeInspector();
      }
      if (this.decorMode) {
        gameEvents.emit('toggle-decor-mode', false);
      }
      this.elPhoneModal.classList.add('hidden');
      this.elCodexModal.classList.add('hidden');
      this.elWeatherModal.classList.add('hidden');
      this.elGearModal.classList.add('hidden');
      this.elFarmModal.classList.add('hidden');
      this.elGardenModal.classList.add('hidden');
      this.elResetConfirmModal.classList.add('hidden');
      this.closeRoomEventModal();
      this.syncModalLockState();

      this.sniperMode = true;
      document.body.classList.add('is-sniper-mode');
      this.elSniperHud.classList.remove('hidden', 'is-zoom-high', 'is-breath-held');
      this.elSniperReticle.classList.remove('is-over-controls');
      this.elSniperReticle.style.transform = `translate3d(${this.lastPointerX}px, ${this.lastPointerY}px, 0)`;
      this.elSniperZoomBadge.textContent = '1.8×';
      this.elSniperBreathBadge.classList.add('hidden');
      this.elSniperReloadTag.classList.add('hidden');
      this.elSniperAmmoPill.classList.remove('is-reloading');
      this.syncSniperHudFromStore();
    } else {
      this.sniperMode = false;
      document.body.classList.remove('is-sniper-mode');
      this.elSniperHud.classList.add('hidden');
      this.elSniperHud.classList.remove('is-zoom-high', 'is-breath-held');
      this.elSniperReticle.classList.remove('is-over-controls');
      this.elSniperHitMarker.classList.remove('hit-body', 'hit-head', 'hit-kill');
      if (this.sniperHitTimer !== null) {
        window.clearTimeout(this.sniperHitTimer);
        this.sniperHitTimer = null;
      }
    }
  }

  private renderSniperHudState(payload: {
    active: boolean;
    zoomLevel: 1 | 2;
    rifleName: string;
    mag: number;
    magMax: number;
    reserve: number;
    reloading: boolean;
    breathHeld: boolean;
    aliveZombies: number;
    aliveRaiders: number;
    totalKills: number;
    totalHeadshots: number;
    hitMarker?: 'body' | 'head' | 'kill' | null;
  }): void {
    if (payload.active !== this.sniperMode) {
      this.setSniperModeUI(payload.active);
    }
    if (!payload.active) return;

    this.elSniperRifleName.textContent = payload.rifleName;
    const isHighZoom = payload.zoomLevel === 2;
    this.elSniperZoomBadge.textContent = isHighZoom ? '3.2×' : '1.8×';
    this.elSniperHud.classList.toggle('is-zoom-high', isHighZoom);
    this.elSniperHud.classList.toggle('is-breath-held', payload.breathHeld);
    this.elSniperBreathBadge.classList.toggle('hidden', !payload.breathHeld);

    this.elSniperThreats.textContent = `🧟 丧尸 ${payload.aliveZombies} · 🏴 入侵者 ${payload.aliveRaiders}`;
    this.elSniperKills.textContent = `🏆 击杀 ${payload.totalKills} (爆头 ${payload.totalHeadshots})`;

    this.elSniperAmmoReadout.textContent = `弹匣 ${payload.mag}/${payload.magMax} · 备弹 ${payload.reserve}`;
    this.elSniperAmmoPill.classList.toggle('is-empty', !payload.reloading && payload.mag <= 0);
    this.elSniperAmmoPill.classList.toggle('is-reloading', payload.reloading);
    this.elSniperReloadTag.classList.toggle('hidden', !payload.reloading);
    this.elBtnSniperReload.disabled =
      payload.reloading || payload.mag >= payload.magMax || payload.reserve <= 0;

    if (payload.hitMarker) {
      this.triggerSniperHitMarker(payload.hitMarker);
    }
  }

  private triggerSniperHitMarker(kind: 'body' | 'head' | 'kill'): void {
    if (this.sniperHitTimer !== null) {
      window.clearTimeout(this.sniperHitTimer);
      this.sniperHitTimer = null;
    }
    this.elSniperHitMarker.classList.remove('hit-body', 'hit-head', 'hit-kill');
    // Force reflow so rapid consecutive hits restart the crisp marker pop cleanly
    void this.elSniperHitMarker.getBoundingClientRect();
    const cls = kind === 'head' ? 'hit-head' : kind === 'kill' ? 'hit-kill' : 'hit-body';
    this.elSniperHitMarker.classList.add(cls);
    this.sniperHitTimer = window.setTimeout(() => {
      this.sniperHitTimer = null;
      this.elSniperHitMarker.classList.remove('hit-body', 'hit-head', 'hit-kill');
    }, 340);
  }

  private handleSniperKill(payload: {
    kind: SniperEnemyKind;
    headshot: boolean;
    cash: number;
    lootName?: string;
  }): void {
    this.triggerSniperHitMarker(payload.headshot ? 'head' : 'kill');
    const enemyLabel =
      payload.kind === 'raider_elite'
        ? '精英入侵者'
        : payload.kind === 'raider'
          ? '末日入侵者'
          : '游荡丧尸';
    const prefix = payload.headshot ? '🎯 精准爆头！击倒' : '🎯 狙杀';
    const lootSuffix = payload.lootName ? ` · 缴获【${payload.lootName}】` : '';
    this.showToast(`${prefix}${enemyLabel} +¥${payload.cash}${lootSuffix}`);

    const state = gameStore.getState();
    this.renderHUD(state, gameStore.getMetrics());
    this.lastSynergyKey = '';
    this.renderSynergyStrip();
    if (!this.elCodexModal.classList.contains('hidden')) {
      this.renderCodexModal();
    }
    if (!this.elGearModal.classList.contains('hidden')) {
      this.renderGearModal();
    }
  }
}
