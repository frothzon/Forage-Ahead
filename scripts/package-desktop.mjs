// Run from the packaging folder with @electron/packager 20 installed.
// stage/ contains only desktop/main.cjs, desktop/package.json and game/ (Vite output).
import { packager } from '@electron/packager';
import { resolve } from 'node:path';
import { writeFileSync } from 'node:fs';
const mac = process.platform === 'darwin';
const [dir] = await packager({
  dir: resolve('stage'), out: resolve('packages'), name: 'Forage Ahead',
  platform: mac ? 'darwin' : 'win32', arch: mac ? 'universal' : 'x64',
  appBundleId: 'com.forageahead.arpg.desktop', appVersion: '1.0.0', buildVersion:'1',
  appCategoryType: 'public.app-category.role-playing-games',
  icon: resolve(mac ? 'Forage.icns' : 'Forage.ico'),
  electronVersion: '45.7.0', electronZipDir: resolve(process.env.ELECTRON_ZIPS || '.'),
  overwrite: true, prune:false, asar:true,
  ...(mac ? {
    osxSign: { identity: 'Developer ID Application: Drunk Yeti Limited (PK5UXVPPL3)',
      hardenedRuntime:true, continueOnError:false, preAutoEntitlements:false }
  } : {win32metadata:{ CompanyName:'Drunk Yeti Limited', ProductName:'Forage Ahead', FileDescription:'Forage Ahead' }}),
});
writeFileSync(resolve(dir, '.itch.toml'), '[[actions]]\nname = "play"\npath = "Forage Ahead.' + (mac ? 'app' : 'exe') + '"\n');
console.log(dir);
