import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startDistServer, waitForQaReady } from './helpers/gameHarness.mjs';

// Avoid combat, death fees and unrelated loot while asserting the exact balance.
const scenario = process.argv.includes('--overworld') ? 'mobile_touch' : 'house_entry';
const server = await startDistServer(0);
const browser = await chromium.launch({args:['--enable-unsafe-swiftshader']});
try {
  for (const os of ['android', 'ios', 'web']) {
    const page = await browser.newPage({viewport:{width:844,height:390},hasTouch:true,isMobile:true});
    page.setDefaultTimeout(45000);
    page.on('pageerror', e => console.log('pageerror',e.message));
    if (os !== 'web') await page.addInitScript(platform => {
      if (platform === 'ios') window.webkit = {messageHandlers:{bridge:{}}};
      else window.androidBridge = {};
      const header = (name, methods) => ({name,methods:methods.map(name => ({name,rtype:'promise'}))});
      const transaction = id => ({productIdentifier:id, transactionId:'ok'+id,
        ...(platform === 'ios' ? {jwsRepresentation:'test'} : {purchaseToken:'t', purchaseState:'1', isAcknowledged:true})});
      window.owned = [];
      window.unlisted = true;
      window.calls = [];
      window.Capacitor = {
        PluginHeaders: [
          header('NativePurchases',['addListener','getProducts','getPurchases','purchaseProduct','restorePurchases']),
          header('AdMob',['requestConsentInfo','showConsentForm','initialize','prepareRewardVideoAd','showRewardVideoAd','showPrivacyOptionsForm']),
        ],
        nativeCallback: () => '1',
        async nativePromise(plugin, method, arg) {
          window.calls.push(method);
          if (method === 'prepareRewardVideoAd') window.videoOptions = arg;
          if (method === 'getProducts') return {products:window.unlisted ? [] : arg.productIdentifiers.map(identifier => ({identifier,priceString:'$0.99'}))};
          if (method === 'getPurchases') return {purchases:window.owned.map(transaction)};
          if (method === 'purchaseProduct') {
            if (window.cancel) throw new Error('cancelled');
            if (window.pending) return {productIdentifier:arg.productIdentifier,purchaseState:'2'};
            window.owned.push(arg.productIdentifier);
            return transaction(arg.productIdentifier);
          }
          if (method === 'restorePurchases') window.owned = ['forage_heart','forage_spring'];
          if (method === 'requestConsentInfo') return {canRequestAds:!window.deny, privacyOptionsRequirementStatus:'REQUIRED'};
          if (method === 'prepareRewardVideoAd' && window.hold) {
            await new Promise(resolve => window.finishLoading = resolve);
          }
          if (method === 'showRewardVideoAd') {
            if (window.cancel) throw new Error('dismissed');
            return { amount:25, type:'Gold' };
          }
          return {};
        },
      };
    }, os);
    await page.goto('http://127.0.0.1:'+server.address().port+'/?qa='+scenario);
    await waitForQaReady(page,120000);
    if (os !== 'web') await page.evaluate(()=>{
      window.balances = [];
      setInterval(()=>{
        const state = window.__QA_API__?.getStateSnapshot();
        if (state && state.coins !== window.balances.at(-1)?.coins) {
          const {hp, coins, activeModal} = state;
          window.balances.push({hp, coins, activeModal, seconds:Math.round(performance.now()/1000)});
        }
      }, 500);
    });
    const shop = page.locator('#hud-shop-btn');
    if (os === 'web') {
      assert.equal(await shop.count(),0);
      console.log('PASS shop hidden in web build'); await page.close(); continue;
    }
    const tap = id => page.locator('[data-shop="'+id+'"]').tap();
    await page.screenshot({path:'qa-artifacts/'+os+'-hud.png'});
    await shop.tap();
    assert.equal(await page.locator('.hud-dock-light:visible').filter({hasText:/farmer.s cottage/i}).count(), 0);
    // Unpublished store products leave Restore and voluntary videos accessible.
    for (const id of ['forage_heart', 'forage_spring']) {
      const buy = page.locator('[data-shop="' + id + '"]');
      assert.equal(await buy.textContent(), 'Unavailable');
      assert.equal(await buy.isEnabled(), false);
    }
    await page.setViewportSize({width:568,height:320});
    await page.waitForTimeout(220);
    await page.screenshot({path:'qa-artifacts/'+os+'-shop-inactive.png'});
    assert.equal(await page.locator('[data-shop="watch"]').isEnabled(), true);
    assert.equal(await page.locator('[data-shop="restore"]').isEnabled(), true);
    const preview = page.locator('[data-preview]');
    if (os === 'android') {
      const stats = () => page.evaluate(() => {
        const {maxHp, maxEnergy} = window.__QA_API__.getStateSnapshot();
        return [maxHp, maxEnergy, window.calls.filter(m => m === 'purchaseProduct').length];
      });
      const [hp, energy] = await stats();
      await preview.tap();
      assert.deepEqual(await stats(), [hp + 10, energy + 10, 0]);
      await page.locator('[data-exit]').tap();
      assert.deepEqual(await stats(), [hp + 10, energy + 10, 0]);
      await shop.tap();
      await preview.tap();
      assert.deepEqual(await stats(), [hp, energy, 0]);
      console.log('PASS Android free preview and manual stop without payment');
    } else assert.equal(await preview.count(), 0);
    await page.evaluate(()=>window.unlisted = false);
    await tap('retry');
    await page.locator('[data-shop="forage_heart"]:enabled').waitFor();
    assert.equal(await page.locator('[data-shop="retry"]').isVisible(), false);
    for (const [width,height] of [[844,390],[568,320],[667,375],[932,430],[390,844],[1024,768]]) {
      await page.setViewportSize({ width,height });
      await page.waitForTimeout(210);
      const invalid = await page.locator('.island-shop button:visible').evaluateAll(bs=>bs.flatMap(b=>{
        const r=b.getBoundingClientRect();
        const el=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
        return r.width < 44 || r.height < 44 || r.left < 0 || r.right>innerWidth+1 || r.bottom>innerHeight+1 || !b.contains(el) ? [[b.textContent, r.toJSON()]] : [];
      }));
      await page.screenshot({path:'qa-artifacts/'+os+'-shop-'+width+'.png'});
      assert.deepEqual(invalid,[],os+width+JSON.stringify(invalid));
    }
    await page.setViewportSize({width:844,height:390});
    const wallet = async () => parseInt(await page.locator('[data-wallet]').textContent(),10);
    const before = await wallet();
    await page.evaluate(()=>window.hold = true);
    await tap('watch');
    await page.waitForFunction(()=>!!window.finishLoading);
    const opts = await page.evaluate(()=>window.videoOptions);
    assert.equal(opts.isTesting, !process.argv.includes('--store'));
    assert.equal(opts.npa, true);
    assert.equal(opts.adId, os === 'android' ? 'ca-app-pub-4738221509957296/2333388285' : 'ca-app-pub-4738221509957296/4488632544');
    assert.equal(await page.locator('[role=status]').textContent(),'Loading video...');
    await page.locator('[data-exit]').tap();
    await page.evaluate(()=>{window.hold=false; window.finishLoading();});
    await shop.tap();
    await page.locator('[data-shop="watch"]:enabled').waitFor();
    assert.equal(await page.evaluate(()=>window.calls.includes('showRewardVideoAd')), false);
    const afterClose = await wallet();
    if (afterClose !== before) {
      console.log(os, await page.evaluate(()=>window.balances));
      await page.screenshot({path:'qa-artifacts/'+os+'-wallet-change.png'});
    }
    assert.equal(afterClose,before);
    await page.evaluate(()=>window.cancel = true);
    await tap('forage_heart');
    assert.equal(await page.locator('[data-shop="forage_heart"]').isEnabled(),true);
    await tap('watch'); assert.equal(await wallet(),before);
    await page.evaluate(()=>{window.cancel=false;window.deny=true;});
    await tap('watch'); assert.equal(await wallet(),before);
    assert.equal(await page.evaluate(()=>window.calls.filter(m=>m==='showRewardVideoAd').length),1);
    await page.evaluate(()=>window.deny=false);
    await tap('watch'); assert.equal(await wallet(),before+25);
    await tap('privacy');
    await page.evaluate(()=>window.pending = true);
    await tap('forage_heart');
    assert.equal(await page.locator('[data-shop="forage_heart"]').isEnabled(), true);
    assert.match(await page.locator('[role=status]').textContent(), /Awaiting store confirmation/);
    await page.evaluate(()=>window.pending = false);
    await tap('forage_heart');
    await page.locator('[data-shop="forage_heart"]:disabled').waitFor();
    assert.equal(await page.locator('[data-shop="forage_heart"]').textContent(),'Owned');
    await tap('restore');
    assert.equal(await page.locator('[data-shop="forage_spring"]').textContent(),'Owned');
    await page.locator('[data-exit]').tap(); await shop.waitFor({state:'visible'});
    for (const [width, height] of [[568,320], [667,375], [844,390], [932,430], [390,844], [1024,768]]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(220);
      const hit = await shop.boundingBox();
      assert.ok(hit && hit.height >= 44 && hit.width >= 44, os + width + JSON.stringify(hit));
      if (width === 568 || width === 390) await page.screenshot({path:'qa-artifacts/'+os+'-hud-'+width+'.png'});
      await shop.tap();
      await page.locator('[data-exit]').tap();
    }
    assert.equal(await page.locator('.island-shop').count(),0);
    await page.locator('#hud-settings-btn').tap();
    const policy = page.getByRole('link', { name: 'Privacy Policy' });
    await policy.waitFor({state:'visible'});
    const url = 'https://www.drunkyetistudio.com/privacy/forage-ahead/';
    assert.equal(await policy.getAttribute('href'), url);
    for (const [width,height] of [[568,320],[844,390],[1024,768]]) {
      await page.setViewportSize({width,height});
      await policy.scrollIntoViewIfNeeded();
      await page.waitForFunction(() => document.querySelector('.settings-privacy')?.getBoundingClientRect().height >= 44);
      await page.screenshot({path:'qa-artifacts/'+os+'-privacy-'+width+'.png'});
    }
    // Intercept the external link so the test never sends user data or leaves the game.
    await page.route(url, route => route.fulfill({status:204}));
    await Promise.all([page.waitForRequest(url), policy.tap()]);
    console.log('PASS',os,'Settings privacy link');
    console.log('PASS',os,await page.evaluate(()=>window.calls));
    await page.close();
  }
} finally { await browser.close();server.close(); }
