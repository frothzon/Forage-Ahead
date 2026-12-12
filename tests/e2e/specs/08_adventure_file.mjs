async function openFirstFile(page) {
  const files = page.locator('canvas[aria-label="Choose an adventure file"]');
  for (let i = 0; i < 30 && !(await files.isVisible()); i++) {
    await page.waitForTimeout(500);
    await page.mouse.click(45, 130);
  }
  await files.waitFor();
  await page.waitForTimeout(450);
  await page.mouse.click(655, 234);
}

export const tests = [{
  id: 'ordinary_adventure_file',
  title: 'Start an ordinary adventure, accept work, save and resume through the title',
  category: 'Save files',
  async run(ctx) {
    const {page, captureScreenshot} = await ctx.createSession({viewport: {width: 1024, height: 620}});
    await page.goto(ctx.baseUrl, {waitUntil: 'domcontentloaded'});
    await openFirstFile(page);
    await page.locator('canvas[aria-label="Choose a hero"]').waitFor();
    await page.waitForTimeout(450);
    await page.mouse.click(626, 445);
    const skip = page.getByRole('button', {name: 'Skip Tutorial'});
    await skip.waitFor();
    await page.locator('.dlg-continue-sprite').first().waitFor();
    for (let i = 0; i < 8 && await page.locator('.dlg-continue-sprite').first().isVisible(); i++) {
      await page.mouse.click(480, 540);
      await page.waitForTimeout(250);
    }
    await skip.click();
    await skip.waitFor({state:'detached'});
    const tracker = page.locator('#hud-quest-tracker:visible');
    await tracker.waitFor();
    await tracker.click();
    const offer = page.locator('[data-accept]').first();
    const id = await offer.getAttribute('data-accept');
    await offer.click();
    await page.locator('[data-modal-action="save"]').click();
    const key = 'isles_of_foraging_save_v2_slot_0';
    const save = await page.evaluate(k => JSON.parse(localStorage.getItem(k)), key);
    ctx.assert(save.tutorialCompleted && save.expedition.active.orderId === id, 'Normal file saved tutorial completion and accepted work');
    await page.reload({waitUntil: 'domcontentloaded'});
    await openFirstFile(page);
    await tracker.waitFor();
    await tracker.click();
    ctx.assert(await page.locator('.field-active progress').isVisible(), 'Continuing the file restores the contract in the overworld');
    await captureScreenshot('resumed_contract');
  },
}];

