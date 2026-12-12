"""Build itch HTML and standalone Linux downloads from the production dist directory."""
import argparse
import base64
import hashlib
import io
import json
from pathlib import Path
import stat
import tarfile
import tomllib
import urllib.request
import zipfile

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / 'dist'
OUT = ROOT / 'release' / 'itch-kit'
CACHE = ROOT / 'qa-artifacts' / 'release-cache'
VERSION = '45.7.0'
RUNTIMES = {
    'x64': ('12d485d751fd7b301898d7186704f8826e639d9d246be12edc7f3bb0090e768d', 62),
    'arm64': ('34f0aa414768e9703a00dc64fcd9e318ed4a65fa182e4ccac5e6b2e86c1121a8', 183),
}


def digest(file):
    with file.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def game_files():
    if not (DIST / 'index.html').is_file():
        raise SystemExit('Build the game with npm run build first.')
    pack = json.loads((DIST / 'assets/field-art.json').read_bytes())
    manifest = json.loads((ROOT / 'src/data/assetManifest.json').read_bytes())
    # The bestiary displays the first idle frame directly in the DOM.
    keep = set()
    for monster in manifest['monsters'].values():
        actions = monster['anims']
        idle = actions.get('idle') or next(iter(actions.values()))
        keep.add(manifest['images'][idle['key']]['path'])
    source = '\n'.join(p.read_text(encoding='utf-8-sig') for p in (ROOT / 'src').rglob('*')
                       if p.suffix in ('.ts', '.css'))
    files = {}
    for file in sorted(DIST.rglob('*')):
        if not file.is_file():
            continue
        name = file.relative_to(DIST).as_posix()
        # The Phaser loader already reads these sheets from field-art.json.
        # Loose UI skin fallbacks are needed for DOM buttons, including toggled states.
        # NPC conversations use sprite keys as DOM portraits, including the roaming merchant.
        # Keep every NPC file and animal/hero idle sheet accessible by URL.
        packed_only = name.startswith(('assets/heroes/', 'assets/animals/', 'assets/monsters/')) and 'idle' not in file.stem.lower()
        if name.startswith(('assets/sprout_ui/buttons/', 'assets/sprout_ui/controls/', 'assets/sprout_ui/frames/',
                            'assets/sprout_ui/dialogue/', 'assets/sprout_ui/emotes/', 'assets/sprout_ui/moods/')):
            packed_only = file.stem not in source
        if name.startswith('assets/sprout_ui/icons/'):
            packed_only = name not in source
        if packed_only and name not in keep and name not in source and name in pack:
            data = pack[name]
            if not data.startswith('data:image/png;base64,') or base64.b64decode(data.split(',', 1)[1]) != file.read_bytes():
                raise ValueError(f'Artwork mismatch: {name}')
            continue
        files[name] = file
    size = sum(p.stat().st_size for p in files.values())
    if len(files) > 1000 or size > 500_000_000:
        raise ValueError(f'itch upload exceeds limits: {len(files)} files, {size} bytes')
    return files


def web(files):
    output = OUT / 'forage-ahead-html5.zip'
    temp = output.with_suffix('.partial')
    with zipfile.ZipFile(temp, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
        for name, file in files.items():
            archive.write(file, name)
    with zipfile.ZipFile(temp) as archive:
        assert archive.testzip() is None and 'index.html' in archive.namelist()
    temp.replace(output)
    print(f'{output.name}: {len(files)} files, {output.stat().st_size:,} bytes', flush=True)


def add_bytes(archive, name, payload, mode=0o644):
    info = tarfile.TarInfo(name)
    info.size = len(payload)
    info.mode = mode
    archive.addfile(info, io.BytesIO(payload))


def linux(arch, files):
    name = f'electron-v{VERSION}-linux-{arch}.zip'
    cached = CACHE / name
    CACHE.mkdir(parents=True, exist_ok=True)
    sha, machine = RUNTIMES[arch]
    if not cached.exists():
        url = f'https://github.com/electron/electron/releases/download/v{VERSION}/{name}'
        staged = cached.with_suffix('.download')
        urllib.request.urlretrieve(url, staged)
        if digest(staged) != sha:
            raise ValueError(f'Incorrect SHA-256 for {name}')
        staged.replace(cached)
    if digest(cached) != sha:
        raise ValueError(f'Incorrect SHA-256 for {name}')
    output = OUT / f'forage-ahead-linux-{arch}.tar.gz'
    temp = output.with_suffix('.partial')
    prefix = 'forage-ahead/'
    with zipfile.ZipFile(cached) as runtime, tarfile.open(temp, 'w:gz', compresslevel=5) as archive:
        # itch looks for its launcher description at the archive root.
        add_bytes(archive, '.itch.toml', b'[[actions]]\nname = "play"\npath = "forage-ahead/forage-ahead"\n')
        for entry in runtime.infolist():
            if entry.is_dir() or entry.filename == 'resources/default_app.asar':
                continue
            info = tarfile.TarInfo(prefix + ('forage-ahead' if entry.filename == 'electron' else entry.filename))
            permissions = entry.external_attr >> 16
            info.mode = stat.S_IMODE(permissions) or 0o644
            with runtime.open(entry) as stream:
                if stat.S_ISLNK(permissions):
                    info.type = tarfile.SYMTYPE
                    info.linkname = stream.read().decode()
                    archive.addfile(info)
                else:
                    info.size = entry.file_size
                    archive.addfile(info, stream)
        for source, dest, mode in [('main.cjs','resources/app/main.cjs',0o644), ('package.json','resources/app/package.json',0o644),
                                   ('.itch.toml','.itch.toml',0o644), ('README.txt','README.txt',0o644), ('install-menu.sh','install-menu.sh',0o755)]:
            content = (ROOT / 'desktop' / source).read_text(encoding='utf-8-sig').encode()
            add_bytes(archive, prefix + dest, content, mode)
        for asset, file in files.items():
            add_bytes(archive, prefix + 'resources/app/game/' + asset, file.read_bytes())
    # Read the finished archive on this architecture-independent build host.
    with tarfile.open(temp, 'r:gz') as archive:
        action = tomllib.loads(archive.extractfile('.itch.toml').read().decode())['actions'][0]
        binary = archive.getmember(action['path'])
        header = archive.extractfile(binary).read(20)
        assert binary.mode & 0o111 and header[:6] == b'\x7fELF\x02\x01'
        assert int.from_bytes(header[18:20], 'little') == machine
        assert archive.getmember(prefix + 'install-menu.sh').mode == 0o755
        assert archive.extractfile(prefix + 'resources/app/game/favicon.png').read() == (ROOT / 'public/favicon.png').read_bytes()
        assert all(prefix + 'resources/app/game/' + asset in archive.getnames() for asset in ['index.html','assets/field-art.json'])
    temp.replace(output)
    print(f'{output.name}: verified ELF machine {machine}, {output.stat().st_size:,} bytes', flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('targets', nargs='*', default=['web', *RUNTIMES])
    targets = parser.parse_args().targets
    OUT.mkdir(parents=True, exist_ok=True)
    assets = game_files()
    for target in targets:
        if target == 'web':
            web(assets)
        elif target in RUNTIMES:
            linux(target, assets)
        else:
            parser.error(f'Unknown target {target}')
    downloads = [OUT / 'forage-ahead-html5.zip', *(OUT / f'forage-ahead-linux-{arch}.tar.gz' for arch in RUNTIMES)]
    if all(file.exists() for file in downloads):
        (OUT / 'SHA256SUMS.txt').write_text(''.join(f'{digest(file)}  {file.name}\n' for file in downloads), encoding='ascii')

