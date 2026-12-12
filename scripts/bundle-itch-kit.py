from pathlib import Path
import hashlib,zipfile
root=Path.cwd()
kit=root/'release/itch-kit'
def digest(file):
    with file.open('rb') as stream: return hashlib.file_digest(stream,'sha256').hexdigest()
downloads=sorted([*kit.glob('*.tar.gz'),kit/'forage-ahead-html5.zip'])
(kit/'SHA256SUMS.txt').write_text(''.join(f'{digest(file)}  {file.name}\n' for file in downloads),encoding='ascii')
out=kit.parent/'forage-ahead-itch-kit.zip'
temp=out.with_suffix('.partial')
with zipfile.ZipFile(temp,'w',compression=zipfile.ZIP_STORED) as bundle:
    for file in sorted(kit.rglob('*')):
        if file.is_file(): bundle.write(file,file.relative_to(kit))
with zipfile.ZipFile(temp) as bundle:
    assert bundle.testzip() is None
    names=bundle.namelist()
    assert all(p.name in names for p in downloads)
    assert 'forage-ahead-gameplay-teaser.mp4' in names and 'screenshots/discovery.png' in names
temp.replace(out)
print('Verified full kit:',len(names),'files;',out.stat().st_size,'bytes')
print((kit/'SHA256SUMS.txt').read_text())

