"""Offline checks on WenjuPC. Only edit the new session created by this run."""
import hashlib
import json
import re
import time
from pathlib import Path
from instrument_walkthrough import BUNDLE, OUT, click, enter_text, event, find, hdc, input_event, point, require, shot, tree

def expect(key, text):
    actual = require(key)['text']
    if actual != text:
        raise AssertionError(f'{key} expected {text!r}, found {actual!r}')

def manager():
    click('session-switcher')
    click('查找与管理全部实验')
    require('session-search')

def run():
    package = Path('verification/distribution/wenju-2in1-internal-unsigned.hap')
    digest = hashlib.sha256(package.read_bytes()).hexdigest()
    event('package under test', sha256=digest)
    nodes = tree()
    if find('进入实验探究工作台', nodes):
        click('进入实验探究工作台', nodes)
    require('session-switcher')
    manager()
    click('session-add')
    nodes = tree()
    assert '实验会话' in require('session-switcher',nodes)['text']
    assert not find('session-save-retry',nodes)
    assert require('trajectory-count',nodes)['text']=='1 / 1'
    assert not find('conversation-feed',nodes)
    manager()
    nodes = tree()
    active = next(n for n in nodes if n['text'].startswith('当前实验') and '0 条消息' in n['text'])
    key = min((n for n in nodes if n.get('id','').startswith('session-rename-')),
              key=lambda n: abs(point(n)[1]-point(active)[1]))
    assert abs(point(key)[1]-point(active)[1])<60
    sid=key['id'].removeprefix('session-rename-')
    assert re.fullmatch(r'sess-\d+-\d+',sid)
    (OUT/'new-test-session.txt').write_text(sid,encoding='utf-8')
    title='航线与正交投影'
    click(key['id'],nodes)
    enter_text('session-title-field',title)
    click('session-rename-confirm')
    enter_text('session-search',title)
    require('session-open-'+sid)
    shot('find-renamed')
    click('session-remove-'+sid)
    click('取消')
    click('session-open-'+sid)
    assert title in require('session-switcher')['text']
    event('passed',case='new-search-rename-cancel-delete')
    click('toolbox')
    enter_text('matrix-3','0.000002')
    time.sleep(.5)
    nodes=tree()
    assert [require('matrix-metric-'+str(i),nodes)['text'] for i in range(3)]==['0.000002','2','0']
    shot('small-determinant')
    click('close-toolbox')
    click('scrub-prev')
    expect('board-det','det(A) = 1.00')
    click('scrub-next')
    expect('board-det','det(A) = 0.000002')
    click('toolbox')
    click('preset-singular')
    time.sleep(.55)
    expect('matrix-metric-1','1')
    click('close-toolbox')
    shot('rank-one')
    event('passed',case='matrix-typing-metrics-undo-redo-rank-one')
    click('⌂')
    click('landing-harbor')
    expect('harbor-distance','5.000 km')
    click('harbor-zero')
    expect('harbor-distance','3.000 km')
    click('harbor-left')
    expect('harbor-distance','5.000 km')
    click('harbor-right')
    c=require('harbor-map')
    input_event('swipe',*point(c,.85,.69),*point(c,.52,.69),560)
    offset=require('harbor-offset')['text']
    distance=require('harbor-distance')['text']
    assert not offset.endswith('4.0 km')
    click('harbor-cite')
    draft=require('prompt-text')['text']
    assert '【最短航线' in draft and distance.split()[0] in draft
    click('harbor-left')
    click('harbor-return-draft')
    expect('harbor-offset',offset)
    click('harbor-why')
    click('回到实验')
    time.sleep(1)
    shot('harbor-observation')
    event('passed',case='drag-comparison-citation-reference',offset=offset,distance=distance)
    assert title in require('session-switcher')['text']
    assert not find('session-save-retry')
    hdc('shell','aa','force-stop',BUNDLE)
    time.sleep(.7)
    assert 'success' in hdc('shell','aa','start','-a','EntryAbility','-b',BUNDLE)
    time.sleep(2)
    click('进入实验探究工作台')
    expect('harbor-offset',offset)
    expect('harbor-distance',distance)
    expect('prompt-text',draft)
    assert title in require('session-switcher')['text']
    event('passed',case='cold-reopen-same-experiment')
    click('实验记录')
    click('导出问矩实验包…')
    click('取消')
    assert not find('继续导出')
    click('harbor-close')
    click('mode-3D')
    click('toolbox')
    click('space-preset-mirror')
    expect('space-det','det(A) = -2')
    click('close-toolbox')
    shot('space')
    click('mode-2D')
    click('误解与反例库')
    click('二阶幂零')
    require('乘积残差')
    shot('counterexample')
    click('概念认知图谱')
    require('knowledgeDag')
    click('graph-plus')
    click('graph-minus')
    shot('graph')
    click('实验探究工作台')
    click('harbor-open')
    expect('harbor-offset',offset)
    expect('prompt-text',draft)
    assert not find('session-save-retry')
    event('passed',case='cancel-export-3d-counterexample-graph-return')
    shot('ready')
    print(json.dumps({'status':'PASS','sha256':digest,'session':sid}),flush=True)

if __name__=='__main__':
    run()
