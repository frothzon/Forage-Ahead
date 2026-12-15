"""Check the store artifacts against the game's static files and native configuration."""
import hashlib
import json
from pathlib import Path
import plistlib
import sys
import zipfile

root = Path(__file__).resolve().parent.parent
ads = json.loads((root / 'src/core/mobileAds.json').read_text('utf-8'))
platform_id = 'com.forageahead.arpg'
def verify(path):
    with zipfile.ZipFile(path) as archive:
        if path.suffix == '.aab':
            platform = 'android'
            prefix = 'base/assets/'
            manifest = archive.read('base/manifest/AndroidManifest.xml')
            for entry in [platform_id, ads[platform]['app'], 'com.android.vending.BILLING']:
                assert entry.encode() in manifest, entry
            assert any(n.startswith('META-INF/') and n.endswith('.RSA') for n in archive.namelist())
            registry = archive.read(prefix + 'capacitor.plugins.json')
        elif path.name.endswith('.xcarchive.zip'):
            platform = 'ios'
            prefix = next(n for n in archive.namelist() if n.endswith('/Products/Applications/App.app/Info.plist'))[:-len('Info.plist')]
            info = plistlib.loads(archive.read(prefix + 'Info.plist'))
            assert info['CFBundleIdentifier'] == platform_id
            assert info['GADApplicationIdentifier'] == ads[platform]['app']
            assert set(info['UIDeviceFamily']) == {1, 2}
            print('iOS version', info['CFBundleShortVersionString'], 'build', info['CFBundleVersion'])
            registry = archive.read(prefix + 'capacitor.config.json')
        else:
            raise ValueError('Pass a signed .aab or zipped .xcarchive')
        for plugin in (b'NativePurchases', b'AdMob'):
            assert plugin in registry, plugin
        prefix += 'public/'
        page = archive.read(prefix + 'index.html')
        assert page == (root / 'dist/index.html').read_bytes()
        main = next(p for p in (root / 'dist/assets').glob('index-*.js') if p.name.encode() in page)
        data = archive.read(prefix + 'assets/' + main.name)
        assert data == main.read_bytes()
        for key in (ads[platform]['rewarded'], 'forage_heart', 'forage_spring', 'prepareRewardVideoAd', 'Loading video...'):
            assert key.encode() in data, key
        assert b'ca-app-pub-3940256099942544' not in data
        for icon in ('coin', 'potion_red', 'potion_blue'):
            assert archive.getinfo(prefix + 'assets/ui_icons/' + icon + '.png').file_size > 0
        with path.open('rb') as f:
            print(platform, path.name, 'OK', hashlib.file_digest(f, 'sha256').hexdigest())

if __name__ == '__main__':
    if len(sys.argv) < 2:
        raise SystemExit('Pass one or more .aab or .xcarchive.zip filenames')
    for filename in sys.argv[1:]:
        verify(Path(filename))
