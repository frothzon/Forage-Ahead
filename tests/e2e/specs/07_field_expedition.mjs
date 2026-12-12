import { getSnapshot, qaCall, waitForQaReady } from '../helpers/gameHarness.mjs';

export const tests = [{
  id: 'field_expedition',
  title: 'Accept a commission, craft the order, collect a seal, upgrade and chart a route',
  category: 'Expeditions',
  async run(ctx) {
    const { page, captureScreenshot } = await ctx.createSession();
    await page.goto(ctx.baseUrl + '/?qa=base_building&seed=192', { waitUntil: 'domcontentloaded' });
    await waitForQaReady(page);
    await qaCall(page, 'openModal', 'quests');
    await captureScreenshot('contract_board');
    await page.locator('[data-accept="workshop"]').click();
    const required = Number(await page.locator('.field-active progress').getAttribute('max'));
    await page.locator('[data-tab="craft"]').click();
    await page.locator('[data-station="hand"]').click();
    for (let i = 0; i < required; i++) await page.locator('[data-craft="build_crop_corn"]').click();
    await page.locator('[data-tab="quests"]').click();
    const before = await getSnapshot(page);
    ctx.assert(before.inventory.seed_corn >= required, 'Crafted corn seeds reached the bag');
    await page.locator('[data-collect]').click();
    const after = await getSnapshot(page);
    ctx.assert(after.coins > before.coins, 'Completed crafts paid out a commission');
    await page.locator('[data-journal="kit"]').click();
    await page.locator('[data-kit="canteen"]').click();
    ctx.assert((await getSnapshot(page)).maxEnergy === after.maxEnergy + 8, 'One seal increased maximum energy by eight');
    await page.locator('[data-tab="map"]').click();
    await page.locator('[data-island="2,1"]').click();
    await page.locator('[data-pin-island="2,1"]').click();
    await captureScreenshot('island_atlas');
    await page.locator('[data-modal-action="save"]').click();
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('isles_of_foraging_save_v2_qa_slot_0')));
    ctx.assert(saved.expedition.completed === 1 && saved.expedition.seals === 0 && saved.expedition.kit.canteen === 1, 'File stores the payout and kit purchase together');
    ctx.assert(saved.mapPin === '2,1', 'Map pin is saved');
    await page.setViewportSize({width:390,height:844});
    await page.waitForFunction(() => document.querySelector('#hud-root').dataset.portraitJournal === 'true');
    await captureScreenshot('portrait_atlas');
    ctx.assert(await page.locator('[data-pin-island]').isVisible(), 'Map actions are available in portrait');
    await page.getByLabel('Choose a menu page').selectOption('quests');
    ctx.assert(await page.locator('.field-journal').isVisible(), 'Portrait menu switches from the atlas to the journal');
    ctx.setTelemetry(await getSnapshot(page));
  },
}];
