import { gameState } from '../core/GameState';
import { islandShop, offers, goldReward } from '../core/IslandShop';
import './islandShop.css';

export function mountShop(root: HTMLElement, close: () => void) {
  root.innerHTML = `
    <div class="island-shop hud-interactive">
      <section role="dialog" aria-label="Island shop" aria-modal="true">
        <header><h2>Island shop</h2><strong data-wallet></strong>
          <button type="button" aria-label="Close shop" data-exit>✕</button>
        </header>
        <div class="shop-content">
          <div class="shop-goods">
            ${offers.map(o => `<article>
              <img src="assets/ui_icons/${o.icon}.png" alt="">
              <div><h3>${o.name}</h3><b>${o.benefit}</b><small>Permanent · All saves</small></div>
              <button type="button" data-shop="${o.id}" aria-label="Buy ${o.name}" disabled></button>
            </article>`).join('')}
            <article class="shop-video">
              <img src="assets/ui_icons/coin.png" alt="">
              <div><h3>+${goldReward} gold</h3><b>Finish a video ad</b><small>Optional · This save</small></div>
              <button type="button" data-shop="watch">Watch video</button>
            </article>
          </div>
          <footer><button type="button" data-shop="restore">Restore purchases</button>
            <button type="button" data-shop="retry">Retry store</button>
            <button type="button" data-shop="privacy" hidden>Ad privacy</button>
            <span role="status" aria-live="polite"></span>
          </footer>
        </div>
      </section>
    </div>`;
  const buttons = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-shop]'));
  for (const button of buttons) button.onclick = () => { void islandShop.act(button.dataset.shop!); };
  root.querySelector<HTMLButtonElement>('[data-exit]')!.onclick = close;
  return islandShop.subscribe(() => {
    root.querySelector('[data-wallet]')!.textContent = gameState.coins.toLocaleString() + ' gold';
    root.querySelector('[role=status]')!.textContent = islandShop.message;
    for (const b of buttons) {
      const id = b.dataset.shop!;
      b.disabled = islandShop.busy;
      if (id === 'privacy') b.hidden = !islandShop.privacyRequired;
      if (id === 'retry') b.hidden = offers.every(o => gameState.hasUpgrade(o.id) || islandShop.products.has(o.id));
      const offer = offers.find(o => o.id === id);
      if (!offer) continue;
      const owned = gameState.hasUpgrade(id);
      const price = islandShop.products.get(id)?.priceString;
      b.disabled ||= owned || !price;
      b.textContent = owned ? 'Owned' : price ? 'Buy · ' + price : 'Unavailable';
      b.setAttribute('aria-label', offer.name + ' · ' + b.textContent);
    }
  });
}
