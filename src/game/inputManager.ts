import type { PerspectiveMode } from '../../shared/types.ts';

export interface InputSnapshot {
  moveX: number;
  moveZ: number;
  yaw: number;
  pitch: number;
  sprint: boolean;
  walk: boolean;
  jump: boolean;
  crouch: boolean;
  ads: boolean;
  fireHeld: boolean;
  fireJustPressed: boolean;
  perspective: PerspectiveMode;
}

export class InputManager {
  private keys = new Set<string>();
  private yaw = 0;
  private pitch = -0.06;
  private crouch = false;
  private touchSprint = false;
  private touchWalk = false;
  private touchAds = false;
  private mouseAds = false;
  private touchFire = false;
  private mouseFire = false;
  private fireJustPressed = false;
  private touchMoveX = 0;
  private touchMoveZ = 0;
  private jumpQueued = false;
  private perspective: PerspectiveMode = 'tpp';
  private sensitivity = 1.0;
  private pointerLocked = false;
  private mouseDragActive = false;
  private lastMouseX = 0;
  private lastMouseY = 0;
  private targetEl: HTMLElement | null = null;

  public onPerspectiveChange?: (mode: PerspectiveMode) => void;
  public onPauseRequested?: () => void;
  public onPointerLockChange?: (locked: boolean) => void;
  public onPickupRequested?: () => void;
  public onToggleInventory?: () => void;
  public onReloadRequested?: () => void;
  public onSwitchWeaponSlot?: (slot: 0 | 1) => void;
  public onCycleWeapon?: () => void;
  public onToggleFireMode?: () => void;
  public onToggleDoor?: () => void;
  public onToggleMap?: () => void;

  public attach(element: HTMLElement): () => void {
    this.targetEl = element;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }

      this.keys.add(e.code);

      if (e.code === 'Space') {
        this.jumpQueued = true;
      } else if (e.code === 'KeyC' && !e.repeat) {
        this.crouch = !this.crouch;
      } else if (e.code === 'KeyV' && !e.repeat) {
        this.togglePerspective();
      } else if (e.code === 'KeyF' && !e.repeat) {
        this.onPickupRequested?.();
      } else if (e.code === 'KeyR' && !e.repeat) {
        this.onReloadRequested?.();
      } else if (e.code === 'Digit1' && !e.repeat) {
        this.onSwitchWeaponSlot?.(0);
      } else if (e.code === 'Digit2' && !e.repeat) {
        this.onSwitchWeaponSlot?.(1);
      } else if (e.code === 'KeyQ' && !e.repeat) {
        this.onCycleWeapon?.();
      } else if (e.code === 'KeyB' && !e.repeat) {
        this.onToggleFireMode?.();
      } else if (e.code === 'KeyE' && !e.repeat) {
        this.onToggleDoor?.();
      } else if (e.code === 'KeyM' && !e.repeat) {
        this.onToggleMap?.();
      } else if ((e.code === 'Tab' || e.code === 'KeyI') && !e.repeat) {
        e.preventDefault();
        this.onToggleInventory?.();
      } else if (e.code === 'Escape') {
        this.onPauseRequested?.();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      this.keys.delete(e.code);
    };

    const onBlur = () => {
      this.keys.clear();
      this.touchMoveX = 0;
      this.touchMoveZ = 0;
      this.touchSprint = false;
      this.touchWalk = false;
      this.touchAds = false;
      this.mouseAds = false;
      this.touchFire = false;
      this.mouseFire = false;
      this.mouseDragActive = false;
    };

    const onMouseDown = (e: MouseEvent) => {
      if (e.target !== this.targetEl) return;
      if (e.button === 0) {
        if (this.pointerLocked) {
          this.mouseFire = true;
          this.fireJustPressed = true;
        } else {
          // Click-and-drag camera look when pointer lock is unavailable
          this.mouseDragActive = true;
          this.lastMouseX = e.clientX;
          this.lastMouseY = e.clientY;
          this.mouseFire = true;
          this.fireJustPressed = true;
        }
      } else if (e.button === 2) {
        this.mouseAds = true;
      }
    };

    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 0) {
        this.mouseFire = false;
        this.mouseDragActive = false;
      } else if (e.button === 2) {
        this.mouseAds = false;
      }
    };

    const onContextMenu = (e: MouseEvent) => {
      if (e.target === this.targetEl) {
        e.preventDefault();
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (e.target === this.targetEl && Math.abs(e.deltaY) > 4) {
        this.onCycleWeapon?.();
      }
    };

    const onMouseMove = (e: MouseEvent) => {
      const adsScale = this.mouseAds || this.touchAds ? 0.55 : 1.0;
      const sens = 0.0022 * this.sensitivity * adsScale;
      if (this.pointerLocked) {
        this.yaw -= e.movementX * sens;
        this.pitch = Math.max(-1.38, Math.min(1.38, this.pitch - e.movementY * sens));
      } else if (this.mouseDragActive) {
        const dx = e.clientX - this.lastMouseX;
        const dy = e.clientY - this.lastMouseY;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
        this.yaw -= dx * sens * 1.35;
        this.pitch = Math.max(-1.38, Math.min(1.38, this.pitch - dy * sens * 1.35));
      }
    };

    const onPointerLockChange = () => {
      this.pointerLocked = document.pointerLockElement === this.targetEl;
      if (this.pointerLocked) {
        this.mouseDragActive = false;
      }
      this.onPointerLockChange?.(this.pointerLocked);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    element.addEventListener('mousedown', onMouseDown);
    element.addEventListener('contextmenu', onContextMenu);
    element.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('mouseup', onMouseUp);
    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('pointerlockchange', onPointerLockChange);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      element.removeEventListener('mousedown', onMouseDown);
      element.removeEventListener('contextmenu', onContextMenu);
      element.removeEventListener('wheel', onWheel);
      window.removeEventListener('mouseup', onMouseUp);
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      if (document.pointerLockElement === this.targetEl) {
        document.exitPointerLock();
      }
      this.targetEl = null;
    };
  }

  public requestPointerLock(): void {
    if (this.targetEl && document.pointerLockElement !== this.targetEl) {
      try {
        void this.targetEl.requestPointerLock?.();
      } catch {
        // Ignore on unsupported browsers
      }
    }
  }

  public exitPointerLock(): void {
    if (document.pointerLockElement) {
      try {
        document.exitPointerLock();
      } catch {
        // Ignore
      }
    }
  }

  public isPointerLocked(): boolean {
    return this.pointerLocked;
  }

  public setSensitivity(val: number): void {
    this.sensitivity = Math.max(0.3, Math.min(2.5, val));
  }

  public setYawPitch(yaw: number, pitch: number): void {
    this.yaw = yaw;
    this.pitch = Math.max(-1.38, Math.min(1.38, pitch));
  }

  public applyRecoil(pitchKickRad: number, yawKickRad: number): void {
    this.pitch = Math.max(-1.38, Math.min(1.38, this.pitch + pitchKickRad));
    this.yaw += yawKickRad;
  }

  public setPerspective(mode: PerspectiveMode): void {
    if (this.perspective !== mode) {
      this.perspective = mode;
      this.onPerspectiveChange?.(mode);
    }
  }

  public togglePerspective(): PerspectiveMode {
    const next: PerspectiveMode = this.perspective === 'tpp' ? 'fpp' : 'tpp';
    this.perspective = next;
    this.onPerspectiveChange?.(next);
    return next;
  }

  public getPerspective(): PerspectiveMode {
    return this.perspective;
  }

  public setTouchMove(x: number, z: number, autoSprint = false, slowWalk = false): void {
    this.touchMoveX = Math.max(-1, Math.min(1, x));
    this.touchMoveZ = Math.max(-1, Math.min(1, z));
    this.touchSprint = autoSprint;
    this.touchWalk = slowWalk;
  }

  public addTouchLookDelta(dx: number, dy: number): void {
    const adsScale = this.mouseAds || this.touchAds ? 0.55 : 1.0;
    const sens = 0.0042 * this.sensitivity * adsScale;
    this.yaw -= dx * sens;
    this.pitch = Math.max(-1.38, Math.min(1.38, this.pitch - dy * sens));
  }

  public setTouchFire(active: boolean): void {
    if (active && !this.touchFire) {
      this.fireJustPressed = true;
    }
    this.touchFire = active;
  }

  public setTouchAds(active: boolean): void {
    this.touchAds = active;
  }

  public toggleTouchAds(): boolean {
    this.touchAds = !this.touchAds;
    return this.touchAds;
  }

  public getAds(): boolean {
    return this.mouseAds || this.touchAds;
  }

  public triggerJump(): void {
    this.jumpQueued = true;
  }

  public toggleCrouch(): boolean {
    this.crouch = !this.crouch;
    return this.crouch;
  }

  public setCrouch(crouching: boolean): void {
    this.crouch = crouching;
  }

  public getCrouch(): boolean {
    return this.crouch;
  }

  public setTouchSprint(active: boolean): void {
    this.touchSprint = active;
  }

  public peekState(): { yaw: number; pitch: number; perspective: PerspectiveMode; ads: boolean } {
    return {
      yaw: this.yaw,
      pitch: this.pitch,
      perspective: this.perspective,
      ads: this.mouseAds || this.touchAds,
    };
  }

  public sample(): InputSnapshot {
    const kbX =
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
    const kbZ =
      (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);

    const moveX = Math.abs(this.touchMoveX) > 0.05 ? this.touchMoveX : kbX;
    const moveZ = Math.abs(this.touchMoveZ) > 0.05 ? this.touchMoveZ : kbZ;

    const ads = this.mouseAds || this.touchAds;
    const kbSprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const kbWalk = this.keys.has('AltLeft') || this.keys.has('AltRight');
    const sprint = (kbSprint || this.touchSprint) && moveZ > 0.25 && !this.crouch && !ads;
    const walk = (kbWalk || this.touchWalk) && !sprint;

    const jump = this.jumpQueued;
    this.jumpQueued = false;

    const justFired = this.fireJustPressed;
    this.fireJustPressed = false;

    return {
      moveX,
      moveZ,
      yaw: this.yaw,
      pitch: this.pitch,
      sprint,
      walk,
      jump,
      crouch: this.crouch,
      ads,
      fireHeld: this.mouseFire || this.touchFire,
      fireJustPressed: justFired,
      perspective: this.perspective,
    };
  }
}
