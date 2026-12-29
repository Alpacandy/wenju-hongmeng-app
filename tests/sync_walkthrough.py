"""Native WenjuPC verification. Never send a question or clear an existing session."""
import hashlib
import json
import os
import time
from pathlib import Path
from instrument_walkthrough import BUNDLE, OUT, click, enter_text, event, find, hdc, input_event, point, require, shot, tree

SECTIONS = [
    ['rank','mirror','walk','harbor','basis','mountain'],
    ['order','shear','kernel-image','linearity','eigen','linear3d','cube','sphere','map','svd'],
    ['system','projection','fit','exact3','exact32','exact23']
]
EXPECTED = {'rank':'秩 2','mirror':'0.50 ×','walk':'4.243 m','basis':'(4.95, -0.707)','mountain':'5 / 128',
    'order':'第一步','shear':'1 ×','kernel-image':'(0, 0)','linearity':'(1, 1)','eigen':'不共线','linear3d':'1',
    'map':'秩 2','svd':'2.236 ×'}
VERDICTS = {'system':'unique','projection':'closest','fit':'closest','exact3':'unique','exact32':'unique','exact23':'family'}
def swipe(node,x0,y0,x1,y1):
    input_event('swipe',*point(node,x0,y0),*point(node,x1,y1),520)
    time.sleep(.3)

def gallery(section):
    n=tree()
    if not find('lab-section-0',n):
        key='lab-switch' if find('lab-switch',n) else 'labs-open'
        click(key,n)
        n=tree()
    if not find('lab-open-'+SECTIONS[section][0],n):
        click('lab-section-'+str(section),n)
        n=tree()
    require('lab-open-'+SECTIONS[section][0],n)
    return n

def run():
    h=Path('verification/distribution/wenju-2in1-internal-unsigned.hap')
    event('candidate',sha256=hashlib.sha256(h.read_bytes()).hexdigest())
    n=tree()
    if find('landing-labs',n):click('landing-labs',n)
    n=tree()
    assert '问矩实验画廊' in require('session-switcher',n)['text'],'Use an isolated walkthrough session'
    assert not find('conversation-feed',n)
    check_returns=os.environ.get('WENJU_CHECK_RETURN')=='1'
    if check_returns:
        draft=require('prompt-text',n)['text']
        assert draft.startswith('【图像重建 · 保留层数 20 层】'), 'Expected the isolated image-reconstruction draft'
        pid=hdc('shell','pidof',BUNDLE)
        assert pid.isdigit()
    requested=os.environ.get('WENJU_LABS','').split(',')
    for j,items in enumerate(SECTIONS):
        for lab in items:
            if requested!=[''] and lab not in requested:continue
            n=gallery(j)
            if lab==items[0]:
                shot('gallery-'+str(j))
                assert not any('画面生成失败' in k.get('text','') for k in n)
            key='lab-open-'+lab
            if not find(key,n) or point(require(key,n))[1]>1850:
                input_event('swipe',760,1480,760,700,500)
                time.sleep(.45);n=tree()
            click(key,n)
            n=tree()
            if lab=='harbor':
                click('harbor-zero',n)
                assert require('harbor-distance')['text']=='3.000 km'
                click('harbor-left')
                assert require('harbor-distance')['text']=='5.000 km'
            elif j==2:
                click('lab-reset',n)
                click('lab-predict-'+VERDICTS[lab])
                n=tree()
                assert '预测一致' in require('lab-verdict',n)['text']
                assert require('equation-answer',n)['text']
                if lab.startswith('exact'):
                    click('eliminate-next',n)
                    assert '写出' not in require('eliminate-label')['text']
                    click('eliminate-prev')
            else:
                click('lab-reset',n)
                n=tree()
                click('lab-stop-1',n)
                n=tree()
                if lab in EXPECTED:
                    reading=require('lab-reading',n)['text']
                    assert reading==EXPECTED[lab], (lab,reading,EXPECTED[lab])
                if lab in ('rank','linear3d','cube','sphere'):
                    swipe(require('lab-map',n),.38,.38,.64,.49)
                if lab in ('cube','sphere'):
                    p=require('lab-map')
                    input_event('click',*point(p,.54,.41));time.sleep(.2)
                if lab=='map':
                    for i in [0,2,3,1]:
                        click('map-step-'+str(i))
                    click('lab-stop-2')
                if lab=='mountain':
                    assert '相对误差' in require('lab-note')['text']
                    click('lab-stop-3');assert '0%' in require('lab-note')['text']
                    click('lab-stop-2')
                elif lab in ('mirror','walk','basis','eigen','order','linearity','kernel-image','shear'):
                    click('lab-stop-2')
            shot('lab-'+lab)
            n=tree()
            assert find('lab-switch',n) and not find('session-save-retry',n)
            assert not any('画面生成失败' in k.get('text','') for k in n)
            if check_returns and j==2:
                # A retiring equation view must not recompute with the incoming image's empty fields.
                click('lab-return-draft',n)
                n=tree()
                assert hdc('shell','pidof',BUNDLE)==pid, 'Process changed during experiment switch'
                assert require('lab-reading',n)['text']=='20 / 128' and find('lab-map',n)
                assert require('prompt-text',n)['text']==draft and not find('session-save-retry',n)
                assert not find('equation-answer',n) and not find('conversation-feed',n)
                event('returned',source=lab,target='mountain',same_process=True,draft_preserved=True)
            event('passed',case=lab)
    print('PASS selected native experiments',flush=True)

if __name__=='__main__':run()
