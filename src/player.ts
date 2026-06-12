import * as THREE from "three";
import { isCollidable } from "./blocks";
import {
  BASE_FOV,
  EYE_HEIGHT,
  GRAVITY,
  JUMP_VELOCITY,
  PLAYER_HEIGHT,
  PLAYER_WIDTH,
  SNEAK_SPEED,
  SPRINT_FOV,
  SPRINT_SPEED,
  WALK_SPEED,
} from "./constants";
import { BlockId } from "./blocks";
import type { Input } from "./input";
import type { World } from "./world";

export const DEFAULT_MOUSE_SENSITIVITY = 0.0022;
const COLLISION_EPSILON = 0.0001;
const FULL_TURN = Math.PI * 2;
const BOB_PHASE_PER_METER = Math.PI * 0.68;

export const movementToWorld = (
  movement: THREE.Vector2,
  yaw: number,
  target = new THREE.Vector2(),
): THREE.Vector2 => {
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  return target.set(
    movement.x * cos + movement.y * sin,
    movement.y * cos - movement.x * sin,
  );
};

export class Player {
  readonly position = new THREE.Vector3(0.5, 80, 0.5);
  readonly velocity = new THREE.Vector3();
  yaw = 0;
  pitch = 0;
  flying = false;
  noclip = false;
  grounded = false;
  sneaking = false;
  sprinting = false;
  inWater = false;
  submerged = false;
  mouseSensitivity = DEFAULT_MOUSE_SENSITIVITY;
  private sprintLatched = false;
  private walkDistance = 0;
  private bobStrength = 0;
  private landingOffset = 0;
  private currentEyeHeight = EYE_HEIGHT;
  private readonly inputMovement = new THREE.Vector2();
  private readonly worldMovement = new THREE.Vector2();
  private readonly displacement = new THREE.Vector3();
  private readonly spawnPosition: THREE.Vector3;

  constructor(
    readonly camera: THREE.PerspectiveCamera,
    private readonly world: World,
    private readonly input: Input,
  ) {
    camera.rotation.order = "YXZ";
    this.spawnPosition = world.findSpawn();
    this.position.copy(this.spawnPosition);
    this.applyCameraTransform();
  }

  update(delta: number): void {
    const wasGrounded = this.grounded;
    const impactVelocity = this.velocity.y;
    this.yaw -= this.input.mouseDX * this.mouseSensitivity;
    this.yaw = THREE.MathUtils.euclideanModulo(this.yaw + Math.PI, FULL_TURN) - Math.PI;
    this.pitch -= this.input.mouseDY * this.mouseSensitivity;
    this.pitch = THREE.MathUtils.clamp(this.pitch, -Math.PI / 2 + 0.01, Math.PI / 2 - 0.01);
    this.camera.rotation.set(this.pitch, this.yaw, 0);

    if (this.input.wasPressed("KeyF") || this.input.flightTapped) {
      this.flying = !this.flying;
      if (!this.flying) this.noclip = false;
      this.velocity.set(0, 0, 0);
    }
    if (this.input.wasPressed("KeyN")) {
      this.noclip = !this.noclip;
      this.flying = this.noclip || this.flying;
      this.velocity.set(0, 0, 0);
    }
    if (this.input.sprintTapped) this.sprintLatched = true;
    if (!this.input.isDown("KeyW")) this.sprintLatched = false;

    if (this.flying) {
      this.updateFlying(delta);
    } else {
      this.updateSurvival(delta);
    }
    if (!wasGrounded && this.grounded && impactVelocity < -4) {
      this.landingOffset = Math.min(0.16, Math.abs(impactVelocity) * 0.008);
    }
    this.updateViewBobbing(delta);
    const targetFov = this.sprinting ? SPRINT_FOV : BASE_FOV;
    const nextFov = THREE.MathUtils.lerp(this.camera.fov, targetFov, 1 - Math.exp(-delta * 8));
    if (Math.abs(nextFov - this.camera.fov) > 0.001) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }
    this.applyCameraTransform();
  }

  intersectsBlock(x: number, y: number, z: number): boolean {
    const half = PLAYER_WIDTH / 2;
    return (
      this.position.x + half > x &&
      this.position.x - half < x + 1 &&
      this.position.y + PLAYER_HEIGHT > y &&
      this.position.y < y + 1 &&
      this.position.z + half > z &&
      this.position.z - half < z + 1
    );
  }

  facingName(): string {
    const direction = ((Math.round(this.yaw / (Math.PI / 2)) % 4) + 4) % 4;
    return ["north (-Z)", "west (-X)", "south (+Z)", "east (+X)"][direction];
  }

  private updateFlying(delta: number): void {
    const movement = this.inputVector();
    const worldMovement = movementToWorld(movement, this.yaw, this.worldMovement);
    const vertical =
      Number(this.input.isDown("Space")) -
      Number(this.input.isDown("ShiftLeft") || this.input.isDown("ShiftRight"));
    const speed =
      this.input.isDown("ControlLeft") || this.input.isDown("ControlRight")
        ? 21.78
        : 10.92;
    this.velocity.x = worldMovement.x * speed;
    this.velocity.z = worldMovement.y * speed;
    this.velocity.y = vertical * speed;
    if (this.noclip) {
      this.position.addScaledVector(this.velocity, delta);
    } else {
      this.moveWithCollisions(delta, this.velocity.y * delta);
    }
    this.grounded = false;
    this.inWater = this.isInWater(this.position.y + 0.9);
    this.submerged = this.isInWater(this.position.y + EYE_HEIGHT);
    this.sneaking = false;
    this.sprinting =
      (this.input.isDown("ControlLeft") || this.input.isDown("ControlRight")) &&
      movement.y < 0;
  }

  private updateSurvival(delta: number): void {
    const movement = this.inputVector();
    const wasInWater = this.inWater;
    this.inWater = this.isInWater(this.position.y + 0.9);
    this.submerged = this.isInWater(this.position.y + EYE_HEIGHT);
    this.sneaking = this.input.isDown("ShiftLeft") || this.input.isDown("ShiftRight");
    this.sprinting =
      !this.sneaking &&
      movement.y < -0.1 &&
      (this.input.isDown("ControlLeft") ||
        this.input.isDown("ControlRight") ||
        this.sprintLatched);
    const groundSpeed = this.sneaking
      ? SNEAK_SPEED
      : this.sprinting
        ? SPRINT_SPEED
        : WALK_SPEED;
    const speed = this.inWater ? groundSpeed * 0.52 : groundSpeed;
    const worldMovement = movementToWorld(movement, this.yaw, this.worldMovement);
    const targetX = worldMovement.x * speed;
    const targetZ = worldMovement.y * speed;
    const acceleration = this.inWater ? 9 : this.grounded ? 34 : 7.5;
    const blend = 1 - Math.exp(-acceleration * delta);
    this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, targetX, blend);
    this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, targetZ, blend);

    let verticalDisplacement: number;
    if (this.inWater) {
      const swimDirection =
        Number(this.input.isDown("Space")) -
        Number(this.input.isDown("ShiftLeft") || this.input.isDown("ShiftRight"));
      this.velocity.y = THREE.MathUtils.lerp(
        this.velocity.y,
        swimDirection * 4.1 - 0.55,
        1 - Math.exp(-delta * 8),
      );
      verticalDisplacement = this.velocity.y * delta;
    } else if (
      wasInWater &&
      this.input.isDown("Space") &&
      movement.lengthSq() > 0
    ) {
      this.velocity.y = Math.max(this.velocity.y, 7.7);
      verticalDisplacement =
        this.velocity.y * delta - 0.5 * GRAVITY * delta * delta;
      this.velocity.y -= GRAVITY * delta;
    } else if (this.grounded && this.input.isDown("Space")) {
      this.velocity.y = JUMP_VELOCITY;
      this.grounded = false;
      verticalDisplacement =
        this.velocity.y * delta - 0.5 * GRAVITY * delta * delta;
      this.velocity.y -= GRAVITY * delta;
    } else {
      verticalDisplacement =
        this.velocity.y * delta - 0.5 * GRAVITY * delta * delta;
      this.velocity.y -= GRAVITY * delta;
    }
    this.moveWithCollisions(delta, verticalDisplacement);

    if (this.position.y < -8) {
      this.position.copy(this.spawnPosition);
      this.velocity.set(0, 0, 0);
    }
  }

  private inputVector(): THREE.Vector2 {
    const movement = this.inputMovement.set(
      Number(this.input.isDown("KeyD")) - Number(this.input.isDown("KeyA")),
      Number(this.input.isDown("KeyS")) - Number(this.input.isDown("KeyW")),
    );
    if (movement.lengthSq() > 1) movement.normalize();
    return movement;
  }

  private updateViewBobbing(delta: number): void {
    const horizontalSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    const targetBob =
      !this.flying && this.grounded && horizontalSpeed > 0.15 ? 1 : 0;
    this.bobStrength = THREE.MathUtils.lerp(
      this.bobStrength,
      targetBob,
      1 - Math.exp(-delta * 10),
    );
    this.walkDistance += horizontalSpeed * delta;
    this.landingOffset = THREE.MathUtils.lerp(
      this.landingOffset,
      0,
      1 - Math.exp(-delta * 12),
    );
    this.currentEyeHeight = THREE.MathUtils.lerp(
      this.currentEyeHeight,
      this.sneaking && !this.flying ? 1.35 : EYE_HEIGHT,
      1 - Math.exp(-delta * 12),
    );
  }

  private applyCameraTransform(): void {
    const phase = this.walkDistance * BOB_PHASE_PER_METER;
    const horizontalBob = Math.sin(phase) * 0.018 * this.bobStrength;
    const verticalBob =
      -Math.abs(Math.cos(phase)) * 0.025 * this.bobStrength -
      this.landingOffset;
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);
    this.camera.position.set(
      this.position.x + rightX * horizontalBob,
      this.position.y + this.currentEyeHeight + verticalBob,
      this.position.z + rightZ * horizontalBob,
    );
    this.camera.rotation.set(
      this.pitch,
      this.yaw,
      Math.sin(phase) * 0.006 * this.bobStrength,
    );
  }

  private isInWater(y: number): boolean {
    return (
      this.world.getBlock(
        Math.floor(this.position.x),
        Math.floor(y),
        Math.floor(this.position.z),
      ) === BlockId.Water
    );
  }

  private moveWithCollisions(
    delta: number,
    verticalDisplacement = this.velocity.y * delta,
  ): void {
    this.displacement.copy(this.velocity).multiplyScalar(delta);
    this.moveAxis("x", this.displacement.x);
    this.moveAxis("z", this.displacement.z);
    const steps = Math.max(1, Math.ceil(Math.abs(verticalDisplacement) / 0.2));
    const verticalStep = verticalDisplacement / steps;
    this.grounded = false;
    for (let index = 0; index < steps; index += 1) {
      this.moveAxis("y", verticalStep);
    }
  }

  private moveAxis(axis: "x" | "y" | "z", amount: number): void {
    if (amount === 0) return;
    const previous = this.position[axis];
    this.position[axis] += amount;
    if (
      this.sneaking &&
      this.grounded &&
      axis !== "y" &&
      !this.hasSupportBelow(this.position)
    ) {
      this.position[axis] = previous;
      this.velocity[axis] = 0;
      return;
    }
    if (!this.collides(this.position)) return;

    this.position[axis] = previous;
    let low = 0;
    let high = amount;
    for (let iteration = 0; iteration < 8; iteration += 1) {
      const middle = (low + high) / 2;
      this.position[axis] = previous + middle;
      if (this.collides(this.position)) {
        high = middle;
      } else {
        low = middle;
      }
    }
    this.position[axis] = previous + low - Math.sign(amount) * COLLISION_EPSILON;
    if (axis === "y" && amount < 0) this.grounded = true;
    this.velocity[axis] = 0;
  }

  private collides(position: THREE.Vector3): boolean {
    const half = PLAYER_WIDTH / 2;
    const minX = Math.floor(position.x - half + COLLISION_EPSILON);
    const maxX = Math.floor(position.x + half - COLLISION_EPSILON);
    const minY = Math.floor(position.y + COLLISION_EPSILON);
    const maxY = Math.floor(position.y + PLAYER_HEIGHT - COLLISION_EPSILON);
    const minZ = Math.floor(position.z - half + COLLISION_EPSILON);
    const maxZ = Math.floor(position.z + half - COLLISION_EPSILON);
    for (let y = minY; y <= maxY; y += 1) {
      for (let z = minZ; z <= maxZ; z += 1) {
        for (let x = minX; x <= maxX; x += 1) {
          if (isCollidable(this.world.getBlock(x, y, z))) return true;
        }
      }
    }
    return false;
  }

  private hasSupportBelow(position: THREE.Vector3): boolean {
    const half = PLAYER_WIDTH / 2 - 0.03;
    const y = Math.floor(position.y - 0.08);
    for (const dx of [-half, half]) {
      for (const dz of [-half, half]) {
        if (isCollidable(this.world.getBlock(Math.floor(position.x + dx), y, Math.floor(position.z + dz)))) {
          return true;
        }
      }
    }
    return false;
  }
}
