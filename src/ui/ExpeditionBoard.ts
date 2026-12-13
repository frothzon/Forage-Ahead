import { ITEMS } from '../data/items';
import { gameState } from '../core/GameState';
import { FIELD_KIT, MAX_KIT_RANK, kitPrice } from '../data/expeditions';
import { STORY_CHAPTERS } from '../data/islands';

import { CURIOS, CURIO_BIOMES } from '../data/curios';

export type JournalPage = 'orders' | 'kit' | 'quests' | 'curios';

function icon(name: string): string {
  return `<img class="field-icon" alt="" src="assets/hud_icons/${name}.png">`;
}

export function renderJournalTabs(page: JournalPage): string {
  const tabs = [['orders', 'Contracts'], ['kit', 'Field kit'], ['quests', 'Townsfolk'], ['curios', 'Curios']];
  return `<nav class="field-tabs" aria-label="Journal sections">${tabs.map(([id, label]) =>
    `<button class="hud-btn ${id === page ? 'gold' : 'tan'}" data-journal="${id}" aria-pressed="${id === page}">${label}</button>`).join('')}</nav>`;
}

export function renderExpeditionBoard(page: Exclude<JournalPage, 'quests'>): string {
  const log = gameState.expedition;
  const chapter = gameState.getStoryChapter();
  const story = STORY_CHAPTERS[chapter - 1];
  const current = gameState.getCommissionProgress();
  const day = gameState.worldClock.dayNumber;
  const settled = log.lastPaidDay >= day;
  const hero = `<header class="field-mast">
    <div><span class="field-kicker">Emerald Origin &nbsp; / &nbsp; Day ${day}</span>
    <h2>Expedition journal</h2></div>
    <div class="hud-panel-inset field-wallet">${icon('gem')} ${log.seals} guild ${log.seals === 1 ? 'seal' : 'seals'}</div>
  </header>`;
  const kit = FIELD_KIT.map((k) => {
    const rank = log.kit[k.id];
    const price = kitPrice(rank);
    return `<article class="hud-dock-light field-card"><div class="field-emblem">${icon(k.icon)}</div>
      <small>Rank ${rank} of ${MAX_KIT_RANK}</small><h3>${k.name}</h3><p>${k.effect}</p>
      <button class="hud-btn gold field-cta" data-kit="${k.id}" ${rank >= MAX_KIT_RANK || price > log.seals ? 'disabled' : ''}>
        ${rank >= MAX_KIT_RANK ? 'Fully upgraded' : `Upgrade - ${price} ${price === 1 ? 'seal' : 'seals'}`}</button></article>`;
  }).join('');
  let content: string;
  if (page === 'curios') {
    const total = CURIOS.filter((c) => log.curios[c.id] === 2).length;
    content = `<h3 class="field-heading">Island curios - ${total} / ${CURIOS.length}</h3>
      <p>Follow two clues in the same biome to earn a keepsake and a guild seal. Collect its treasure here when you have room in your bag.</p>
      <div class="field-grid">${CURIOS.map((c) => {
        const stage = log.curios[c.id] ?? 0;
        const following = log.followedCurio === c.id;
        const [itemId, count] = c.reward;
        const claimed = log.claimedCurioItems.includes(c.id);
        const reward = stage === 2 ? `<div class="field-pay">${count}x ${ITEMS[itemId].name}</div>
          ${claimed ? '<small>Treasure collected</small>' : `<button class="hud-btn gold field-cta" data-curio-item="${c.id}" ${gameState.canClaimCurioItem(c) ? '' : 'disabled'}>
          ${gameState.canClaimCurioItem(c) ? 'Collect treasure' : 'Make room in your bag'}</button>`}` : '';

        return `<article class="hud-dock-light field-card"><div class="field-emblem"><img class="field-icon" alt="" src="assets/ui_icons/${c.icon}.png"></div>
          <small>${CURIO_BIOMES[c.biome]} - ${stage === 2 ? 'Recovered' : stage === 1 ? 'Second clue' : 'First clue'}</small>
          <h3>${stage === 2 ? c.name : c.clues[0]}</h3><p>${stage === 2 ? c.story : stage === 1 ? c.clues[1] : 'Search this region to pick up the trail.'}</p>
          ${stage === 2 ? reward : `<button class="hud-btn ${following ? 'tan' : 'primary'} field-cta" data-follow-curio="${c.id}" aria-pressed="${following}">${following ? 'Stop following' : 'Follow clue'}</button>`}</article>`;
      }).join('')}</div>`;
  } else if (page === 'kit') {
    const relics = gameState.getUnclaimedRelics();
    const room = gameState.bagSlots.includes(null);
    const rewards = relics.length ? `<section class="hud-panel-inset field-recovery"><h3>Dungeon rewards</h3>
      <p>${room ? 'Collect the relics you earned.' : 'Free a bag slot to collect an earned relic.'}</p>
      ${relics.map((id) => `<button class="hud-btn gold field-cta" data-relic="${id}" ${room ? '' : 'disabled'}>Collect ${ITEMS[id].name}</button>`).join(' ')}</section>` : '';
    content = `<h3 class="field-heading">Outfit your expedition</h3><p>Spend guild seals on permanent upgrades for this hero.</p>
      <div class="field-grid">${kit}</div>${rewards}`;
  } else if (current) {
    const { order, count, ready } = current;
    content = `<h3 class="field-heading">Your contract</h3><article class="hud-panel field-active">
      <div class="field-emblem">${icon(order.icon)}</div><div><small>${order.patron} - Accepted on day ${log.active!.day}</small>
      <h3>${order.title}</h3><p>${order.action} &nbsp; <b>${count} / ${order.goal}</b></p>
      <progress max="${order.goal}" value="${count}" aria-label="Commission progress"></progress>
      <p>${order.coins} gold - ${order.xp} XP - 1 guild seal</p></div>
      <button class="hud-btn ${ready ? 'gold' : 'danger'} field-cta" ${ready ? 'data-collect' : 'data-release'}>${ready ? 'Collect reward' : 'Release contract'}</button>
      </article>`;
  } else if (settled) {
    content = `<article class="hud-dock-light field-receipt"><div class="field-emblem">${icon('check')}</div><div><h3>Day ${day} settled</h3>
      <p>New contracts arrive at dawn. Your guild seals are available in the field kit.</p></div></article>`;
  } else {
    content = `<h3 class="field-heading">Today's contracts</h3><p>Choose a job. Finish it at your own pace and collect one payout per island day.</p>
      <div class="field-grid">${gameState.getFieldOrders().map((o) =>
        `<article class="hud-dock-light field-card"><div class="field-emblem">${icon(o.icon)}</div>
         <small>${o.patron}</small><h3>${o.title}</h3><p>${o.action} x${o.goal}</p>
         <div class="field-pay">${o.coins} gold - ${o.xp} XP - 1 seal</div>
         <button class="hud-btn gold field-cta" data-accept="${o.id}">Accept contract</button></article>`).join('')}</div>`;
  }
  return `<div class="field-journal sl-scroll">${hero}${renderJournalTabs(page)}
    <div class="field-content">${content}</div><footer class="hud-panel-inset field-route"><strong>${story.title}</strong>
    <span>${story.unlockHint}</span></footer></div>`;
}
