import Phaser from 'phaser';
import manifest from '../data/assetManifest.json';

export type NineSlicePresetId = keyof typeof manifest.uiNineSlices;

export type SproutPanel = Phaser.GameObjects.NineSlice | Phaser.GameObjects.Image;

// Phaser's NineSlice draws only in WebGL. Bake the same nine patches for the Canvas renderer.
function drawCanvasPanel(scene: Phaser.Scene, texture: Phaser.Textures.CanvasTexture, preset: NineSlicePresetId): void {
  const spec = manifest.uiNineSlices[preset];
  const frame = scene.textures.getFrame(spec.key);
  const sx = [0, spec.left, frame.cutWidth - spec.right, frame.cutWidth];
  const sy = [0, spec.top, frame.cutHeight - spec.bottom, frame.cutHeight];
  const dx = [0, spec.left, texture.width - spec.right, texture.width];
  const dy = [0, spec.top, texture.height - spec.bottom, texture.height];
  const ctx = texture.context;
  ctx.clearRect(0, 0, texture.width, texture.height);
  ctx.imageSmoothingEnabled = false;
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      if (sx[col + 1] <= sx[col] || sy[row + 1] <= sy[row]) continue;
      ctx.drawImage(frame.source.image as CanvasImageSource,
        frame.cutX + sx[col], frame.cutY + sy[row], sx[col + 1] - sx[col], sy[row + 1] - sy[row],
        dx[col], dy[row], dx[col + 1] - dx[col], dy[row + 1] - dy[row]);
    }
  }
}
export function addSproutNineSlice(
  scene: Phaser.Scene,
  x: number,
  y: number,
  width: number,
  height: number,
  preset: NineSlicePresetId,
  scale = 2,
): SproutPanel {
  const spec = manifest.uiNineSlices[preset];
  const w = Math.max(spec.left + spec.right + 4, Math.round(width / scale));
  const h = Math.max(spec.top + spec.bottom + 4, Math.round(height / scale));
  if (scene.game?.renderer && scene.game.renderer.type === Phaser.CANVAS) {
    const key = 'sprout-panel-' + Phaser.Utils.String.UUID();
    const texture = scene.textures.createCanvas(key, w, h)!;
    drawCanvasPanel(scene, texture, preset);
    const panel = scene.add.image(x, y, key).setScale(scale);
    panel.once('destroy', () => scene.textures.remove(key));
    return panel;
  }
  const ns = scene.add.nineslice(
    x,
    y,
    spec.key,
    undefined,
    w,
    h,
    spec.left,
    spec.right,
    spec.top,
    spec.bottom,
  );
  ns.setScale(scale);
  return ns;
}

export interface SproutButtonOptions {
  x: number;
  y: number;
  width: number;
  height: number;
  label: string;
  variant?: 'wide' | 'light' | 'tan' | 'dark' | 'white';
  fontSize?: string;
  textColor?: string;
  iconKey?: string;
  scale?: number;
  onClick: () => void;
}

export interface SproutButtonHandle {
  container: Phaser.GameObjects.Container;
  bg: SproutPanel;
  text: Phaser.GameObjects.Text;
  setLabel: (label: string) => void;
}

export function createSproutButton(scene: Phaser.Scene, opts: SproutButtonOptions): SproutButtonHandle {
  const variant = opts.variant ?? 'light';
  const scale = opts.scale ?? 2;
  const normalPreset: NineSlicePresetId =
    variant === 'wide'
      ? 'btn_wide_normal'
      : (`btn_rect_${variant}_normal` as NineSlicePresetId);
  const pressedPreset: NineSlicePresetId =
    variant === 'wide'
      ? 'btn_wide_pressed'
      : (`btn_rect_${variant}_pressed` as NineSlicePresetId);

  const normalSpec = manifest.uiNineSlices[normalPreset];
  const pressedSpec = manifest.uiNineSlices[pressedPreset];

  const container = scene.add.container(opts.x, opts.y);
  const bg = addSproutNineSlice(scene, 0, 0, opts.width, opts.height, normalPreset, scale);
  bg.setInteractive({ useHandCursor: true });

  const defaultColor = variant === 'dark' ? '#fff6e5' : '#3b2316';
  const text = scene.add
    .text(opts.iconKey ? 8 : 0, -1, opts.label, {
      fontFamily: 'SproutLandsUI, monospace, sans-serif',
      fontSize: opts.fontSize ?? '12px',
      fontStyle: 'bold',
      color: opts.textColor ?? defaultColor,
    })
    .setOrigin(0.5);

  const children: Phaser.GameObjects.GameObject[] = [bg, text];
  let icon: Phaser.GameObjects.Image | undefined;
  if (opts.iconKey && scene.textures.exists(opts.iconKey)) {
    icon = scene.add.image(-opts.width / 2 + 16, -1, opts.iconKey).setScale(1.1);
    children.push(icon);
  }
  container.add(children);

  let isDown = false;
  const setPressed = (pressed: boolean) => {
    const spec = pressed ? pressedSpec : normalSpec;
    if (scene.game?.renderer && scene.game.renderer.type === Phaser.CANVAS) {
      drawCanvasPanel(scene, bg.texture as Phaser.Textures.CanvasTexture, pressed ? pressedPreset : normalPreset);
    } else if (scene.textures.exists(spec.key)) {
      bg.setTexture(spec.key);
    }
    text.y = pressed ? 1 : -1;
    if (icon) icon.y = pressed ? 1 : -1;
  };

  bg.on('pointerover', () => {
    bg.setTint(0xfff4d6);
  });
  bg.on('pointerout', () => {
    bg.clearTint();
    if (isDown) {
      isDown = false;
      setPressed(false);
    }
  });
  bg.on('pointerdown', () => {
    isDown = true;
    setPressed(true);
  });
  bg.on('pointerup', () => {
    if (!isDown) return;
    isDown = false;
    setPressed(false);
    opts.onClick();
  });

  return {
    container,
    bg,
    text,
    setLabel: (lbl: string) => text.setText(lbl),
  };
}
