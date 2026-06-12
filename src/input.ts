const MAX_MOUSE_EVENT_DELTA = 250;
const DOUBLE_TAP_MS = 300;
const GAME_KEYS = new Set([
  "KeyW",
  "KeyA",
  "KeyS",
  "KeyD",
  "KeyE",
  "KeyF",
  "KeyN",
  "Space",
  "ShiftLeft",
  "ShiftRight",
  "ControlLeft",
  "ControlRight",
  "Digit1",
  "Digit2",
  "Digit3",
  "Digit4",
  "Digit5",
  "Digit6",
  "Digit7",
  "Digit8",
  "Digit9",
  "F1",
  "F2",
  "F3",
]);

interface KeyboardLock {
  lock(keys?: readonly string[]): Promise<void>;
  unlock(): void;
}

export class Input {
  readonly keys = new Set<string>();
  readonly pressed = new Set<string>();
  readonly mouseButtons = new Set<number>();
  readonly mousePressed = new Set<number>();
  mouseDX = 0;
  mouseDY = 0;
  wheel = 0;
  pointerLocked = false;

  private lastWPress = -Infinity;
  private lastSpacePress = -Infinity;
  private ignoreNextMouseMove = false;
  sprintTapped = false;
  flightTapped = false;

  constructor(private readonly canvas: HTMLCanvasElement) {
    window.addEventListener("keydown", this.onKeyDown, { capture: true });
    window.addEventListener("keyup", this.onKeyUp, { capture: true });
    window.addEventListener("mousedown", this.onMouseDown);
    window.addEventListener("mouseup", this.onMouseUp);
    window.addEventListener("mousemove", this.onMouseMove);
    window.addEventListener("wheel", this.onWheel, { passive: false });
    window.addEventListener("contextmenu", (event) => event.preventDefault());
    window.addEventListener("blur", this.clear);
    document.addEventListener("pointerlockchange", this.onPointerLock);
    document.addEventListener("fullscreenchange", this.onFullscreenChange);
  }

  requestPointerLock(): void {
    if (document.pointerLockElement !== null) return;
    void this.lockPointer();
  }

  async requestFullscreenCapture(): Promise<boolean> {
    try {
      if (document.fullscreenElement === null) {
        await document.documentElement.requestFullscreen();
      }
      const keyboard = (navigator as Navigator & { keyboard?: KeyboardLock }).keyboard;
      const keyboardCaptured = keyboard !== undefined;
      await keyboard?.lock([...GAME_KEYS]);
      await this.lockPointer();
      return keyboardCaptured && document.pointerLockElement === this.canvas;
    } catch {
      this.requestPointerLock();
      return false;
    }
  }

  isDown(code: string): boolean {
    return this.keys.has(code);
  }

  wasPressed(code: string): boolean {
    return this.pressed.has(code);
  }

  endFrame(): void {
    this.pressed.clear();
    this.mousePressed.clear();
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.wheel = 0;
    this.sprintTapped = false;
    this.flightTapped = false;
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (this.pointerLocked && GAME_KEYS.has(event.code)) {
      event.preventDefault();
      event.stopPropagation();
    }
    if (!this.keys.has(event.code)) {
      this.pressed.add(event.code);
      const now = event.timeStamp;
      if (event.code === "KeyW") {
        this.sprintTapped = now - this.lastWPress < DOUBLE_TAP_MS;
        this.lastWPress = now;
      }
      if (event.code === "Space") {
        this.flightTapped = now - this.lastSpacePress < DOUBLE_TAP_MS;
        this.lastSpacePress = now;
      }
    }
    this.keys.add(event.code);
    if (
      event.code === "Space" ||
      event.code === "F1" ||
      event.code === "F2" ||
      event.code === "F3" ||
      event.code.startsWith("Arrow")
    ) {
      event.preventDefault();
    }
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    if (this.pointerLocked && GAME_KEYS.has(event.code)) {
      event.preventDefault();
      event.stopPropagation();
    }
    this.keys.delete(event.code);
  };

  private readonly onMouseDown = (event: MouseEvent): void => {
    if (!this.pointerLocked) {
      if (event.target === this.canvas) this.requestPointerLock();
      return;
    }
    if (!this.mouseButtons.has(event.button)) {
      this.mousePressed.add(event.button);
    }
    this.mouseButtons.add(event.button);
  };

  private readonly onMouseUp = (event: MouseEvent): void => {
    this.mouseButtons.delete(event.button);
  };

  private readonly onMouseMove = (event: MouseEvent): void => {
    if (!this.pointerLocked) return;
    if (this.ignoreNextMouseMove) {
      this.ignoreNextMouseMove = false;
      return;
    }
    if (
      !Number.isFinite(event.movementX) ||
      !Number.isFinite(event.movementY) ||
      Math.abs(event.movementX) > MAX_MOUSE_EVENT_DELTA ||
      Math.abs(event.movementY) > MAX_MOUSE_EVENT_DELTA
    ) {
      return;
    }
    this.mouseDX += event.movementX;
    this.mouseDY += event.movementY;
  };

  private readonly onWheel = (event: WheelEvent): void => {
    this.wheel += Math.sign(event.deltaY);
    event.preventDefault();
  };

  private readonly onPointerLock = (): void => {
    this.pointerLocked = document.pointerLockElement === this.canvas;
    this.resetMouseDelta();
    if (!this.pointerLocked) {
      this.mouseButtons.clear();
    } else {
      this.ignoreNextMouseMove = true;
    }
  };

  private readonly clear = (): void => {
    this.keys.clear();
    this.pressed.clear();
    this.mouseButtons.clear();
    this.mousePressed.clear();
    this.sprintTapped = false;
    this.flightTapped = false;
    this.lastWPress = -Infinity;
    this.lastSpacePress = -Infinity;
    this.resetMouseDelta();
    this.ignoreNextMouseMove = this.pointerLocked;
  };

  private readonly onFullscreenChange = (): void => {
    if (document.fullscreenElement !== null) return;
    (navigator as Navigator & { keyboard?: KeyboardLock }).keyboard?.unlock();
  };

  private resetMouseDelta(): void {
    this.mouseDX = 0;
    this.mouseDY = 0;
  }

  private async lockPointer(): Promise<void> {
    try {
      await this.canvas.requestPointerLock({ unadjustedMovement: true });
    } catch {
      try {
        await this.canvas.requestPointerLock();
      } catch {
        this.resetMouseDelta();
      }
    }
  }
}
