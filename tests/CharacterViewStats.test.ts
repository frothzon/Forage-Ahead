import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({
  default: {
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
  },
}));

import { BAG_SIZE, gameState } from '../src/core/GameState';
import { SFX } from '../src/core/SoundFX';
import { ITEMS } from '../src/data/items';
import { HudController } from '../src/ui/HudController';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return [...store.keys()][index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

class MiniClassList {
  private tokens = new Set<string>();
  add(...items: string[]): void {
    items.forEach((i) => this.tokens.add(i));
  }
  remove(...items: string[]): void {
    items.forEach((i) => this.tokens.delete(i));
  }
  contains(item: string): boolean {
    return this.tokens.has(item);
  }
  toggle(item: string, force?: boolean): boolean {
    if (force === true) {
      this.tokens.add(item);
      return true;
    }
    if (force === false) {
      this.tokens.delete(item);
      return false;
    }
    if (this.tokens.has(item)) {
      this.tokens.delete(item);
      return false;
    }
    this.tokens.add(item);
    return true;
  }
}

function toCamelCase(kebab: string): string {
  return kebab.replace(/-([a-z])/g, (_, ch: string) => ch.toUpperCase());
}

class MiniElement {
  public tagName: string;
  public id = '';
  public className = '';
  public style: Record<string, string> = {};
  public dataset: Record<string, string> = {};
  public attributes: Record<string, string> = {};
  public children: MiniElement[] = [];
  public parentElement: MiniElement | null = null;
  public classList = new MiniClassList();
  public textContent = '';
  public src = '';
  public value = '';
  public onclick: ((e?: unknown) => void) | null = null;
  private _innerHTML = '';
  private parsedElements: MiniElement[] = [];

  constructor(tagName: string) {
    this.tagName = tagName.toUpperCase();
  }

  get innerHTML(): string {
    return this._innerHTML;
  }

  set innerHTML(html: string) {
    this._innerHTML = html;
    this.parsedElements = MiniElement.parseStartTags(html);
  }

  private static parseStartTags(html: string): MiniElement[] {
    const elements: MiniElement[] = [];
    const tagRe = /<([a-zA-Z0-9_-]+)([^>]*)>/g;
    const attrRe = /([a-zA-Z0-9_:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    let tagMatch: RegExpExecArray | null;
    while ((tagMatch = tagRe.exec(html)) !== null) {
      const el = new MiniElement(tagMatch[1]);
      const rawAttrs = tagMatch[2];
      let attrMatch: RegExpExecArray | null;
      attrRe.lastIndex = 0;
      while ((attrMatch = attrRe.exec(rawAttrs)) !== null) {
        const name = attrMatch[1];
        const value = attrMatch[2] ?? attrMatch[3] ?? '';
        el.attributes[name] = value;
        if (name === 'id') {
          el.id = value;
        } else if (name === 'src') {
          el.src = value;
        } else if (name === 'value') {
          el.value = value;
        } else if (name === 'class') {
          el.className = value;
          value
            .split(/\s+/)
            .filter(Boolean)
            .forEach((cls) => el.classList.add(cls));
        } else if (name.startsWith('data-')) {
          el.dataset[toCamelCase(name.slice(5))] = value;
        }
      }
      elements.push(el);
    }
    return elements;
  }

  appendChild<T extends MiniElement>(child: T): T {
    child.parentElement = this;
    this.children.push(child);
    return child;
  }

  append(...nodes: MiniElement[]): void {
    for (const n of nodes) {
      this.appendChild(n);
    }
  }

  remove(): void {
    if (!this.parentElement) return;
    this.parentElement.children = this.parentElement.children.filter((c) => c !== this);
    this.parentElement = null;
  }

  setAttribute(name: string, val: string): void {
    this.attributes[name] = val;
  }

  addEventListener(): void {}
  removeEventListener(): void {}
  closest(): MiniElement | null {
    return null;
  }

  getBoundingClientRect() {
    return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
  }

  private matchesSimpleSelector(selector: string): boolean {
    const s = selector.trim();
    if (!s) return false;
    if (s.startsWith('#')) return this.id === s.slice(1);
    if (s.startsWith('.')) return this.classList.contains(s.slice(1));
    const attrEq = /^\[([^\]=]+)=["']([^"']*)["']\]$/.exec(s);
    if (attrEq) return this.attributes[attrEq[1]] === attrEq[2];
    const attrPresence = /^\[([^\]]+)\]$/.exec(s);
    if (attrPresence) return Object.prototype.hasOwnProperty.call(this.attributes, attrPresence[1]);
    return false;
  }

  querySelectorAll<T extends MiniElement = MiniElement>(selector: string): T[] {
    const parts = selector.split(',').map((p) => p.trim());
    const results: MiniElement[] = [];
    const visit = (node: MiniElement) => {
      for (const parsed of node.parsedElements) {
        if (parts.some((p) => parsed.matchesSimpleSelector(p))) {
          results.push(parsed);
        }
      }
      for (const child of node.children) {
        if (parts.some((p) => child.matchesSimpleSelector(p))) {
          results.push(child);
        }
        visit(child);
      }
    };
    visit(this);
    return results as T[];
  }

  querySelector<T extends MiniElement = MiniElement>(selector: string): T | null {
    return this.querySelectorAll<T>(selector)[0] ?? null;
  }
}

function installHudDomHarness(): {
  hudRoot: MiniElement;
  cleanup: () => void;
} {
  const prevDoc = (globalThis as Record<string, unknown>).document;
  const prevWin = (globalThis as Record<string, unknown>).window;
  const prevRaf = (globalThis as Record<string, unknown>).requestAnimationFrame;

  const head = new MiniElement('head');
  const body = new MiniElement('body');
  const hudRoot = new MiniElement('div');
  hudRoot.id = 'hud-root';
  body.appendChild(hudRoot);

  const findById = (root: MiniElement, id: string): MiniElement | null => {
    if (root.id === id) return root;
    for (const c of root.children) {
      const found = findById(c, id);
      if (found) return found;
    }
    return null;
  };

  const doc = {
    head,
    body,
    createElement: (tag: string) => new MiniElement(tag),
    getElementById: (id: string) => findById(body, id),
    querySelectorAll: () => [],
  };

  const win = {
    innerWidth: 1280,
    innerHeight: 720,
    addEventListener: () => {},
    removeEventListener: () => {},
    setTimeout: () => 1,
    clearTimeout: () => {},
  };

  (globalThis as Record<string, unknown>).document = doc;
  (globalThis as Record<string, unknown>).window = win;
  (globalThis as Record<string, unknown>).requestAnimationFrame = () => 1;

  return {
    hudRoot,
    cleanup: () => {
      (globalThis as Record<string, unknown>).document = prevDoc;
      (globalThis as Record<string, unknown>).window = prevWin;
      (globalThis as Record<string, unknown>).requestAnimationFrame = prevRaf;
    },
  };
}

describe('Character tab View Stats button', () => {
  let dom: ReturnType<typeof installHudDomHarness>;
  let hud: HudController | null = null;

  beforeEach(() => {
    (globalThis as unknown as { localStorage: Storage }).localStorage = createMemoryStorage();
    gameState.reset('Beastmaster');
    dom = installHudDomHarness();
  });

  afterEach(() => {
    hud?.destroy();
    hud = null;
    dom.cleanup();
    vi.restoreAllMocks();
  });

  it('shows View Stats under Character Stats and switches back to Player Statistics even when all 30 bag slots are full', () => {
    const sampleItemIds = Object.keys(ITEMS).slice(0, BAG_SIZE);
    expect(sampleItemIds).toHaveLength(30);
    for (let i = 0; i < BAG_SIZE; i++) {
      gameState.bagSlots[i] = { itemId: sampleItemIds[i], count: 1 };
    }
    expect(gameState.bagSlots.filter(Boolean)).toHaveLength(30);

    const clickSfxSpy = vi.spyOn(SFX, 'playUiClick').mockImplementation(() => {});

    hud = new HudController({
      onBuyIsland: () => {},
      onSelectBuild: () => {},
      onUseHotbarItem: () => {},
      onSave: () => {},
    });

    // Opening Character tab auto-selects bag slot 0 when inventory is full
    hud.toggleModal('inventory');
    expect(dom.hudRoot.children.map((c) => c.innerHTML).join('\n')).toContain('Inventory (30/30)');

    // Click another bag slot to be certain a bag item is actively inspected
    const bagSlot5 = dom.hudRoot.querySelector('[data-bag-idx="5"]');
    expect(bagSlot5).not.toBeNull();
    bagSlot5!.onclick?.();

    const itemHtml = dom.hudRoot.children.map((c) => c.innerHTML).join('\n');
    expect(itemHtml).toContain(ITEMS[sampleItemIds[5]].name);
    expect(itemHtml).toContain('Assign to Hotbar Slot:');
    expect(itemHtml).not.toContain('Equipped Gear Bonuses');

    const viewStatsBtn = dom.hudRoot.querySelector('[data-action="view-character-stats"]');
    expect(viewStatsBtn).not.toBeNull();
    expect(viewStatsBtn!.classList.contains('primary')).toBe(true);
    expect(viewStatsBtn!.classList.contains('gold')).toBe(false);
    expect(viewStatsBtn!.attributes['aria-pressed']).toBe('false');

    // Click View Stats -> switches inspector pane to full Player Statistics
    viewStatsBtn!.onclick?.();
    expect(clickSfxSpy).toHaveBeenCalledTimes(1);

    const statsHtml = dom.hudRoot.children.map((c) => c.innerHTML).join('\n');
    expect(statsHtml).toContain('Inventory (30/30)');
    expect(statsHtml).toContain('Equipped Gear Bonuses');
    expect(statsHtml).toContain('Game &amp; Combat Stats');
    expect(statsHtml).toContain('Monsters Slayed by Name');
    expect(statsHtml).not.toContain('Assign to Hotbar Slot:');

    const activeViewStatsBtn = dom.hudRoot.querySelector('[data-action="view-character-stats"]');
    expect(activeViewStatsBtn).not.toBeNull();
    expect(activeViewStatsBtn!.classList.contains('gold')).toBe(true);
    expect(activeViewStatsBtn!.attributes['aria-pressed']).toBe('true');

    // Selecting an equipped slot leaves stats view, and clicking View Stats returns cleanly
    const weaponSlot = dom.hudRoot.querySelector('[data-equip-slot="weapon"]');
    expect(weaponSlot).not.toBeNull();
    weaponSlot!.onclick?.();
    expect(dom.hudRoot.children.map((c) => c.innerHTML).join('\n')).toContain('Unequip');

    dom.hudRoot.querySelector('[data-action="view-character-stats"]')!.onclick?.();
    expect(dom.hudRoot.children.map((c) => c.innerHTML).join('\n')).toContain('Equipped Gear Bonuses');
  });
});
