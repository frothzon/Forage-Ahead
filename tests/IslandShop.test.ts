import { describe, it, expect, vi } from 'vitest';
import type { Transaction } from '@capgo/native-purchases';
import { GameState } from '../src/core/GameState';
import { entitled } from '../src/core/IslandShop';

const purchase = { transactionId: 'tx', productIdentifier: 'forage_heart' };
const play = { ...purchase, purchaseState: '1', purchaseToken: 'token' } as Transaction;
const apple = { ...purchase, jwsRepresentation: 'verified-payload' } as Transaction;

describe('Island shop ownership', () => {
  it('previews both stats without billing, stacking or persisting temporary capacity', () => {
    vi.useFakeTimers();
    const memory = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => memory.get(key) ?? null,
      setItem: (key: string, value: string) => memory.set(key, value),
      removeItem: (key: string) => memory.delete(key),
    });
    try {
      const state = new GameState();
      state.reset('Gladiator');
      const hp = state.getMaxHp(), energy = state.getMaxEnergy();
      state.previewElixirs();
      expect(state.previewSeconds).toBe(120);
      expect(state.hasUpgrade('forage_heart')).toBe(false);
      expect(state.hasUpgrade('forage_spring')).toBe(false);
      expect(state.getMaxHp()).toBe(hp + 10);
      expect(state.getMaxEnergy()).toBe(energy + 10);
      state.hp = hp + 10;
      state.energy = energy + 10;
      state.save();
      const loaded = new GameState();
      expect(loaded.load()).toBe(true);
      expect([loaded.hp, loaded.energy, loaded.previewSeconds]).toEqual([hp, energy, 0]);
      state.setStoreUpgrades(['forage_heart']);
      expect(state.getMaxHp()).toBe(hp + 10);
      vi.advanceTimersByTime(120_000);
      expect([state.previewSeconds, state.hp, state.energy]).toEqual([0, hp + 10, energy]);
      expect(state.hasUpgrade('forage_heart')).toBe(true);
      state.previewElixirs();
      state.reset('Beastmaster');
      expect(state.previewSeconds).toBe(0);
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it('requires a completed Play purchase with a token', () => {
    expect(entitled(play, 'android')).toBe(true);
    expect(entitled({ ...play, purchaseState: '2' }, 'android')).toBe(false);
    expect(entitled({ ...play, purchaseToken: '' }, 'android')).toBe(false);
    expect(entitled(play, 'ios')).toBe(false);
  });

  it('excludes unverified and revoked Apple purchases and other products', () => {
    expect(entitled(apple, 'ios')).toBe(true);
    expect(entitled({ ...apple, verificationError: 'invalid' }, 'ios')).toBe(false);
    expect(entitled({ ...apple, revocationDate: '2026-12-15' }, 'ios')).toBe(false);
    expect(entitled({ ...apple, isActive: false }, 'ios')).toBe(false);
    expect(entitled({ ...apple, productIdentifier: 'different' }, 'ios')).toBe(false);
    expect(entitled(apple, 'web')).toBe(false);
  });

  it('applies each benefit once and clamps current stats after a refund', () => {
    const state = new GameState();
    const hp = state.getMaxHp();
    const energy = state.getMaxEnergy();
    state.setStoreUpgrades(['forage_heart', 'forage_spring', 'forage_heart']);
    expect(state.getMaxHp()).toBe(hp + 10);
    expect(state.getMaxEnergy()).toBe(energy + 10);
    state.hp = hp + 10;
    state.energy = energy + 10;
    state.setStoreUpgrades([]);
    expect(state.hp).toBe(hp);
    expect(state.energy).toBe(energy);
  });
});
