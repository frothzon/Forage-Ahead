import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({
  default: {
    WEBGL: 2,
    Scene: class Scene {},
    BlendModes: { ADD: 1, MULTIPLY: 2 },
    GameObjects: {
      Container: class Container {},
    },
    Renderer: {
      WebGL: {
        Pipelines: {
          MultiPipeline: class MultiPipeline {},
          PostFXPipeline: class PostFXPipeline {},
        },
        WebGLRenderer: class WebGLRenderer {},
      },
    },
    Math: {
      Vector2: class Vector2 {
        public x = 0;
        public y = 0;
        constructor(x = 0, y = 0) {
          this.x = x;
          this.y = y;
        }
      },
      Clamp: (v: number, min: number, max: number) => Math.max(min, Math.min(max, v)),
      Between: (min: number) => min,
      Linear: (a: number, b: number, t: number) => a + (b - a) * t,
    },
    Utils: {
      Array: {
        GetRandom: <T>(arr: T[]) => arr[0],
      },
    },
  },
}));

import { gamepadManager } from '../src/core/GamepadManager';
import { gameState } from '../src/core/GameState';
import { SFX } from '../src/core/SoundFX';
import {
  isTitleSelectionInputBlocked,
  shouldCloseSettingsBackdropClick,
  TITLE_MODAL_BLOCKED_POINTER_EVENTS,
  TitleScene,
} from '../src/scenes/TitleScene';

/* -------------------------------------------------------------------------- */
/* Lightweight DOM Harness with Capture/Bubble Propagation & Event Tracking   */
/* -------------------------------------------------------------------------- */

interface MockDomEvent {
  type: string;
  target?: unknown;
  currentTarget?: unknown;
  key?: string;
  defaultPrevented: boolean;
  cancelBubble: boolean;
  immediateStopped: boolean;
  preventDefault: () => void;
  stopPropagation: () => void;
  stopImmediatePropagation: () => void;
}

function createMockDomEvent(
  type: string,
  extra: Partial<Pick<MockDomEvent, 'key' | 'target'>> = {},
): MockDomEvent {
  const evt: MockDomEvent = {
    type,
    target: extra.target,
    key: extra.key,
    defaultPrevented: false,
    cancelBubble: false,
    immediateStopped: false,
    preventDefault() {
      evt.defaultPrevented = true;
    },
    stopPropagation() {
      evt.cancelBubble = true;
    },
    stopImmediatePropagation() {
      evt.cancelBubble = true;
      evt.immediateStopped = true;
    },
  };
  return evt;
}

type ListenerEntry = { fn: (e: MockDomEvent) => void; capture: boolean };

class MockClassList {
  private set = new Set<string>();
  constructor(private owner: MockElement) {}
  syncFromClassName(name: string): void {
    this.set = new Set(name.split(/\s+/).filter(Boolean));
  }
  add(...tokens: string[]): void {
    tokens.forEach((t) => this.set.add(t));
    this.owner._syncClassName([...this.set].join(' '));
  }
  remove(...tokens: string[]): void {
    tokens.forEach((t) => this.set.delete(t));
    this.owner._syncClassName([...this.set].join(' '));
  }
  contains(token: string): boolean {
    return this.set.has(token);
  }
}

class MockNode {
  public children: MockNode[] = [];
  public parentNode: MockNode | null = null;
  protected _text = '';

  appendChild<T extends MockNode>(child: T): T {
    if (child.parentNode) {
      child.parentNode.children = child.parentNode.children.filter((c) => c !== child);
    }
    child.parentNode = this;
    this.children.push(child);
    return child;
  }

  remove(): void {
    if (!this.parentNode) return;
    this.parentNode.children = this.parentNode.children.filter((c) => c !== this);
    this.parentNode = null;
  }
}

const VOID_TAGS = new Set(['input', 'img', 'br', 'hr']);

class MockElement extends MockNode {
  public tagName: string;
  public id = '';
  public style: Record<string, string> = {};
  public dataset: Record<string, string> = {};
  public attributes: Record<string, string> = {};
  public inert = false;
  public disabled = false;
  public value = '50';
  public type = '';
  public classList: MockClassList;
  public focused = false;
  private _className = '';
  private listeners = new Map<string, ListenerEntry[]>();

  constructor(tagName: string) {
    super();
    this.tagName = tagName.toUpperCase();
    this.classList = new MockClassList(this);
  }

  get className(): string {
    return this._className;
  }

  set className(val: string) {
    this._className = val;
    this.classList.syncFromClassName(val);
  }

  _syncClassName(val: string): void {
    this._className = val;
  }

  get textContent(): string {
    if (this.children.length === 0) return this._text;
    return this.children
      .map((c) => (c instanceof MockElement ? c.textContent : ''))
      .join('');
  }

  set textContent(val: string | null) {
    this.children = [];
    this._text = val ?? '';
  }

  get innerHTML(): string {
    return this._text;
  }

  set innerHTML(html: string) {
    this.children = [];
    this._text = html;
    parseHtmlInto(this, html);
  }

  focus(): void {
    this.focused = true;
  }

  setAttribute(name: string, value: string): void {
    this.attributes[name] = value;
  }

  removeAttribute(name: string): void {
    delete this.attributes[name];
  }

  getAttribute(name: string): string | null {
    return this.attributes[name] ?? null;
  }

  addEventListener(
    type: string,
    fn: (e: MockDomEvent) => void,
    options?: boolean | { capture?: boolean },
  ): void {
    const capture = typeof options === 'boolean' ? options : Boolean(options?.capture);
    const list = this.listeners.get(type) ?? [];
    list.push({ fn, capture });
    this.listeners.set(type, list);
  }

  removeEventListener(
    type: string,
    fn: (e: MockDomEvent) => void,
    options?: boolean | { capture?: boolean },
  ): void {
    const capture = typeof options === 'boolean' ? options : Boolean(options?.capture);
    const list = this.listeners.get(type);
    if (!list) return;
    this.listeners.set(
      type,
      list.filter((entry) => entry.fn !== fn || entry.capture !== capture),
    );
  }

  _getListeners(type: string, capture: boolean): Array<(e: MockDomEvent) => void> {
    return (this.listeners.get(type) ?? [])
      .filter((entry) => entry.capture === capture)
      .map((entry) => entry.fn);
  }

  querySelectorAll(selector: string): MockElement[] {
    const out: MockElement[] = [];
    const visit = (node: MockNode): void => {
      for (const child of node.children) {
        if (child instanceof MockElement) {
          if (matchesSelector(child, selector)) out.push(child);
          visit(child);
        }
      }
    };
    visit(this);
    return out;
  }

  querySelector(selector: string): MockElement | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }
}

function toCamelDatasetKey(attr: string): string {
  return attr
    .slice('data-'.length)
    .replace(/-([a-z])/g, (_, ch: string) => ch.toUpperCase());
}

function parseHtmlInto(root: MockElement, html: string): void {
  const stack: MockElement[] = [root];
  const tagRe = /<\/?([a-zA-Z0-9-]+)([^>]*)>/g;
  let match: RegExpExecArray | null;

  while ((match = tagRe.exec(html)) !== null) {
    const full = match[0];
    const tag = match[1].toLowerCase();
    const attrsRaw = match[2] ?? '';

    if (full.startsWith('</')) {
      if (stack.length > 1) stack.pop();
      continue;
    }

    const el = new MockElement(tag);
    const attrRe = /([a-zA-Z0-9_-]+)(?:="([^"]*)")?/g;
    let am: RegExpExecArray | null;
    while ((am = attrRe.exec(attrsRaw)) !== null) {
      const name = am[1];
      const val = am[2] ?? '';
      if (name === 'id') el.id = val;
      else if (name === 'class') el.className = val;
      else if (name === 'type') el.type = val;
      else if (name === 'value') el.value = val;
      else if (name === 'disabled') el.disabled = true;
      else if (name.startsWith('data-')) {
        el.dataset[toCamelDatasetKey(name)] = val;
        el.attributes[name] = val;
      } else {
        el.attributes[name] = val;
      }
    }

    stack[stack.length - 1].appendChild(el);
    if (!full.endsWith('/>') && !VOID_TAGS.has(tag)) {
      stack.push(el);
    }
  }
}

function matchesSelector(el: MockElement, selector: string): boolean {
  if (selector.startsWith('#')) return el.id === selector.slice(1);
  if (selector.startsWith('.')) return el.classList.contains(selector.slice(1));
  const attrVal = /^\[([a-zA-Z0-9_-]+)="([^"]+)"\]$/.exec(selector);
  if (attrVal) {
    return el.attributes[attrVal[1]] === attrVal[2];
  }
  const attrPresence = /^\[([a-zA-Z0-9_-]+)\]$/.exec(selector);
  if (attrPresence) {
    return attrPresence[1] in el.attributes;
  }
  return el.tagName === selector.toUpperCase();
}

interface MockDomEnv {
  gameContainer: MockElement;
  hudRoot: MockElement;
  dispatchOnElement: (el: MockElement, type: string, extra?: Partial<MockDomEvent>) => MockDomEvent;
  dispatchWindowKey: (key: string) => MockDomEvent;
  addWindowListener: (type: string, fn: (e: MockDomEvent) => void, capture?: boolean) => void;
  cleanup: () => void;
}

function installDomEnv(): MockDomEnv {
  const prevDoc = (globalThis as Record<string, unknown>).document;
  const prevWin = (globalThis as Record<string, unknown>).window;
  const prevRaf = (globalThis as Record<string, unknown>).requestAnimationFrame;
  const prevCaf = (globalThis as Record<string, unknown>).cancelAnimationFrame;

  const head = new MockElement('head');
  const body = new MockElement('body');
  const app = new MockElement('div');
  app.id = 'app';
  const gameContainer = new MockElement('div');
  gameContainer.id = 'game-container';
  const hudRoot = new MockElement('div');
  hudRoot.id = 'hud-root';
  app.appendChild(gameContainer);
  app.appendChild(hudRoot);
  body.appendChild(app);

  const findById = (root: MockNode, id: string): MockElement | null => {
    for (const child of root.children) {
      if (child instanceof MockElement) {
        if (child.id === id) return child;
        const nested = findById(child, id);
        if (nested) return nested;
      }
    }
    return null;
  };

  const doc = {
    head,
    body,
    createElement: (tag: string) => new MockElement(tag),
    getElementById: (id: string) => findById(body, id) ?? findById(head, id),
  };

  const winListeners = new Map<string, ListenerEntry[]>();
  const win = {
    innerWidth: 1280,
    innerHeight: 720,
    setInterval: vi.fn(() => 1),
    clearInterval: vi.fn(),
    addEventListener: (
      type: string,
      fn: (e: MockDomEvent) => void,
      options?: boolean | { capture?: boolean },
    ) => {
      const capture = typeof options === 'boolean' ? options : Boolean(options?.capture);
      const list = winListeners.get(type) ?? [];
      list.push({ fn, capture });
      winListeners.set(type, list);
    },
    removeEventListener: (
      type: string,
      fn: (e: MockDomEvent) => void,
      options?: boolean | { capture?: boolean },
    ) => {
      const capture = typeof options === 'boolean' ? options : Boolean(options?.capture);
      const list = winListeners.get(type);
      if (!list) return;
      winListeners.set(
        type,
        list.filter((entry) => entry.fn !== fn || entry.capture !== capture),
      );
    },
  };

  (globalThis as Record<string, unknown>).document = doc;
  (globalThis as Record<string, unknown>).window = win;
  (globalThis as Record<string, unknown>).requestAnimationFrame = undefined;
  (globalThis as Record<string, unknown>).cancelAnimationFrame = undefined;

  const dispatchWindowPhase = (evt: MockDomEvent, capture: boolean) => {
    const entries = (winListeners.get(evt.type) ?? []).filter((e) => e.capture === capture);
    for (const entry of entries) {
      if (evt.immediateStopped) break;
      evt.currentTarget = win;
      entry.fn(evt);
    }
  };

  const dispatchOnElement = (
    el: MockElement,
    type: string,
    extra: Partial<MockDomEvent> = {},
  ): MockDomEvent => {
    const evt = createMockDomEvent(type, { target: el, ...extra });
    const path: MockElement[] = [];
    let cur: MockNode | null = el;
    while (cur instanceof MockElement) {
      path.unshift(cur);
      cur = cur.parentNode;
    }

    // Capture phase: window -> ancestors -> target
    dispatchWindowPhase(evt, true);
    for (const node of path) {
      if (evt.cancelBubble || evt.immediateStopped) break;
      for (const fn of node._getListeners(type, true)) {
        if (evt.immediateStopped) break;
        evt.currentTarget = node;
        fn(evt);
      }
    }

    // Bubble phase: target -> ancestors -> window
    if (!evt.cancelBubble && !evt.immediateStopped) {
      for (let i = path.length - 1; i >= 0; i--) {
        if (evt.cancelBubble || evt.immediateStopped) break;
        const node = path[i];
        for (const fn of node._getListeners(type, false)) {
          if (evt.immediateStopped) break;
          evt.currentTarget = node;
          fn(evt);
        }
      }
      if (!evt.cancelBubble && !evt.immediateStopped) {
        dispatchWindowPhase(evt, false);
      }
    }

    return evt;
  };

  const dispatchWindowKey = (key: string): MockDomEvent => {
    const evt = createMockDomEvent('keydown', { key, target: win });
    dispatchWindowPhase(evt, true);
    if (!evt.cancelBubble && !evt.immediateStopped) {
      dispatchWindowPhase(evt, false);
    }
    return evt;
  };

  return {
    gameContainer,
    hudRoot,
    dispatchOnElement,
    dispatchWindowKey,
    addWindowListener: (type, fn, capture = false) => win.addEventListener(type, fn, capture),
    cleanup: () => {
      (globalThis as Record<string, unknown>).document = prevDoc;
      (globalThis as Record<string, unknown>).window = prevWin;
      (globalThis as Record<string, unknown>).requestAnimationFrame = prevRaf;
      (globalThis as Record<string, unknown>).cancelAnimationFrame = prevCaf;
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Mock Phaser GameObject + Scene Factory for TitleScene                      */
/* -------------------------------------------------------------------------- */

interface MockPhaserObject {
  kind: string;
  text?: string;
  texture?: string;
  list?: MockPhaserObject[];
  input: { enabled: boolean; dragState: number } | null;
  setOrigin: () => MockPhaserObject;
  setScale: () => MockPhaserObject;
  setDepth: () => MockPhaserObject;
  setAlpha: () => MockPhaserObject;
  setPosition: () => MockPhaserObject;
  setAngle: () => MockPhaserObject;
  setVisible: () => MockPhaserObject;
  setTint: () => MockPhaserObject;
  clearTint: () => MockPhaserObject;
  setTexture: (key: string) => MockPhaserObject;
  setText: (txt: string) => MockPhaserObject;
  play: () => MockPhaserObject;
  setInteractive: () => MockPhaserObject;
  add: (items: MockPhaserObject | MockPhaserObject[]) => MockPhaserObject;
  removeAll: () => MockPhaserObject;
  on: (event: string, fn: (...args: unknown[]) => void) => MockPhaserObject;
  emit: (event: string, ...args: unknown[]) => void;
  active: boolean;
}

function createMockPhaserObject(kind: string, initialText?: string): MockPhaserObject {
  const listeners = new Map<string, Array<(...args: unknown[]) => void>>();
  const obj: MockPhaserObject = {
    kind,
    text: initialText,
    input: null,
    active: true,
    setOrigin: () => obj,
    setScale: () => obj,
    setDepth: () => obj,
    setAlpha: () => obj,
    setPosition: () => obj,
    setAngle: () => obj,
    setVisible: () => obj,
    setTint: () => obj,
    clearTint: () => obj,
    setTexture: (key: string) => {
      obj.texture = key;
      return obj;
    },
    setText: (txt: string) => {
      obj.text = txt;
      return obj;
    },
    play: () => obj,
    setInteractive: () => {
      obj.input = { enabled: true, dragState: 0 };
      return obj;
    },
    add: (items) => {
      if (!obj.list) obj.list = [];
      if (Array.isArray(items)) obj.list.push(...items);
      else obj.list.push(items);
      return obj;
    },
    removeAll: () => {
      obj.list = [];
      return obj;
    },
    on: (event, fn) => {
      const arr = listeners.get(event) ?? [];
      arr.push(fn);
      listeners.set(event, arr);
      return obj;
    },
    emit: (event, ...args) => {
      for (const fn of listeners.get(event) ?? []) {
        fn(...args);
      }
    },
  };
  return obj;
}

function createConfiguredTitleScene(): {
  scene: TitleScene;
  menuContainer: MockPhaserObject;
  inputState: {
    enabled: boolean;
    keyboard: { enabled: boolean; once: ReturnType<typeof vi.fn>; off: ReturnType<typeof vi.fn> };
    enable: ReturnType<typeof vi.fn>;
    disable: ReturnType<typeof vi.fn>;
    resetCursor: ReturnType<typeof vi.fn>;
  };
} {
  const scene = new TitleScene();
  const menuContainer = createMockPhaserObject('container');
  menuContainer.list = [];

  const inputState = {
    enabled: true,
    keyboard: {
      enabled: true,
      once: vi.fn(),
      off: vi.fn(),
    },
    enable: vi.fn((go: MockPhaserObject) => {
      if (go.input) go.input.enabled = true;
    }),
    disable: vi.fn((go: MockPhaserObject) => {
      if (go.input) go.input.enabled = false;
    }),
    resetCursor: vi.fn(),
  };

  Object.assign(scene, {
    scale: { width: 1280, height: 720 },
    input: inputState,
    tweens: {
      killTweensOf: vi.fn(),
      add: vi.fn(),
      chain: vi.fn(),
    },
    textures: { exists: () => false },
    anims: { exists: () => false },
    time: { delayedCall: vi.fn() },
    add: {
      text: (_x: number, _y: number, txt: string) => createMockPhaserObject('text', txt),
      image: (_x: number, _y: number, key: string) => {
        const img = createMockPhaserObject('image');
        img.texture = key;
        return img;
      },
      sprite: () => createMockPhaserObject('sprite'),
      nineslice: () => createMockPhaserObject('nineslice'),
      container: () => {
        const c = createMockPhaserObject('container');
        c.list = [];
        return c;
      },
    },
    menuContainer,
  });

  return { scene, menuContainer, inputState };
}

function collectInteractiveObjects(root: MockPhaserObject): MockPhaserObject[] {
  const out: MockPhaserObject[] = [];
  const visit = (obj: MockPhaserObject) => {
    if (obj.input) out.push(obj);
    if (Array.isArray(obj.list)) obj.list.forEach(visit);
  };
  visit(root);
  return out;
}

function findButtonByLabel(root: MockPhaserObject, label: string): MockPhaserObject | null {
  for (const child of root.list ?? []) {
    if (child.kind === 'container' && child.list) {
      const hasLabel = child.list.some((c) => c.kind === 'text' && c.text === label);
      if (hasLabel) {
        return child.list.find((c) => c.input !== null) ?? null;
      }
      const nested = findButtonByLabel(child, label);
      if (nested) return nested;
    }
  }
  return null;
}

function clickSproutButton(btnBg: MockPhaserObject): void {
  btnBg.emit('pointerdown');
  btnBg.emit('pointerup');
}

/* -------------------------------------------------------------------------- */
/* Test Suite                                                                 */
/* -------------------------------------------------------------------------- */

describe('TitleScene Settings Modal Input Isolation', () => {
  let dom: MockDomEnv;

  beforeEach(() => {
    dom = installDomEnv();
    gameState.reset('Beastmaster');
    vi.spyOn(SFX, 'playUiClick').mockImplementation(() => {});
    vi.spyOn(SFX, 'playUiOpen').mockImplementation(() => {});
    vi.spyOn(SFX, 'playUiClose').mockImplementation(() => {});
    vi.spyOn(SFX, 'playHotbarSelect').mockImplementation(() => {});
    vi.spyOn(SFX, 'playPortalWarp').mockImplementation(() => {});
  });

  afterEach(() => {
    gamepadManager.cancelCapture();
    dom.cleanup();
    vi.restoreAllMocks();
  });

  describe('Pure helper guards', () => {
    it('blocks title selection while Settings modal or transition is active', () => {
      expect(isTitleSelectionInputBlocked(false, false)).toBe(false);
      expect(isTitleSelectionInputBlocked(true, false)).toBe(true);
      expect(isTitleSelectionInputBlocked(false, true)).toBe(true);
      expect(isTitleSelectionInputBlocked(true, true)).toBe(true);
    });

    it('closes backdrop click only on direct overlay target when not dragging from inside or capturing gamepad', () => {
      const overlay = {};
      const innerChild = {};
      expect(shouldCloseSettingsBackdropClick(overlay, overlay, false, false)).toBe(true);
      expect(shouldCloseSettingsBackdropClick(innerChild, overlay, false, false)).toBe(false);
      expect(shouldCloseSettingsBackdropClick(overlay, overlay, true, false)).toBe(false);
      expect(shouldCloseSettingsBackdropClick(overlay, overlay, false, true)).toBe(false);
      expect(shouldCloseSettingsBackdropClick(overlay, null, false, false)).toBe(false);
    });
  });

  describe('TitleScene modal isolation & restoration', () => {
    it('blocks Phaser canvas, DOM container, window pointer bubbling, and selection handlers while Settings is open', () => {
      const { scene, menuContainer, inputState } = createConfiguredTitleScene();

      // Seed Slot 1 with an existing save so play/copy/erase buttons exist; Slots 2 & 3 stay empty.
      vi.spyOn(gameState, 'peekSaveSummary').mockImplementation((slot) =>
        slot === 0
          ? {
              slot: 0,
              heroClass: 'Gladiator',
              level: 3,
              hp: 100,
              maxHp: 120,
              coins: 50,
              islands: 2,
              dungeonsCleared: 1,
              voidSpireFloor: 0,
              savedAt: 1,
            }
          : null,
      );
      const loadSpy = vi.spyOn(gameState, 'load').mockReturnValue(false);
      const deleteSpy = vi.spyOn(gameState, 'deleteSlot').mockImplementation(() => {});
      const copySpy = vi.spyOn(gameState, 'copySlot').mockReturnValue(true);

      // Spy on Phaser-style window listeners that would normally intercept clicks outside <canvas>
      const windowLeaks: string[] = [];
      for (const evtName of TITLE_MODAL_BLOCKED_POINTER_EVENTS) {
        dom.addWindowListener(evtName, () => windowLeaks.push(evtName));
      }

      (scene as unknown as { showFileSelectMenu: (e?: string) => void }).showFileSelectMenu('instant');
      const settingsBtn = findButtonByLabel(menuContainer, '⚙ SETTINGS');
      expect(settingsBtn).not.toBeNull();

      // Open Settings
      clickSproutButton(settingsBtn!);
      expect(scene.isSettingsModalOpen()).toBe(true);
      expect(inputState.enabled).toBe(false);
      expect(inputState.keyboard.enabled).toBe(false);
      expect(inputState.resetCursor).toHaveBeenCalled();
      expect(dom.gameContainer.style.pointerEvents).toBe('none');
      expect(dom.gameContainer.inert).toBe(true);

      const overlay = dom.hudRoot.querySelector('#title-settings-overlay');
      const windowEl = dom.hudRoot.querySelector('#title-settings-window');
      const presetBtn = dom.hudRoot.querySelector('[data-settings-preset="low"]');
      expect(overlay).not.toBeNull();
      expect(windowEl).not.toBeNull();
      expect(presetBtn).not.toBeNull();
      expect(windowEl!.focused).toBe(true);

      // Every interactive Phaser object on the selection screen must be disabled
      for (const interactive of collectInteractiveObjects(menuContainer)) {
        expect(interactive.input?.enabled).toBe(false);
      }

      // Clicking/touching inside the Settings panel must NEVER bubble to window
      for (const evtName of ['pointerdown', 'mousedown', 'touchstart', 'pointerup', 'mouseup', 'touchend', 'click']) {
        dom.dispatchOnElement(presetBtn!, evtName);
      }
      // Pressing down on the backdrop must NEVER bubble to window either
      for (const evtName of ['pointerdown', 'mousedown', 'touchstart', 'pointerup', 'mouseup', 'touchend']) {
        dom.dispatchOnElement(overlay!, evtName);
      }
      expect(windowLeaks).toEqual([]);
      expect(scene.isSettingsModalOpen()).toBe(true);

      // Even if a Phaser GameObject handler behind Settings is somehow invoked, it must no-op
      const showClassSpy = vi.spyOn(
        scene as unknown as { showClassSelectMenu: (slot: number) => void },
        'showClassSelectMenu',
      );
      const copyBtn = findButtonByLabel(menuContainer, 'COPY');
      const eraseBtn = findButtonByLabel(menuContainer, 'ERASE');
      const emptyCard = menuContainer.list!.find((c) => c.kind === 'nineslice' && c.input !== null);
      const occupiedPlayBtn = menuContainer.list!.find(
        (c) => c.kind === 'image' && c.texture === 'sprout_ui/buttons/btn_wide_play_normal',
      );

      expect(copyBtn).not.toBeNull();
      expect(eraseBtn).not.toBeNull();
      expect(emptyCard).not.toBeNull();
      expect(occupiedPlayBtn).not.toBeNull();

      occupiedPlayBtn!.emit('pointerdown');
      clickSproutButton(copyBtn!);
      clickSproutButton(eraseBtn!);
      emptyCard!.emit('pointerdown');

      expect(loadSpy).not.toHaveBeenCalled();
      expect(copySpy).not.toHaveBeenCalled();
      expect(deleteSpy).not.toHaveBeenCalled();
      expect(showClassSpy).not.toHaveBeenCalled();

      // Rebuilding menu on resize while Settings is open keeps new children input-disabled
      (scene as unknown as { showFileSelectMenu: (e?: string) => void }).showFileSelectMenu('instant');
      for (const interactive of collectInteractiveObjects(menuContainer)) {
        expect(interactive.input?.enabled).toBe(false);
      }

      // Close via Close button: stops propagation/default and cleanly restores interaction
      const closeBtn = dom.hudRoot.querySelector('#title-settings-close');
      expect(closeBtn).not.toBeNull();
      const closeClick = dom.dispatchOnElement(closeBtn!, 'click');
      expect(closeClick.defaultPrevented).toBe(true);
      expect(closeClick.cancelBubble).toBe(true);
      expect(windowLeaks).toEqual([]);

      expect(scene.isSettingsModalOpen()).toBe(false);
      expect(dom.hudRoot.querySelector('#title-settings-overlay')).toBeNull();
      expect(inputState.enabled).toBe(true);
      expect(inputState.keyboard.enabled).toBe(true);
      expect(dom.gameContainer.style.pointerEvents).toBe('');
      expect(dom.gameContainer.inert).toBe(false);
      for (const interactive of collectInteractiveObjects(menuContainer)) {
        expect(interactive.input?.enabled).toBe(true);
      }

      // Selection works normally again after closing Settings
      const freshEmptyCard = menuContainer.list!.filter((c) => c.kind === 'nineslice' && c.input !== null)[1];
      freshEmptyCard.emit('pointerdown');
      expect(showClassSpy).toHaveBeenCalledTimes(1);
    });

    it('closes on direct backdrop click (not slider drag-out) and Escape without leaking to window', () => {
      const { scene, menuContainer, inputState } = createConfiguredTitleScene();
      vi.spyOn(gameState, 'peekSaveSummary').mockReturnValue(null);

      const windowClicks: MockDomEvent[] = [];
      dom.addWindowListener('click', (e) => windowClicks.push(e));

      (scene as unknown as { showFileSelectMenu: (e?: string) => void }).showFileSelectMenu('instant');
      const settingsBtn = findButtonByLabel(menuContainer, '⚙ SETTINGS');
      clickSproutButton(settingsBtn!);

      const overlay = dom.hudRoot.querySelector('#title-settings-overlay')!;
      const slider = dom.hudRoot.querySelector('#settings-master-vol')!;

      // Dragging from inside window onto backdrop must NOT close Settings
      dom.dispatchOnElement(slider, 'mousedown');
      const dragOutClick = dom.dispatchOnElement(overlay, 'click');
      expect(dragOutClick.defaultPrevented).toBe(true);
      expect(dragOutClick.cancelBubble).toBe(true);
      expect(scene.isSettingsModalOpen()).toBe(true);

      // Direct backdrop click closes Settings cleanly
      dom.dispatchOnElement(overlay, 'mousedown');
      const directClick = dom.dispatchOnElement(overlay, 'click');
      expect(directClick.defaultPrevented).toBe(true);
      expect(directClick.cancelBubble).toBe(true);
      expect(windowClicks).toEqual([]);
      expect(scene.isSettingsModalOpen()).toBe(false);
      expect(inputState.enabled).toBe(true);

      // Re-open Settings and test Escape behavior (ignored while capturing gamepad, closes otherwise)
      clickSproutButton(findButtonByLabel(menuContainer, '⚙ SETTINGS')!);
      expect(scene.isSettingsModalOpen()).toBe(true);

      vi.spyOn(gamepadManager, 'isCapturing').mockReturnValueOnce(true);
      dom.dispatchWindowKey('Escape');
      expect(scene.isSettingsModalOpen()).toBe(true);

      vi.spyOn(gamepadManager, 'isCapturing').mockReturnValue(false);
      const escEvt = dom.dispatchWindowKey('Escape');
      expect(escEvt.defaultPrevented).toBe(true);
      expect(escEvt.cancelBubble).toBe(true);
      expect(scene.isSettingsModalOpen()).toBe(false);
      expect(inputState.enabled).toBe(true);
    });

    it('guards class-select cards, back button, and start button while Settings is open', () => {
      const { scene, menuContainer } = createConfiguredTitleScene();
      (scene as unknown as { showClassSelectMenu: (slot: number) => void }).showClassSelectMenu(0);

      (scene as unknown as { openTitleSettingsModal: () => void }).openTitleSettingsModal();
      expect(scene.isSettingsModalOpen()).toBe(true);

      const classCards = menuContainer.list!.filter((c) => c.kind === 'nineslice' && c.input !== null);
      const backBtn = findButtonByLabel(menuContainer, '← BACK TO FILES');
      const startBtn = findButtonByLabel(menuContainer, 'START ADVENTURE');
      const startGameSpy = vi.spyOn(gameState, 'startNewGameWithTutorial');
      const fileMenuSpy = vi.spyOn(
        scene as unknown as { showFileSelectMenu: () => void },
        'showFileSelectMenu',
      );

      for (const card of classCards) {
        card.emit('pointerdown');
      }
      clickSproutButton(backBtn!);
      clickSproutButton(startBtn!);

      expect((scene as unknown as { selected: string }).selected).toBe('Beastmaster');
      expect(fileMenuSpy).not.toHaveBeenCalled();
      expect(startGameSpy).not.toHaveBeenCalled();

      // Closing Settings restores class selection
      dom.dispatchWindowKey('Escape');
      expect(scene.isSettingsModalOpen()).toBe(false);
      classCards[1].emit('pointerdown');
      expect((scene as unknown as { selected: string }).selected).toBe('Gladiator');
    });
  });
});
