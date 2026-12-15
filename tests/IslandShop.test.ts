import { describe, it, expect } from 'vitest';
import type { Transaction } from '@capgo/native-purchases';
import { GameState } from '../src/core/GameState';
import { entitled } from '../src/core/IslandShop';

const purchase = { transactionId: 'tx', productIdentifier: 'forage_heart' };
const play = { ...purchase, purchaseState: '1', purchaseToken: 'token' } as Transaction;
const apple = { ...purchase, jwsRepresentation: 'verified-payload' } as Transaction;

describe('Island shop ownership', () => {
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
