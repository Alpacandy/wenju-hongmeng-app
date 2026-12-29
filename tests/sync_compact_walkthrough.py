"""Resize only the gallery test window. No chat, account actions or system DPI edits."""
from pathlib import Path
import hashlib
import re
import time

from PIL import Image
from instrument_walkthrough import OUT, click, event, find, hdc, require, shot, tree
from sync_models_walkthrough import studio


def window():
    records = hdc('shell', 'hidumper', '-s', 'WindowManagerService', '-a', '-a')
    rows = [line for line in records.splitlines() if re.match(r'\s*wenju\d*\s', line)]
    assert len(rows) == 1, 'Expected one active Wenju application window'
    match = re.search(r'\[\s*(-?\d+)\s+(-?\d+)\s+(\d+)\s+(\d+)\s*\]', rows[0])
    assert match, 'Cannot measure Wenju window'
    return tuple(map(int, match.groups()))


def resize(width, height):
    x, y, w, h = window()
    assert w < 3000, 'Resize requires a floating window'
    hdc('shell', 'uinput', '-M', '-g', x+w-3, y+h-3, x+width-3, y+height-3, 650)
    time.sleep(.8)
    box = window()
    event('guest window', requested=[width, height], actual=box)
    assert abs(box[2]-width) < 13 and abs(box[3]-height) < 13, box
    return box


def capture(name, box, ids):
    nodes = tree()
    x, y, width, height = box
    controls = {}
    for key in ids:
        node = find(key,nodes)
        if not node:
            continue
        a, b, c, d = node['rect']
        controls[key] = [a-x, b-y, c-a, d-b]
    event('visible controls', name=name, controls=controls)
    shot(name)
    with Image.open(OUT/(name+'.png')) as raw:
        assert raw.size == (3120, 2080)
        preview = raw.crop((x, y, x+width, y+height)).convert('RGB')
        preview.thumbnail((1160, 960))
        dest = OUT/(name+'.jpg')
        while True:
            preview.save(dest, quality=80, optimize=True, dpi=(180, 180))
            if dest.stat().st_size < 249000:
                break
            preview.thumbnail((int(preview.width*.9), int(preview.height*.9)))
    assert set(ids)==set(controls),('Missing controls',sorted(set(ids)-set(controls)))
    for key, (left, top, w, h) in controls.items():
        assert min(w, h)>0 and left>=0 and top>=0 and left+w<=width+2 and top+h<=height+2, (key, controls[key])
        if key in ('lab-map','harbor-map'):
            assert h>=210 and w>=280, ('Diagram too small',controls[key])
        elif key in ('lab-edit','lab-cite','equation-cite','lab-predict-unique','lab-alternate','check-cite','lab-check',
                      'lab-photo-intake','problem-pick','problem-confirm','problem-cancel'):
            assert h>=45,('Button clipped',key,controls[key])
    assert not any('画面生成失败' in a.get('text','') for a in nodes)
    return nodes


def run():
    hap = Path('verification/distribution/wenju-2in1-internal-unsigned.hap')
    event('candidate', sha256=hashlib.sha256(hap.read_bytes()).hexdigest())
    nodes = studio()
    assert '问矩实验画廊' in require('session-switcher',nodes)['text']
    draft = require('prompt-text',nodes)['text']
    assert '图像重建' in draft and require('lab-reading',nodes)['text']=='20 / 128'
    start = window()
    assert start[2]>=3000, 'Start in the maximized app on the test desktop'
    try:
        click('EnhanceMaximizeBtn', nodes)
        time.sleep(.8)
        for width, height in ((1311,825),(1024,820)):
            box = resize(width, height)
            tag = str(width)+'-'
            click('compact-pane-0')
            nodes = capture(tag+'image',box,['lab-switch','lab-map','lab-play','lab-cite','lab-reading'])
            assert require('lab-reading',nodes)['text']=='20 / 128'
            click('compact-pane-1',nodes)
            nodes = capture(tag+'chat',box,['prompt-text','dock-model','compact-pane-0'])
            assert require('prompt-text',nodes)['text']==draft
            click('compact-pane-0',nodes)
            click('lab-switch')
            click('lab-section-1')
            nodes = capture(tag+'gallery',box,['lab-section-0','lab-section-2','lab-open-order','lab-photo-intake'])
            click('lab-photo-intake',nodes)
            nodes = capture(tag+'review',box,['problem-pick','problem-confirm','problem-cancel'])
            click('problem-cancel',nodes)
            nodes=tree()
            assert not find('problem-pick',nodes)
            click('lab-open-order',nodes)
            nodes = capture(tag+'order',box,['lab-undo','lab-check','lab-reading','lab-map','lab-cite'])
            click('lab-check',nodes)
            nodes = capture(tag+'checks',box,['checks-close','check-answer','check-cite'])
            click('checks-close',nodes)
            click('lab-switch')
            click('lab-section-2')
            click('lab-open-system')
            nodes = capture(tag+'equation',box,['lab-edit','equation-cite','lab-check','lab-alternate','lab-predict-unique'])
            click('lab-predict-unique',nodes)
            nodes=tree()
            assert '预测一致' in require('lab-verdict',nodes)['text']
            click('lab-retry',nodes)
            nodes=tree()
            require('lab-predict-unique',nodes)
            click('lab-switch',nodes)
            click('lab-section-0')
            click('lab-open-harbor')
            nodes = capture(tag+'harbor',box,['harbor-map','harbor-distance','harbor-play','harbor-cite'])
            click('compact-pane-1',nodes)
            click('lab-return-draft')
            nodes=tree()
            assert require('lab-reading',nodes)['text']=='20 / 128'
            assert not find('session-save-retry',nodes)
            event('passed',case=tag+'compact-and-cited-position')
    finally:
        if window()[2]<3000:
            click('EnhanceMaximizeBtn')
            time.sleep(.85)
        event('restored',actual=window())
    nodes=tree()
    assert window()[2]>=3000 and require('prompt-text',nodes)['text']==draft
    assert not find('conversation-feed',nodes) and 'Qwen4-Max' in require('dock-model',nodes)['text']
    print('PASS two compact sizes, gallery, board, checks, equations, conversation and restore')


if __name__ == '__main__':
    run()
