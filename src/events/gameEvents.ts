import type { DecorationId } from '../data/decorations';
import type { DisasterId, DisasterSettlement, WeatherVisualMode } from '../data/disasters';
import type { ClueSource, DistrictLocationId } from '../data/locations';
import type { SniperEnemyKind } from '../data/rooftop';
import type { RoomId, SafeHouseFloor, SafeHouseZone } from '../data/rooms';
import type { GamePhase, SceneKey } from '../state/gameStore';

export interface DayAdvancePayload {
  day: number;
  phase: GamePhase;
  headline: string;
  description: string;
  deliveredCount: number;
  activeDisaster?: DisasterId | null;
  forecastDisaster?: DisasterId | null;
  settlement?: DisasterSettlement | null;
}

export interface CombatHudState {
  attackCdRatio: number;
  blockCdRatio: number;
  blocking: boolean;
  alarmCdRatio: number;
  nearbyDroppedCount: number;
}

export type GraphicsQuality = 'low' | 'balanced' | 'ultra';

export interface SceneTransitionPayload {
  to: SceneKey;
  label: string;
  direction?: 'downhill' | 'uphill';
  durationMs?: number;
  weather?: WeatherVisualMode;
}

export interface PerfStats {
  fps: number;
  frameMs: number;
  calls: number;
  triangles: number;
  geometries: number;
  textures: number;
  activePointLights: number;
  quality: GraphicsQuality;
}

type EventMap = {
  'open-inspector': string;
  'close-inspector': void;
  'trigger-stock-all': void;
  'travel-scene': SceneKey;
  'day-advanced': DayAdvancePayload;
  'context-hint': string;
  'game-reset': void;
  'textures-ready': void;
  'focus-room': RoomId | 'overview';
  'open-room-event': { source: 'peephole' | 'radio' };
  'switch-floor': SafeHouseFloor;
  'safehouse-zone-changed': SafeHouseZone;
  'enter-safehouse-zone': { zone: SafeHouseZone; entry?: 'front' | 'back'; focusOnly?: boolean };
  'camera-mode': 'follow' | 'overview';
  'toggle-decor-mode': boolean | undefined;
  'select-decor-slot': string | null;
  'current-room-changed': RoomId | null;
  'decor-changed': { slotId: string; decorId: DecorationId | null };
  'district-location-changed': DistrictLocationId;
  'focus-district-shop': DistrictLocationId | 'overview';
  'scene-transition': SceneTransitionPayload;
  'open-weather-modal': void;
  'disaster-settled': DisasterSettlement;
  'modal-lock-change': boolean;
  'open-gear-shop': void;
  'combat-hud-state': CombatHudState;
  'trigger-combat-action': 'attack' | 'block' | 'alarm';
  'world-chip-click': string;
  'set-quality': GraphicsQuality;
  'quality-changed': GraphicsQuality;
  'toggle-perf-hud': boolean | undefined;
  'perf-stats': PerfStats;
  'open-farm-modal': string | undefined;
  'farm-changed': { plotId?: string; action: 'plant' | 'water' | 'harvest' | 'canopy' };
  'dog-interacted': { action: 'pet' | 'feed' };
  'open-garden-modal': string | undefined;
  'garden-changed': { slotId?: string; action: 'plant' | 'water' | 'bouquet' };
  'fishing-state-changed': { phase: 'idle' | 'waiting' | 'bite'; caughtToday: number; limit: number };
  'trigger-pond-cast': void;
  'spring-water-changed': { action: 'toggle' | 'maintain' | 'drift' | 'b1_flush' };
  'dog-fish-dig': { rewardText: string };
  'cableway-dispatched': { boxCount: number; itemCount: number };
  'cableway-unboxed': { moved: number; overflow: number };
  'clue-discovered': { stashId: string; source: ClueSource; title: string; hint: string };
  'clue-claimed': { stashId: string; title: string; rewardSummary: string };
  'estate-feast': { tier: 1 | 2; label: string; moodGain: number };
  'sweep-combo': { count: number; fever: boolean; bonusText?: string };
  'focus-hilltop-target':
    | 'spring_sluice'
    | 'cableway_landing'
    | 'b1_utility'
    | 'hotpot'
    | 'rooftop_solar'
    | 'rooftop_rain'
    | 'rooftop_conservatory'
    | 'rooftop_sniper';
  'rooftop-changed': { action: 'solar' | 'rain_collect' | 'rain_valve' | 'conservatory' | 'ammo' | 'rifle' };
  'sniper-mode-change': boolean;
  'sniper-state-update': {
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
  };
  'sniper-trigger-wave': void;
  'sniper-reload-request': void;
  'sniper-kill': { kind: SniperEnemyKind; headshot: boolean; cash: number; lootName?: string };
};

type Handler<T> = (payload: T) => void;

class TypedEventBus {
  private map = new Map<keyof EventMap, Set<Handler<unknown>>>();

  public on<K extends keyof EventMap>(event: K, handler: Handler<EventMap[K]>): () => void {
    let set = this.map.get(event);
    if (!set) {
      set = new Set();
      this.map.set(event, set);
    }
    set.add(handler as Handler<unknown>);
    return () => {
      set?.delete(handler as Handler<unknown>);
    };
  }

  public emit<K extends keyof EventMap>(
    event: K,
    ...args: EventMap[K] extends void
      ? []
      : undefined extends EventMap[K]
        ? [payload?: EventMap[K]]
        : [payload: EventMap[K]]
  ): void {
    const set = this.map.get(event);
    if (!set) return;
    const payload = args[0] as EventMap[K];
    for (const h of set) {
      h(payload);
    }
  }
}

export const gameEvents = new TypedEventBus();
