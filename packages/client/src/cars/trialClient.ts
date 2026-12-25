/**
 * Time trials: the clock while you're on one, the times to beat, and a see-through ghost of
 * your best lap to chase. The server's times are the ones that count (see trials.ts).
 */
import {
  MEDALS,
  TRACKS,
  TrialClock,
  locateOnTrack,
  type CarModelId,
  type ServerMessage,
  type TrackId,
  type TrialBests,
} from '@chip-chums/shared';
import * as THREE from 'three';
import { sound } from '../audio/sound';
import { noOutline } from '../style/toon';
import { h } from '../ui/dom';
import { buildCarMesh } from '../world/carFleet';
import { formatRaceTime } from '../world/speedway';
import { LapRecorder, ghostAt, loadGhost, saveGhost, type GhostLap } from './ghostLap';
import { setOnGround } from './onGround';

/** How long a lap's time stays up (ms). */
const LAP_SHOWN_MS = 4000;

type LapMessage = Extract<ServerMessage, { type: 'trialLap' }>;

interface Running {
  track: TrackId;
  goals: [number, number, number];
  clock: TrialClock;
  recorder: LapRecorder;
  /** When the lap being recorded began. */
  recording: number | null;
  /** The lap we just finished, till the server says how it went. */
  driven: GhostLap | null;
  lap: { ms: number; text: string; until: number } | null;
}

export class TrialClient {
  private running: Running | null = null;
  private bests: TrialBests = {};
  private ghost: { lap: GhostLap; mesh: THREE.Object3D } | null = null;
  private readonly glass = noOutline(
    new THREE.MeshBasicMaterial({
      color: '#9fe8ff',
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    }),
  );
  private lastFrame = 0;

  constructor(private readonly scene: THREE.Scene) {}

  get on(): boolean {
    return this.running !== null;
  }

  onBests(bests: TrialBests): void {
    this.bests = bests;
  }

  onTrial({ track, goals }: Extract<ServerMessage, { type: 'trial' }>): void {
    this.running = track && {
      track,
      goals,
      clock: new TrialClock(TRACKS[track]),
      recorder: new LapRecorder(),
      recording: null,
      driven: null,
      lap: null,
    };
    this.setGhost(track && loadGhost(track));
  }

  onLap(m: LapMessage): void {
    const run = this.running;
    if (!run || run.track !== m.track) return;
    run.lap = {
      ms: m.ms,
      text: [MEDALS[m.medal], m.best ? 'your best yet!' : ''].filter(Boolean).join(' '),
      until: performance.now() + LAP_SHOWN_MS,
    };
    sound.play(m.best || m.medal ? 'win' : 'go');
    const { driven } = run;
    run.driven = null;
    if (!driven || (this.ghost && !m.best && m.ms >= this.ghost.lap.ms)) return;
    const lap = { ...driven, ms: m.ms };
    saveGhost(run.track, lap);
    this.setGhost(lap);
  }

  /** What a start line offers. */
  offer(track: TrackId): HTMLElement {
    const best = this.bests[track];
    return h(
      'span',
      { className: 'cup-offer' },
      `⏱️ Press T for a time trial, free · ${best ? `your best ${formatRaceTime(best.ms, 2)} ${MEDALS[best.medal]}` : 'no time yet'}`,
    );
  }

  /** Every frame of a trial: the clock, the ghost, and the readout for `hud`. */
  frame(
    car: { x: number; z: number; rotY: number },
    model: CarModelId,
    hud: HTMLElement,
    now: number,
  ): void {
    const run = this.running;
    if (!run) return;
    const dt = Math.min(0.1, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    const track = TRACKS[run.track];
    const done = run.clock.step(locateOnTrack(track, car.x, car.z, car.rotY), now);
    const { startedAt } = run.clock;
    if (done !== null) run.driven = run.recorder.finish(done, model);
    else if (startedAt !== run.recording) run.recorder = new LapRecorder();
    run.recording = startedAt;
    const ms = startedAt === null ? 0 : now - startedAt;
    if (startedAt !== null) run.recorder.add(ms, car);
    if (this.ghost) {
      const { mesh, lap } = this.ghost;
      mesh.visible = startedAt !== null && ms <= lap.ms;
      if (mesh.visible) {
        const p = ghostAt(lap, ms);
        setOnGround(mesh, p.x, p.z, p.rotY, dt);
      }
    }
    const [bronze, silver, gold] = run.goals;
    const best = this.bests[run.track];
    const shown = run.lap && now < run.lap.until ? run.lap : null;
    hud.hidden = false;
    hud.replaceChildren(
      h('strong', {}, `⏱️ ${track.name}`),
      h(
        'span',
        { className: 'race-time' },
        shown
          ? `${formatRaceTime(shown.ms, 2)} ${shown.text}`
          : startedAt === null
            ? 'Cross the line to start the clock'
            : formatRaceTime(ms),
      ),
      h(
        'span',
        { className: 'race-prizes' },
        `🥇 ${formatRaceTime(gold)} · 🥈 ${formatRaceTime(silver)} · 🥉 ${formatRaceTime(bronze)}`,
      ),
      h(
        'span',
        {},
        `${best ? `Your best: ${formatRaceTime(best.ms, 2)} ${MEDALS[best.medal]} · ` : ''}Esc to stop`,
      ),
    );
  }

  reset(): void {
    this.running = null;
    this.setGhost(null);
  }

  private setGhost(lap: GhostLap | null): void {
    if (this.ghost) {
      this.ghost.mesh.removeFromParent();
      this.ghost.mesh.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
    }
    this.ghost = null;
    if (!lap) return;
    const mesh = buildCarMesh(lap.model, '#ffffff').root;
    mesh.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.material = this.glass;
      o.castShadow = o.receiveShadow = false;
    });
    mesh.visible = false;
    this.scene.add(mesh);
    this.ghost = { lap, mesh };
  }
}
