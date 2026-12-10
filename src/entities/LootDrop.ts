import Phaser from 'phaser';
import { ITEMS, type ItemRarity } from '../data/items';
import { gameState } from '../core/GameState';
import { SFX } from '../core/SoundFX';
import { spawnRollingHarvestText } from './CombatHelpers';
import { playSpawnGrowAndJello } from '../vfx/SpawnJuice';

const LOOT_GLOW_TEX = '_loot_glow_radial';
const LOOT_BEAM_TEX = '_loot_beam_pillar';

function ensureLootAuraTextures(scene: Phaser.Scene): void {
  if (!scene.textures.exists(LOOT_GLOW_TEX)) {
    const c = scene.textures.createCanvas(LOOT_GLOW_TEX, 32, 32);
    if (c) {
      const ctx = c.getContext();
      const grad = ctx.createRadialGradient(16, 16, 1, 16, 16, 15);
      grad.addColorStop(0, 'rgba(255,255,255,0.95)');
      grad.addColorStop(0.45, 'rgba(255,255,255,0.45)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 32, 32);
      c.refresh();
    }
  }
  if (!scene.textures.exists(LOOT_BEAM_TEX)) {
    const c = scene.textures.createCanvas(LOOT_BEAM_TEX, 24, 64);
    if (c) {
      const ctx = c.getContext();
      // Vertical Diablo-style light pillar with bright core and soft halo
      const hGrad = ctx.createLinearGradient(0, 0, 0, 64);
      hGrad.addColorStop(0, 'rgba(255,255,255,0)');
      hGrad.addColorStop(0.55, 'rgba(255,255,255,0.75)');
      hGrad.addColorStop(0.86, 'rgba(255,255,255,0.95)');
      hGrad.addColorStop(1, 'rgba(255,255,255,0)');

      const wGrad = ctx.createLinearGradient(0, 0, 24, 0);
      wGrad.addColorStop(0, 'rgba(255,255,255,0)');
      wGrad.addColorStop(0.32, 'rgba(255,255,255,0.45)');
      wGrad.addColorStop(0.5, 'rgba(255,255,255,1)');
      wGrad.addColorStop(0.68, 'rgba(255,255,255,0.45)');
      wGrad.addColorStop(1, 'rgba(255,255,255,0)');

      ctx.fillStyle = wGrad;
      ctx.fillRect(0, 0, 24, 64);
      ctx.globalCompositeOperation = 'destination-in';
      ctx.fillStyle = hGrad;
      ctx.fillRect(0, 0, 24, 64);
      c.refresh();
    }
  }
}

export class LootDrop extends Phaser.GameObjects.Container {
  public readonly itemId: string;
  public readonly isCoin: boolean;
  public qty: number;
  private iconObj: Phaser.GameObjects.Image | Phaser.GameObjects.Arc;
  private shadowObj: Phaser.GameObjects.Image | Phaser.GameObjects.Ellipse;
  private glowRing?: Phaser.GameObjects.Arc;
  private auraGlow?: Phaser.GameObjects.Image;
  private auraBeam?: Phaser.GameObjects.Image;
  private auraBaseAlpha = 0.32;
  private auraPhase = Math.random() * Math.PI * 2;
  private badgeText?: Phaser.GameObjects.Text;
  private rarity: ItemRarity = 'common';
  private ageMs = 0;
  private zHeight = 2;
  private zVel = 88;
  private vx = 0;
  private vyGround = 0;
  private bouncesLeft = 3;
  private magnetState: 'idle' | 'anticipation' | 'homing' = 'idle';
  private anticipationMs = 0;
  private homingSpeed = 140;
  private curveSign = 1;
  private shimmerTimerMs = 450;
  private collected = false;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    itemId: string,
    count: number,
    isCoin = false,
  ) {
    super(scene, x, y);
    this.itemId = itemId;
    this.qty = count;
    this.isCoin = isCoin;
    const ang = Math.random() * Math.PI * 2;
    const spd = Phaser.Math.FloatBetween(18, 36);
    this.vx = Math.cos(ang) * spd;
    this.vyGround = Math.sin(ang) * spd * 0.55;
    this.curveSign = Math.random() < 0.5 ? -1 : 1;

    const def = ITEMS[itemId];
    const rarity: ItemRarity = isCoin ? 'common' : (def?.rarity ?? 'common');
    this.rarity = rarity;
    const isLegendary = rarity === 'epic' || rarity === 'relic';
    const isRare = rarity === 'rare';

    // Batched sprite-based glow & Diablo light-pillar (replaces per-drop WebGL Shader to prevent batch breaks)
    ensureLootAuraTextures(scene);
    const tintCol = isLegendary ? 0xffdb4d : isRare ? 0xffcc38 : 0xf0f7ff;
    this.auraBaseAlpha = isLegendary ? 0.68 : isRare ? 0.5 : 0.26;
    if (scene.textures.exists(LOOT_GLOW_TEX)) {
      this.auraGlow = scene.add
        .image(0, 3, LOOT_GLOW_TEX)
        .setTint(tintCol)
        .setScale(isLegendary ? 0.82 : isRare ? 0.72 : 0.56, isLegendary ? 0.52 : 0.44)
        .setAlpha(this.auraBaseAlpha);
      this.add(this.auraGlow);
    }
    if (isLegendary && scene.textures.exists(LOOT_BEAM_TEX)) {
      this.auraBeam = scene.add
        .image(0, 4, LOOT_BEAM_TEX)
        .setOrigin(0.5, 0.88)
        .setTint(0xffe680)
        .setAlpha(0.75);
      this.add(this.auraBeam);
    }

    if (isRare || isLegendary) {
      const ringCol = isLegendary ? 0xffe066 : 0x7ce8ff;
      this.glowRing = scene.add
        .circle(0, 4, isLegendary ? 8 : 6.5, ringCol, 0.14)
        .setStrokeStyle(1, ringCol, 0.45);
      this.add(this.glowRing);
    }

    if (scene.textures.exists('extras/Shadow')) {
      this.shadowObj = scene.add.image(0, 4, 'extras/Shadow').setAlpha(0.45).setScale(0.65);
    } else {
      this.shadowObj = scene.add.ellipse(0, 4, 8, 4, 0x000000, 0.35);
    }
    this.add(this.shadowObj);

    const texKey = isCoin ? 'ui_icons/coin' : def?.iconKey;
    if (texKey && scene.textures.exists(texKey)) {
      this.iconObj = scene.add.image(0, -1, texKey).setScale(0.75);
    } else {
      const hex = isCoin ? 0xffd54f : Phaser.Display.Color.HexStringToColor(def?.color ?? '#ffffff').color;
      this.iconObj = scene.add.circle(0, -1, isCoin ? 3.5 : 4, hex).setStrokeStyle(1, 0x1b1f27);
    }
    this.add(this.iconObj);

    if (count > 1) {
      this.ensureBadge(count);
    }

    this.setDepth(y);
    scene.add.existing(this);
    playSpawnGrowAndJello(scene, this, 1, 1);
  }

  private ensureBadge(count: number): void {
    if (this.badgeText) {
      this.badgeText.setText(`${count}`);
      return;
    }
    this.badgeText = this.scene.add
      .text(3, -7, `${count}`, {
        fontSize: '7px',
        fontStyle: 'bold',
        color: '#ffffff',
        stroke: '#000000',
        strokeThickness: 2,
        resolution: 4,
      })
      .setOrigin(0, 0.5);
    this.add(this.badgeText);
  }

  public addCount(amount: number): void {
    if (this.collected || amount <= 0) return;
    this.qty += amount;
    if (this.qty > 1) {
      this.ensureBadge(this.qty);
    }
    this.scene.tweens.add({
      targets: this,
      scale: { from: 1.28, to: 1 },
      duration: 140,
      ease: 'Back.Out',
    });
  }

  public updateDrop(dtMs: number, playerX: number, playerY: number): boolean {
    if (this.collected) return true;
    this.ageMs += dtMs;
    const dt = Math.min(0.05, dtMs / 1000);
    const camView = this.scene.cameras?.main?.worldView;
    const onScreen =
      !camView ||
      (this.x >= camView.x - 24 &&
        this.x <= camView.right + 24 &&
        this.y >= camView.y - 24 &&
        this.y <= camView.bottom + 24);
    if (this.visible !== onScreen) {
      this.setVisible(onScreen);
    }
    if (onScreen && (this.auraGlow || this.auraBeam)) {
      const pulse = 0.85 + 0.15 * Math.sin(this.ageMs * 0.0034 + this.auraPhase);
      if (this.auraGlow) this.auraGlow.setAlpha(this.auraBaseAlpha * pulse);
      if (this.auraBeam) this.auraBeam.setAlpha(0.75 * pulse).setScale(0.92 + 0.12 * pulse, 1);
    }

    // 2.5D Parabolic Z-bounce on spawn
    if (this.bouncesLeft > 0 || this.zHeight > 0.1) {
      this.x += this.vx * dt;
      this.y += this.vyGround * dt;
      this.zVel -= 320 * dt;
      this.zHeight += this.zVel * dt;
      if (this.zHeight <= 0) {
        this.zHeight = 0;
        if (this.bouncesLeft > 0 && Math.abs(this.zVel) > 18) {
          this.zVel = -this.zVel * 0.52;
          this.vx *= 0.62;
          this.vyGround *= 0.62;
          this.bouncesLeft--;
        } else {
          this.zVel = 0;
          this.vx = 0;
          this.vyGround = 0;
          this.bouncesLeft = 0;
        }
      }
      this.iconObj.y = -1 - this.zHeight;
      const shadowScale = Math.max(0.42, 1 - this.zHeight * 0.025);
      this.shadowObj.setScale(
        this.shadowObj instanceof Phaser.GameObjects.Image ? 0.65 * shadowScale : shadowScale,
      );
      this.setDepth(this.y);
      if (this.ageMs < 240) return false;
    }

    // Idle shimmer for rare/epic/relic drops (camera-culled & batched on shared additive depth)
    if (onScreen && (this.rarity === 'rare' || this.rarity === 'epic' || this.rarity === 'relic')) {
      if (this.glowRing) {
        const pulse = 0.85 + 0.2 * Math.sin(this.ageMs * 0.006);
        this.glowRing.setScale(pulse);
      }
      this.shimmerTimerMs -= dtMs;
      if (this.shimmerTimerMs <= 0) {
        this.shimmerTimerMs = this.rarity === 'rare' ? 680 : 420;
        const col = this.rarity === 'rare' ? 0x7ce8ff : 0xffe066;
        const sp = this.scene.add
          .rectangle(
            this.x + Phaser.Math.FloatBetween(-5, 5),
            this.y - 2,
            2,
            2,
            col,
            0.9,
          )
          .setBlendMode(Phaser.BlendModes.ADD)
          .setDepth(8492);
        this.scene.tweens.add({
          targets: sp,
          y: sp.y - 12,
          alpha: 0,
          scale: 0.3,
          duration: 480,
          ease: 'Sine.Out',
          onComplete: () => sp.destroy(),
        });
      }
    }

    const targetX = playerX;
    const targetY = playerY - 6;
    const dx = targetX - this.x;
    const dy = targetY - this.y;
    const dist = Math.hypot(dx, dy);
    const magnetRange = gameState.getPickupRadius();

    if (this.magnetState === 'idle' && dist < magnetRange) {
      this.magnetState = 'anticipation';
      this.anticipationMs = 70;
      this.homingSpeed = 140;
    }

    if (this.magnetState === 'anticipation') {
      this.anticipationMs -= dtMs;
      if (dist > 1) {
        // Kick slightly away from the player for anticipation
        const awayPull = 48 * dt;
        this.x -= (dx / dist) * awayPull;
        this.y -= (dy / dist) * awayPull;
      }
      if (this.anticipationMs <= 0) {
        this.magnetState = 'homing';
      }
    } else if (this.magnetState === 'homing' && dist > 1) {
      this.homingSpeed = Math.min(340, this.homingSpeed + 480 * dt);
      const nx = dx / dist;
      const ny = dy / dist;
      // Subtle perpendicular arc that tightens as distance shrinks
      const arcWeight = Math.min(0.42, dist / 90) * this.curveSign;
      const px = -ny * arcWeight;
      const py = nx * arcWeight;
      const step = this.homingSpeed * dt;
      this.x += (nx + px) * step;
      this.y += (ny + py) * step;
      this.setDepth(this.y);
    }

    if (dist < 12) {
      this.collected = true;
      const sparkCol = this.isCoin ? 0xffe066 : 0xa6ffbe;
      for (let i = 0; i < 4; i++) {
        const p = this.scene.add.circle(this.x, this.y - 2, 1.4, sparkCol, 0.9).setDepth(this.depth + 20);
        const ang = (Math.PI * 2 * i) / 4 + 0.4;
        this.scene.tweens.add({
          targets: p,
          x: this.x + Math.cos(ang) * 9,
          y: this.y - 4 + Math.sin(ang) * 7,
          alpha: 0,
          duration: 210,
          onComplete: () => p.destroy(),
        });
      }
      if (this.isCoin) {
        gameState.coins += this.qty;
        SFX.playCoin();
        spawnRollingHarvestText(this.scene, 'coins', playerX, playerY - 18, 'Coins', this.qty, '#ffe066');
        gameState.emit();
      } else {
        gameState.addItem(this.itemId, this.qty);
        SFX.playPickup();
        const label = ITEMS[this.itemId]?.name ?? this.itemId;
        spawnRollingHarvestText(this.scene, this.itemId, playerX, playerY - 18, label, this.qty, '#a6ffbe');
      }
      this.destroy();
      return true;
    }

    // Gentle hover bob
    this.iconObj.y = -2 + Math.sin(this.ageMs * 0.006) * 1.4;
    return false;
  }
}
