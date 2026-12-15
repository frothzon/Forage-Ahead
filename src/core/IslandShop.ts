/// <reference types="vite/client" />
import { Capacitor } from '@capacitor/core';
import { NativePurchases, PURCHASE_TYPE, type Transaction, type Product } from '@capgo/native-purchases';
import { AdMob, AdmobConsentStatus } from '@capacitor-community/admob';
import { gameState } from './GameState';
import adIds from './mobileAds.json';

export const offers = [
  { id: 'forage_heart', name: 'Heart Elixir', benefit: '+10 max health', icon: 'potion_red' },
  { id: 'forage_spring', name: 'Spring Elixir', benefit: '+10 max energy', icon: 'potion_blue' },
] as const;
export type OfferId = typeof offers[number]['id'];
export const goldReward = 25;
const inApp = { productType: PURCHASE_TYPE.INAPP };
const ids = offers.map(o => o.id);
export const platform = Capacitor.getPlatform();
export const nativeShop = Capacitor.isNativePlatform() && (platform === 'ios' || platform === 'android');
const ads = platform === 'ios' ? adIds.ios : adIds.android;

export function entitled(t: Transaction, os: string): boolean {
  if (!t.transactionId || !ids.some(id => id === t.productIdentifier) ||
      t.revocationDate || t.verificationError || t.isActive === false) return false;
  if (os === 'android') return t.purchaseState === '1' && !!t.purchaseToken;
  return os === 'ios' && !!t.jwsRepresentation;
}

class IslandShop {
  readonly products = new Map<string, Product>();
  busy = false;
  message = '';
  privacyRequired = false;
  private listeners = new Set<() => void>();
  private initialized = false;
  private adReady = false;
  private refreshPending = false;
  private attempt = 0;
  private videoSession = 0;

  subscribe(listener: () => void) {
    this.listeners.add(listener);
    listener();
    return () => {
      this.listeners.delete(listener);
      // A synchronous HUD redraw mounts a new panel in the same tick.
      queueMicrotask(() => {
        if (this.listeners.size === 0) {
          ++this.videoSession;
          this.message = '';
        }
      });
    };
  }

  private update() { this.listeners.forEach(f => f()); }

  start() {
    if (!nativeShop || this.initialized) return;
    this.initialized = true;
    void NativePurchases.addListener('transactionUpdated', () => this.refresh()).catch(() => {});
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) this.refresh();
    });
    this.refresh();
  }

  refresh() {
    if (!nativeShop) return;
    if (this.busy) { this.refreshPending = true; return; }
    const request = ++this.attempt;
    void this.reconcile(request).catch(() => { /* Keep verified access while offline. */ });
    void NativePurchases.getProducts({ ...inApp, productIdentifiers: ids })
      .then(({ products }) => {
        if (this.attempt !== request) return;
        this.products.clear();
        for (const p of products) if (p.priceString) this.products.set(p.identifier, p);
        this.update();
      }).catch(() => { if (this.attempt === request) { this.products.clear(); this.update(); } });
  }

  private async reconcile(request = this.attempt) {
    const { purchases } = await NativePurchases.getPurchases({ ...inApp, onlyCurrentEntitlements: true });
    if (request !== this.attempt) return;
    const active = purchases.filter(t => entitled(t, platform));
    gameState.setStoreUpgrades(active.map(t => t.productIdentifier));
    this.update();
    for (const t of active) {
      if (platform === 'android' && t.purchaseToken && t.isAcknowledged === false)
        await NativePurchases.acknowledgePurchase({ purchaseToken: t.purchaseToken });
    }
  }

  async act(action: string) {
    if (!nativeShop || this.busy) return;
    this.busy = true;
    ++this.attempt;
    this.message = action === 'watch' ? 'Loading video...' : 'Contacting the store...';
    this.update();
    try {
      if (action === 'watch') {
        this.message = await this.watch();
      } else if (action === 'privacy') {
        await AdMob.showPrivacyOptionsForm();
        this.message = 'Privacy choices updated.';
      } else if (action === 'restore') {
        await NativePurchases.restorePurchases();
        await this.reconcile();
        this.message = ids.some(id => gameState.hasUpgrade(id)) ? 'Purchases restored.' : 'No upgrades found on this account.';
      } else if (action === 'retry') {
        this.refreshPending = true;
        this.message = '';
      } else {
        const offer = offers.find(o => o.id === action);
        const product = this.products.get(action);
        if (!offer || !product || gameState.hasUpgrade(action)) { this.message = ''; return; }
        const transaction = await NativePurchases.purchaseProduct({
          ...inApp, productIdentifier: offer.id, offerToken: product.offerToken, isConsumable: false,
        });
        if (transaction.productIdentifier !== action || !entitled(transaction, platform)) {
          this.message = 'Awaiting store confirmation. Check again with Restore.';
          return;
        }
        gameState.setStoreUpgrades([...ids.filter(id => gameState.hasUpgrade(id)), action]);
        this.message = offer.name + ' unlocked for all adventures.';
        this.refreshPending = true;
      }
    } catch (err) {
      const reason = String((err as { code?: string })?.code ?? '') + String((err as Error)?.message ?? '');
      this.message = /cancel|dismiss/i.test(reason) ? 'Cancelled. No reward added.'
        : /pending|defer/i.test(reason) ? 'Purchase pending approval.'
        : action === 'watch' ? 'Video unavailable. Try again later.'
        : action === 'privacy' ? 'Privacy options unavailable.'
        : 'Store unavailable. Try again or restore purchases.';
    } finally {
      this.busy = false;
      this.update();
      if (this.refreshPending) { this.refreshPending = false; this.refresh(); }
    }
  }

  private async watch() {
    const slot = gameState.activeSlotIndex;
    const seed = gameState.worldSeed;
    const session = this.videoSession;
    const cancelled = () => session !== this.videoSession || !this.listeners.size ||
      slot !== gameState.activeSlotIndex || seed !== gameState.worldSeed;
    let info = await AdMob.requestConsentInfo();
    if (cancelled()) return '';
    if (info.status === AdmobConsentStatus.REQUIRED && info.isConsentFormAvailable) {
      info = await AdMob.showConsentForm();
    }
    this.privacyRequired = info.privacyOptionsRequirementStatus === 'REQUIRED';
    if (cancelled()) return '';
    if (!info.canRequestAds) return 'Video unavailable with current privacy settings.';
    if (!this.adReady) { await AdMob.initialize(); this.adReady = true; }
    if (cancelled()) return '';
    await AdMob.prepareRewardVideoAd({ adId: ads.rewarded, npa: true, isTesting: import.meta.env.MODE !== 'store' });
    if (cancelled() || document.hidden) return '';
    // These SDK versions resolve show only for earned rewards and reject on early dismissal.
    const reward = await AdMob.showRewardVideoAd();
    if (!(reward?.amount > 0) || slot !== gameState.activeSlotIndex || seed !== gameState.worldSeed)
      return 'No reward added.';
    gameState.coins += goldReward;
    gameState.save(slot);
    gameState.emitVitals();
    return '+' + goldReward + ' gold added to this adventure.';
  }
}

export const islandShop = new IslandShop();
