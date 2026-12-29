"""Verify the HAP contains the exact local web assets and no browser-side team credentials."""
from html.parser import HTMLParser
from pathlib import Path, PurePosixPath
from zipfile import ZipFile
import hashlib
import json
import os
import posixpath
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / 'entry/src/main/resources/rawfile/site'
public = '--public' in sys.argv
paths = [v for v in sys.argv[1:] if v != '--public']
HAP = Path(paths[0]) if paths else ROOT / 'entry/build/default/outputs/default/entry-default-unsigned.hap'
PREFIX = 'resources/rawfile/site/'

class Assets(HTMLParser):
    def __init__(self):
        super().__init__()
        self.paths=[]
    def handle_starttag(self,tag,attrs):
        values=dict(attrs)
        if tag=='script' and 'src' in values:self.paths.append(values['src'])
        if tag=='link' and values.get('rel')=='stylesheet':self.paths.append(values['href'])

with ZipFile(HAP) as bundle:
    assert bundle.testzip() is None
    names=set(bundle.namelist())
    manifest=json.loads(bundle.read('module.json'))
    assert manifest['app']['bundleName']=='com.alpaca.wenju'
    assert bool(manifest['app'].get('debug',False)) == (not public), 'Unexpected build mode'
    if public:
        values = [os.getenv('WENJU_TEAM_API_KEY', '').encode()]
        web = Path('C:/Alpaca/teachagent-b3/js/models/ModelCatalog.js')
        if web.is_file():
            values.extend(re.findall(rb"""DEFAULT_SILICONFLOW_KEY\s*=\s*["'](sk-[A-Za-z0-9_-]+)["']""",web.read_bytes()))
        for item in bundle.namelist():
            content = bundle.read(item)
            assert not re.search(rb'sk-[A-Za-z0-9_-]{16,}',content), 'Unexpected credential-like material in '+item
            for value in values:
                if value:
                    assert value not in content and value.decode().encode('utf-16le') not in content, 'Non-public credential in '+item
        print('PASS personal release mode and all HAP entries checked for known team credentials')
    assert manifest['module']['deviceTypes']==['2in1'] and len(bundle.read('ets/modules.abc'))>0
    factors='labs/landscape.f64'
    assert bundle.read('resources/rawfile/'+factors)==(SITE.parent/factors).read_bytes()
    expected={p.relative_to(SITE).as_posix():p for p in SITE.rglob('*') if p.is_file()}
    actual={n[len(PREFIX):] for n in names if n.startswith(PREFIX) and not n.endswith('/')}
    assert actual==set(expected),actual.symmetric_difference(expected)
    for name,path in expected.items():
        data=bundle.read(PREFIX+name)
        assert data==path.read_bytes(),name
        if path.suffix not in {'.js','.html','.css'}:continue
        assert not re.search(rb'sk-[A-Za-z0-9_-]{16,}',data),name
        refs=[]
        if path.suffix=='.html':
            page=Assets()
            page.feed(data.decode('utf-8-sig'));refs=page.paths
        if path.suffix=='.css':
            refs=re.findall(r"""url\(\s*['"]?([^)'"]+)""", data.decode())
        for ref in refs:
            if ref.startswith(('data:','#')):continue
            resolved=posixpath.normpath(str(PurePosixPath(name).parent / ref))
            assert resolved in actual,(name,ref)
    required=['index.html','vendor/katex/katex.min.css','vendor/katex/katex.min.js','vendor/katex/contrib/auto-render.min.js',
              'harmony/isolated.html','harmony/formula.html','js/storage/TrajectoryRecorder.js']
    assert set(required)<=actual
    print('PASS',manifest['app']['bundleName'],manifest['app']['compileSdkVersion'],len(actual),'offline assets;',sum(n.endswith('.woff2') for n in actual),'WOFF2 fonts')
    print('HAP SHA-256',hashlib.file_digest(HAP.open('rb'),'sha256').hexdigest())
