"""Preserve Linux launcher and executable bits for the itch.io uploader on Windows."""
import sys, tarfile, zipfile, shutil, stat
from pathlib import Path
source = Path(sys.argv[1])
target = Path(sys.argv[2])
with tarfile.open(source) as t, zipfile.ZipFile(target,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=1) as z:
    for member in t:
        info = zipfile.ZipInfo(member.name, (2026, 12, 15, 0, 0, 0))
        info.create_system = 3
        info.compress_type = zipfile.ZIP_DEFLATED
        info.external_attr = (member.mode | (stat.S_IFLNK if member.issym() else stat.S_IFREG)) << 16
        if member.issym():
            z.writestr(info,member.linkname)
        elif member.isfile():
            with t.extractfile(member) as src, z.open(info,'w') as out:
                shutil.copyfileobj(src,out)
        else:
            raise ValueError(member.name)
with zipfile.ZipFile(target) as z:
    assert z.testzip() is None
    assert z.getinfo('forage-ahead/forage-ahead').external_attr >> 16 & 0o111
    assert '.itch.toml' in z.namelist()
    print(target.name, 'verified', len(z.infolist()))
