// Convert the game's existing pixel-art icon into platform resources.
import { execFileSync } from 'node:child_process';
import { readdirSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
const out = 'qa-artifacts/desktop-icons';
mkdirSync(out, { recursive: true });
function icon(dest, size, pad = size, bg = '0x00b8ff', opaque = false) {
  const filter = 'format=rgba,scale=' + size + ':' + size + ':flags=neighbor,pad=' + pad + ':' + pad + ':(ow-iw)/2:(oh-ih)/2:color=' + bg;
  execFileSync('ffmpeg', ['-y','-loglevel','error','-i','public/favicon.png','-vf',filter + (opaque ? ',format=rgb24' : ''), '-frames:v','1',dest]);
}
const catalog = 'ios/App/App/Assets.xcassets';
icon(catalog + '/AppIcon.appiconset/AppIcon-512@2x.png',1024,1024,'0x00b8ff',true);
icon(catalog + '/Splash.imageset/splash-2732x2732.png',480,2732,'0x142d2d',true);
for (const i of [1,2]) copyFileSync(catalog + '/Splash.imageset/splash-2732x2732.png',catalog + '/Splash.imageset/splash-2732x2732-' + i + '.png');
const res = 'android/app/src/main/res';
for (const [density, size] of Object.entries({mdpi:48,hdpi:72,xhdpi:96,xxhdpi:144,xxxhdpi:192})) {
  const dir = res + '/mipmap-' + density;
  icon(dir + '/ic_launcher.png',size);
  copyFileSync(dir+'/ic_launcher.png',dir + '/ic_launcher_round.png');
  icon(dir + '/ic_launcher_foreground.png',size*1.25,size*2.25,'black@0');
}
for (const d of readdirSync(res).filter(d => /^drawable(-land-|-port-|$)/.test(d))) {
  icon(res + '/' + d + '/splash.png', 256, 1280, '0x142d2d',true);
}
writeFileSync(res + '/values/ic_launcher_background.xml','<resources>\n    <color name="ic_launcher_background">#00B8FF</color>\n</resources>\n');
icon(out + '/Forage.ico',256);
