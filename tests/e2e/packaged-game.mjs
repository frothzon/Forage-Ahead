import { _electron as electron } from 'playwright';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
const app = await electron.launch({
  executablePath: process.argv[2],
  args:['--user-data-dir='+mkdtempSync(join(tmpdir(),'ForageQA-')),'--enable-unsafe-swiftshader'],
  timeout:60000
});
try {
  const page = await app.firstWindow();
  const errors = [];
  page.on('pageerror',e=>errors.push(String(e)));
  await page.locator('#game-container canvas').waitFor({timeout:60000});
  await page.waitForTimeout(6500); await page.keyboard.press('Space'); await page.waitForTimeout(4800);
  console.log('Loaded',page.url(),await page.title());
  await page.screenshot({path:'qa-artifacts/packaged-game.png'});
  assert.equal(await page.locator('#hud-shop-btn').count(),0);
  assert.deepEqual(errors,[]);
  assert.ok(page.url().startsWith('forage://islands/'));
  console.log('PASS desktop canvas');
} finally {await app.close();}
