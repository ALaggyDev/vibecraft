import { BLOCKS, BlockId } from "./blocks";
import type { Player } from "./player";
import type { World } from "./world";

type SoundMaterial =
  | "earth"
  | "grass"
  | "stone"
  | "wood"
  | "sand"
  | "gravel"
  | "glass"
  | "foliage"
  | "snow";

type SoundAction = "step" | "hit" | "break" | "place";
export type MovementSoundMode = "air" | "walk" | "swim";

interface MaterialSounds {
  readonly step: readonly string[];
  readonly hit: readonly string[];
  readonly break: readonly string[];
  readonly place: readonly string[];
}

const numbered = (name: string, count: number): readonly string[] =>
  Array.from({ length: count }, (_, index) => `${name}.${index + 1}.ogg`);

const SOFT_PLACE = numbered("default_place_node", 3);
const HARD_PLACE = numbered("default_place_node_hard", 2);
const DUG_NODE = numbered("default_dug_node", 2);
const CRUMBLY = ["default_dig_crumbly.ogg"] as const;

const MATERIAL_SOUNDS: Record<SoundMaterial, MaterialSounds> = {
  earth: {
    step: numbered("default_dirt_footstep", 2),
    hit: CRUMBLY,
    break: DUG_NODE,
    place: SOFT_PLACE,
  },
  grass: {
    step: numbered("default_grass_footstep", 3),
    hit: CRUMBLY,
    break: DUG_NODE,
    place: SOFT_PLACE,
  },
  stone: {
    step: numbered("default_hard_footstep", 3),
    hit: numbered("default_dig_cracky", 3),
    break: DUG_NODE,
    place: HARD_PLACE,
  },
  wood: {
    step: numbered("default_wood_footstep", 2),
    hit: numbered("default_dig_choppy", 3),
    break: DUG_NODE,
    place: SOFT_PLACE,
  },
  sand: {
    step: numbered("default_sand_footstep", 3),
    hit: CRUMBLY,
    break: DUG_NODE,
    place: SOFT_PLACE,
  },
  gravel: {
    step: numbered("default_gravel_footstep", 4),
    hit: numbered("default_gravel_dig", 2),
    break: numbered("default_gravel_dug", 3),
    place: SOFT_PLACE,
  },
  glass: {
    step: ["default_glass_footstep.ogg"],
    hit: ["default_glass_footstep.ogg"],
    break: numbered("default_break_glass", 3),
    place: HARD_PLACE,
  },
  foliage: {
    step: numbered("default_grass_footstep", 3),
    hit: ["default_dig_snappy.ogg"],
    break: ["default_dig_oddly_breakable_by_hand.ogg"],
    place: SOFT_PLACE,
  },
  snow: {
    step: numbered("default_snow_footstep", 5),
    hit: CRUMBLY,
    break: DUG_NODE,
    place: SOFT_PLACE,
  },
};

const WATER_SOUNDS = numbered("default_water_footstep", 3);
const AUDIO_FILES = [
  ...new Set([
    ...Object.values(MATERIAL_SOUNDS).flatMap((sounds) => [
      ...sounds.step,
      ...sounds.hit,
      ...sounds.break,
      ...sounds.place,
    ]),
    ...WATER_SOUNDS,
  ]),
];
const SWIM_STRIDE = 1.75;
const SWIM_SOUND_INTERVAL = 0.7;
const WATER_TRANSITION_INTERVAL = 0.75;
const UNDERWATER_GROUND_GRACE = 0.18;

export const movementSoundMode = (
  inWater: boolean,
  grounded: boolean,
  flying: boolean,
): MovementSoundMode => {
  if (flying) return "air";
  if (grounded) return "walk";
  return inWater ? "swim" : "air";
};

export const soundMaterialForBlock = (block: BlockId): SoundMaterial => {
  switch (block) {
    case BlockId.Grass:
      return "grass";
    case BlockId.Stone:
    case BlockId.Cobblestone:
    case BlockId.CoalOre:
    case BlockId.IronOre:
    case BlockId.Bedrock:
      return "stone";
    case BlockId.OakLog:
    case BlockId.OakPlanks:
    case BlockId.Cactus:
      return "wood";
    case BlockId.Sand:
      return "sand";
    case BlockId.Gravel:
      return "gravel";
    case BlockId.Glass:
      return "glass";
    case BlockId.OakLeaves:
    case BlockId.TallGrass:
    case BlockId.Dandelion:
    case BlockId.Poppy:
      return "foliage";
    case BlockId.Snow:
      return "snow";
    default:
      return "earth";
  }
};

export class GameAudio {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private readonly samples = new Map<string, AudioBuffer>();
  private readonly assetBytes = new Map<string, Promise<ArrayBuffer | null>>();
  private uiSelect: AudioBuffer | null = null;
  private inventoryOpen: AudioBuffer | null = null;
  private inventoryClose: AudioBuffer | null = null;
  private loadingStarted = false;
  private volume = 0.65;
  private playerStateReady = false;
  private wasGrounded = false;
  private wasInWater = false;
  private previousVelocityY = 0;
  private previousX = 0;
  private previousY = 0;
  private previousZ = 0;
  private stepDistance = 0;
  private swimDistance = 0;
  private swimSoundCooldown = 0;
  private waterTransitionCooldown = 0;
  private underwaterGroundGrace = 0;

  constructor() {
    for (const file of AUDIO_FILES) {
      this.assetBytes.set(
        file,
        fetch(new URL(`audio/${file}`, document.baseURI))
          .then((response) => (response.ok ? response.arrayBuffer() : null))
          .catch(() => null),
      );
    }
    window.addEventListener("pointerdown", this.unlock, { passive: true });
    window.addEventListener("keydown", this.unlock);
  }

  setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    if (!this.context || !this.master) return;
    this.master.gain.setTargetAtTime(
      this.volume,
      this.context.currentTime,
      0.015,
    );
  }

  updatePlayer(delta: number, player: Player, world: World): void {
    this.swimSoundCooldown = Math.max(0, this.swimSoundCooldown - delta);
    this.waterTransitionCooldown = Math.max(
      0,
      this.waterTransitionCooldown - delta,
    );
    this.underwaterGroundGrace = player.grounded
      ? UNDERWATER_GROUND_GRACE
      : Math.max(0, this.underwaterGroundGrace - delta);
    if (!this.playerStateReady) {
      this.playerStateReady = true;
      this.wasGrounded = player.grounded;
      this.wasInWater = player.inWater;
      this.previousVelocityY = player.velocity.y;
      this.previousX = player.position.x;
      this.previousY = player.position.y;
      this.previousZ = player.position.z;
      return;
    }

    const dx = player.position.x - this.previousX;
    const dy = player.position.y - this.previousY;
    const dz = player.position.z - this.previousZ;
    const horizontalDistance = Math.hypot(dx, dz);
    const movedNormally = horizontalDistance < 2;
    const groundBlock = this.blockBelow(player, world);
    const movementMode = movementSoundMode(
      player.inWater,
      player.grounded ||
        (player.inWater && this.underwaterGroundGrace > 0),
      player.flying,
    );

    if (
      this.wasGrounded &&
      !player.grounded &&
      !player.flying &&
      !player.inWater &&
      !this.wasInWater &&
      player.velocity.y > 1
    ) {
      this.playMaterial(groundBlock, "step", 0.17, 1.05);
    }
    if (
      !this.wasGrounded &&
      player.grounded &&
      !player.flying &&
      !player.inWater &&
      !this.wasInWater
    ) {
      const strength = Math.max(
        0.5,
        Math.min(1.2, Math.abs(this.previousVelocityY) / 10),
      );
      this.playMaterial(groundBlock, "step", 0.34 * strength, 0.86);
      this.stepDistance = 0;
    }
    if (this.wasInWater !== player.inWater) {
      if (this.waterTransitionCooldown === 0) {
        this.playWater(player.inWater ? 0.38 : 0.27, 0.92);
        this.waterTransitionCooldown = WATER_TRANSITION_INTERVAL;
      }
      this.swimDistance = 0;
      this.swimSoundCooldown = SWIM_SOUND_INTERVAL;
    }

    if (movementMode === "swim" && movedNormally) {
      this.stepDistance = 0;
      const horizontalSpeed = Math.hypot(player.velocity.x, player.velocity.z);
      const activeHorizontalMovement =
        horizontalSpeed > 0.15 ? horizontalDistance : 0;
      const activeVerticalMovement =
        Math.abs(player.velocity.y) > 0.9 ? Math.abs(dy) * 0.45 : 0;
      this.swimDistance +=
        activeHorizontalMovement + activeVerticalMovement;
      if (
        this.swimDistance >= SWIM_STRIDE &&
        this.swimSoundCooldown === 0
      ) {
        this.swimDistance = 0;
        this.swimSoundCooldown = SWIM_SOUND_INTERVAL;
        this.playWater(0.17, 1.02);
      }
    } else if (movementMode === "walk") {
      this.swimDistance = 0;
      if (movedNormally && horizontalDistance > 0.001) {
        this.stepDistance += horizontalDistance;
        const stride = player.sprinting ? 1.2 : player.sneaking ? 1.65 : 1.42;
        if (this.stepDistance >= stride) {
          this.stepDistance %= stride;
          const materialVolume =
            soundMaterialForBlock(groundBlock) === "sand" ? 0.8 : 1;
          this.playMaterial(
            groundBlock,
            "step",
            (player.sneaking ? 0.1 : player.sprinting ? 0.28 : 0.22) *
              (player.inWater ? 0.65 : 1) *
              materialVolume,
            0.97 + Math.random() * 0.06,
          );
        }
      }
    } else if (movementMode === "air") {
      this.stepDistance = 0;
      this.swimDistance = 0;
    }

    this.wasGrounded = player.grounded;
    this.wasInWater = player.inWater;
    this.previousVelocityY = player.velocity.y;
    this.previousX = player.position.x;
    this.previousY = player.position.y;
    this.previousZ = player.position.z;
  }

  playBlockHit(block: BlockId): void {
    this.playMaterial(block, "hit", 0.27, 0.96 + Math.random() * 0.08);
  }

  playBlockBreak(block: BlockId): void {
    this.playMaterial(block, "break", 0.42, 0.94 + Math.random() * 0.08);
  }

  playBlockPlace(block: BlockId): void {
    this.playMaterial(block, "place", 0.34, 0.9 + Math.random() * 0.08);
  }

  playUiSelect(): void {
    if (this.uiSelect) {
      this.playSample(this.uiSelect, 0.1, 0.96 + Math.random() * 0.08);
    }
  }

  playInventory(open: boolean): void {
    const sample = open ? this.inventoryOpen : this.inventoryClose;
    if (sample) this.playSample(sample, 0.12, 1);
  }

  private playMaterial(
    block: BlockId,
    action: SoundAction,
    volume: number,
    playbackRate: number,
  ): void {
    const files = MATERIAL_SOUNDS[soundMaterialForBlock(block)][action];
    this.playFiles(files, volume, playbackRate);
  }

  private playWater(volume: number, playbackRate: number): void {
    this.playFiles(WATER_SOUNDS, volume, playbackRate);
  }

  private playFiles(
    files: readonly string[],
    volume: number,
    playbackRate: number,
  ): void {
    const available = files
      .map((file) => this.samples.get(file))
      .filter((sample): sample is AudioBuffer => sample !== undefined);
    if (available.length === 0) return;
    const sample = available[Math.floor(Math.random() * available.length)];
    this.playSample(sample, volume, playbackRate);
  }

  private playSample(
    buffer: AudioBuffer,
    volume: number,
    playbackRate: number,
  ): void {
    if (
      !this.context ||
      !this.master ||
      this.context.state !== "running" ||
      this.volume === 0
    ) {
      return;
    }
    const source = this.context.createBufferSource();
    const gain = this.context.createGain();
    source.buffer = buffer;
    source.playbackRate.value = playbackRate;
    gain.gain.value = volume;
    source.connect(gain).connect(this.master);
    source.start();
  }

  private blockBelow(player: Player, world: World): BlockId {
    const x = Math.floor(player.position.x);
    const z = Math.floor(player.position.z);
    const startY = Math.floor(player.position.y - 0.04);
    for (let offset = 0; offset < 3; offset += 1) {
      const block = world.getBlock(x, startY - offset, z);
      if (BLOCKS[block].solid) return block;
    }
    return BlockId.Dirt;
  }

  private readonly unlock = (): void => {
    if (!this.context) {
      const AudioContextClass =
        window.AudioContext ??
        (window as Window & { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioContextClass) return;
      this.context = new AudioContextClass();
      this.master = this.context.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.context.destination);
      this.uiSelect = this.createUiBuffer(this.context, "select");
      this.inventoryOpen = this.createUiBuffer(this.context, "open");
      this.inventoryClose = this.createUiBuffer(this.context, "close");
      void this.loadSamples();
    }
    if (this.context.state === "suspended") {
      void this.context.resume();
    }
  };

  private async loadSamples(): Promise<void> {
    if (!this.context || this.loadingStarted) return;
    this.loadingStarted = true;
    await Promise.all(
      [...this.assetBytes].map(async ([file, bytesPromise]) => {
        const bytes = await bytesPromise;
        if (!bytes || !this.context) return;
        try {
          const buffer = await this.context.decodeAudioData(bytes.slice(0));
          this.samples.set(file, buffer);
        } catch {
          // A missing codec should not prevent the rest of the game from running.
        }
      }),
    );
  }

  private createUiBuffer(
    context: AudioContext,
    kind: "select" | "open" | "close",
  ): AudioBuffer {
    const data = new Float32Array(Math.ceil(context.sampleRate * 0.13));
    if (kind === "select") {
      this.addTone(data, context.sampleRate, 0, 0.04, 660, 0.42);
    } else {
      const first = kind === "open" ? 330 : 440;
      const second = kind === "open" ? 440 : 330;
      this.addTone(data, context.sampleRate, 0, 0.065, first, 0.35);
      this.addTone(data, context.sampleRate, 0.045, 0.07, second, 0.3);
    }
    const buffer = context.createBuffer(1, data.length, context.sampleRate);
    buffer.copyToChannel(data, 0);
    return buffer;
  }

  private addTone(
    data: Float32Array,
    sampleRate: number,
    start: number,
    duration: number,
    frequency: number,
    amplitude: number,
  ): void {
    const startSample = Math.floor(start * sampleRate);
    const sampleCount = Math.min(
      data.length - startSample,
      Math.ceil(duration * sampleRate),
    );
    for (let index = 0; index < sampleCount; index += 1) {
      const time = index / sampleRate;
      const attack = Math.min(1, time / 0.002);
      const release = Math.min(1, (duration - time) / 0.008);
      const envelope =
        attack * Math.max(0, release) * Math.exp(-time / (duration * 0.35));
      const sine = Math.sin(Math.PI * 2 * frequency * time);
      data[startSample + index] +=
        ((2 / Math.PI) * Math.asin(sine)) * amplitude * envelope;
    }
  }
}
