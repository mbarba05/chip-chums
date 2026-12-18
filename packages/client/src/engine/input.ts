/**
 * Keyboard and mouse input, gathered into a simple per-frame snapshot.
 *
 * Mouse: drag (left or right button) to orbit the camera, wheel to zoom.
 * Keys are tracked by `code` (physical position) so WASD works on any
 * keyboard layout.
 */
export class Input {
  private readonly down = new Set<string>();
  private readonly pressed = new Set<string>();
  private dragX = 0;
  private dragY = 0;
  private wheel = 0;
  private dragging = false;
  /** A mouse button held down on the view (looking around). */
  get looking(): boolean {
    return this.dragging;
  }
  /** While false (e.g. typing in a menu), game keys are ignored. */
  enabled = true;

  constructor(private readonly target: HTMLElement) {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    target.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    target.addEventListener('wheel', this.onWheel, { passive: false });
    target.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  isDown(code: string): boolean {
    return this.enabled && this.down.has(code);
  }

  /** True once per key press (consumed when read). */
  wasPressed(code: string): boolean {
    const hit = this.enabled && this.pressed.has(code);
    this.pressed.delete(code);
    return hit;
  }

  /**
   * The frame's over: forget presses nobody asked about. Otherwise an E
   * pressed while a panel is open (where E does nothing) would linger and
   * fire later, reopening something the moment the panel closes.
   */
  endFrame(): void {
    this.pressed.clear();
  }

  /** Mouse drag and wheel accumulated since the last call. */
  consumeLook(): { dx: number; dy: number; wheel: number } {
    const look = { dx: this.dragX, dy: this.dragY, wheel: this.wheel };
    this.dragX = this.dragY = this.wheel = 0;
    return look;
  }

  /** Movement axes from WASD / arrow keys: x = strafe right, y = forward. */
  /** Shift held: sprint. */
  get sprinting(): boolean {
    return this.isDown('ShiftLeft') || this.isDown('ShiftRight');
  }

  moveAxes(): { x: number; y: number } {
    const k = (a: string, b: string) => (this.isDown(a) || this.isDown(b) ? 1 : 0);
    return {
      x: k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft'),
      y: k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown'),
    };
  }

  private readonly onKeyDown = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (!e.repeat) this.pressed.add(e.code);
    this.down.add(e.code);
  };
  private readonly onKeyUp = (e: KeyboardEvent) => this.down.delete(e.code);
  private readonly onBlur = () => this.down.clear();
  private readonly onPointerDown = (e: PointerEvent) => {
    this.dragging = true;
    this.target.setPointerCapture(e.pointerId);
  };
  private readonly onPointerMove = (e: PointerEvent) => {
    // Dragging, or the mouse is grabbed (paintball's first person): it looks round.
    if (!this.dragging && document.pointerLockElement !== this.target) return;
    this.dragX += e.movementX;
    this.dragY += e.movementY;
  };
  private readonly onPointerUp = () => {
    this.dragging = false;
  };
  private readonly onWheel = (e: WheelEvent) => {
    e.preventDefault();
    this.wheel += Math.sign(e.deltaY);
  };
}
