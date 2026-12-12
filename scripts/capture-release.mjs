import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'node:http';
import { chromium } from 'playwright';
import AdmZip from 'adm-zip';

const kit = 'release/itch-kit';
const scratch = 'qa-artifacts/release-media';
const screens = kit + '/screenshots';
for (const dir of [scratch, screens]) fs.mkdirSync(dir, {recursive:true});
const archive = new AdmZip(kit + '/forage-ahead-html5.zip');
// The roaming merchant and the townsfolk use idle sprite sheets in DOM dialogue portraits.
for (const entry of fs.readdirSync('public/assets/npcs',{recursive:true})) {
  if (entry.endsWith('.png')) assert.ok(archive.getEntry('assets/npcs/'+entry.replaceAll('\\','/')),entry);
}
const prefix = '/play/forage-ahead/';
const types = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json',
  '.png':'image/png','.ogg':'audio/ogg','.ttf':'font/ttf','.svg':'image/svg+xml'};
const server = createServer((req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  const key = pathname.slice(prefix.length) || 'index.html';
  const entry = pathname.startsWith(prefix) && archive.getEntry(key);
  if (!entry) { res.writeHead(404).end(); return; }
  const content = entry.getData();
  res.writeHead(200, {'Content-Type':types[path.extname(key)] ?? 'application/octet-stream','Content-Length':content.length});
  res.end(content);
});
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
const url = 'http://127.0.0.1:' + server.address().port + prefix;
const browser = await chromium.launch({args:['--disable-webgl','--disable-gpu']});
const shots = [
  ['01_mega_harvest_blast','harvest', 1.0],
  ['03_hyper_factory_dusk','workshop', 1.5],
  ['05_biome_blitz_montage','islands', 1.7],
  ['04_relic_storm_night','relics', 1.5],
  ['07_void_dragon_climax','spire', 1.45],
];
const errors = new Set();
const watch = page => {
  page.on('pageerror', e => errors.add(e.message));
  page.on('response', r => { if (r.status() >= 400) errors.add(r.status()+' '+r.url()); });
};
try {
  if (!process.argv.includes('--journal-only')) for (const [scene, name, photoTime] of shots) {
    const ctx = await browser.newContext({viewport:{width:1280,height:720},
      recordVideo:{dir:scratch,size:{width:1280,height:720}}});
    const p = await ctx.newPage();
    watch(p);
    await p.goto(url+'?promo='+scene+'&hideHud=1', {waitUntil:'domcontentloaded'});
    await p.waitForFunction(() => window.__PROMO_READY === true, null, {timeout:90000});
    const ready = Date.now();
    await p.waitForTimeout(photoTime*1000);
    await p.screenshot({path:screens+'/'+name+'.png',timeout:15000});
    await p.waitForTimeout(Math.max(0, 4600 - (Date.now()-ready)));
    const video = p.video();
    await ctx.close();
    await video.saveAs(scratch+'/'+name+'.webm');
    await video.delete();
    console.log('Captured '+name, [...errors]);
  }
  // Reopen a regular campaign file to exercise the browser archive, journal and save round-trip.
  const ctx = await browser.newContext({viewport:{width:1024,height:620}});
  const p = await ctx.newPage();
  watch(p);
  const saved = JSON.parse(fs.readFileSync('qa-artifacts/fresh-run/victory-save.json','utf8'));
  const slot = 'isles_of_foraging_save_v2_slot_0';
  await p.goto(url);
  await p.evaluate(([k,v]) => localStorage.setItem(k,JSON.stringify(v)), [slot,saved]);
  await p.reload();
  const files = p.locator('canvas[aria-label="Choose an adventure file"]');
  for (let i=0; i<120 && !(await files.isVisible()); i++) {
    await p.mouse.click(45,130);
    await p.waitForTimeout(250);
  }
  await files.waitFor();
  await p.waitForTimeout(400);
  await p.mouse.click(655,234);
  await p.locator('#hud-menu-btn').waitFor({timeout:60000});
  await p.waitForTimeout(1800);
  await p.locator('#hud-menu-btn').click();
  await p.locator('[data-tab="quests"]').evaluate(b => b.click());
  await p.locator('[data-journal="curios"]').click();
  const pin = p.locator('[data-follow-curio="picnic"]');
  await pin.click();
  await p.waitForFunction(() => document.querySelector('[data-follow-curio="picnic"]')?.getAttribute('aria-pressed')==='true');
  assert.equal(await p.locator('[data-follow-curio]').count(),10);
  await p.screenshot({path:screens+'/journal.png'});
  await p.locator('[data-action="close-modal"]').first().evaluate(b => b.click());
  await p.locator('#hud-quest-tracker').filter({hasText:'Meadow curio'}).waitFor();
  await p.locator('[data-action="save"]').first().evaluate(b => b.click());
  await p.waitForFunction(k => JSON.parse(localStorage.getItem(k)).expedition.followedCurio === 'picnic',slot);
  assert.equal(await p.evaluate(k => JSON.parse(localStorage.getItem(k)).finalBossDefeated,slot),true);
  await p.locator('#hud-quest-tracker').click();
  assert.equal(await p.locator('[data-journal="curios"]').getAttribute('aria-pressed'),'true');
  await ctx.close();
  assert.deepEqual([...errors],[]);
  console.log('Production web archive passed subdirectory, save, journal, tracker and asset checks.');
} finally {
  await browser.close();
  await new Promise(resolve=>server.close(resolve));
}

