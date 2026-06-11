const MAX_MOUSE_EVENT_DELTA = 250;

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
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("mousedown", this.onMouseDown);
    window.addEventListener("mouseup", this.onMouseUp);
    window.addEventListener("mousemove", this.onMouseMove);
    window.addEventListener("wheel", this.onWheel, { passive: false });
    window.addEventListener("contextmenu", (event) => event.preventDefault());
    window.addEventListener("blur", this.clear);
    document.addEventListener("pointerlockchange", this.onPointerLock);
  }

  requestPointerLock(): void {
    if (document.pointerLockElement !== null) return;
    void this.canvas.requestPointerLock().catch(() => {
      this.resetMouseDelta();
    });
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
    if (!this.keys.has(event.code)) {
      this.pressed.add(event.code);
      const now = performance.now();
      if (event.code === "KeyW") {
        this.sprintTapped = now - this.lastWPress < 300;
        this.lastWPress = now;
      }
      if (event.code === "Space") {
        this.flightTapped = now - this.lastSpacePress < 300;
        this.lastSpacePress = now;
      }
    }
    this.keys.add(event.code);
    if (event.code === "Space" || event.code.startsWith("Arrow")) {
      event.preventDefault();
    }
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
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
    this.mouseButtons.clear();
    this.resetMouseDelta();
    this.ignoreNextMouseMove = this.pointerLocked;
  };

  private resetMouseDelta(): void {
    this.mouseDX = 0;
    this.mouseDY = 0;
  };
}
