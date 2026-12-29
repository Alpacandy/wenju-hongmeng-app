"""Exercise local photo review. Never click the remote transcription control."""
import hashlib
import os
from pathlib import Path
from instrument_walkthrough import DOWNLOAD, OUT, click, choose_document, dismiss_picker, enter_text, event, find, hdc, picker_nodes, require, shot, tree
from sync_models_walkthrough import studio, switch


def test_image():
    p=Path(os.environ['WENJU_REVIEW_IMAGE']).resolve(strict=True)
    assert p.suffix.lower()=='.jpg' and 2000<p.stat().st_size<420000
    name='WJ-'+hashlib.sha256(p.read_bytes()).hexdigest()[:8]+'.jpg'
    if name not in hdc('shell','ls','-A',DOWNLOAD).splitlines():
        hdc('file','send',p,DOWNLOAD+name)
    received=OUT/'test-roundtrip.jpg'
    hdc('file','recv',DOWNLOAD+name,received)
    assert received.read_bytes()==p.read_bytes(), 'Test image on device does not match original'
    return name


def read_cells(nodes):
    return [require('problem-cell-'+str(i),nodes)['text'] for i in range(6)]


def run():
    h=Path('verification/distribution/wenju-2in1-internal-unsigned.hap')
    event('candidate',sha256=hashlib.sha256(h.read_bytes()).hexdigest())
    n=studio()
    assert '问矩实验画廊' in require('session-switcher',n)['text']
    assert require('lab-reading',n)['text']=='20 / 128' and 'Qwen4-Max' in require('dock-model',n)['text']
    draft=require('prompt-text',n)['text']
    img=test_image()
    click('lab-switch',n)
    click('lab-photo-intake')
    n=tree()
    assert find('problem-pick',n) and not find('problem-ocr',n)
    click('problem-confirm',n)
    assert '请填写' in require('problem-message')['text']
    click('problem-pick')
    picker_nodes()
    dismiss_picker()
    n=tree()
    assert find('problem-pick',n) and not find('problem-preview',n)
    click('problem-cancel',n)
    click('lab-gallery-close')
    n=tree()
    assert require('lab-reading',n)['text']=='20 / 128'
    event('passed',case='empty-form-rejected-cancel-file-and-return')
    n=switch('deepseek-flash')
    click('lab-switch',n)
    click('lab-photo-intake')
    n=tree()
    assert require('problem-ocr',n)['enabled']=='false'
    click('problem-pick',n)
    choose_document(img)
    require('problem-preview')
    n=tree()
    assert require('problem-ocr',n)['enabled']=='true' and all(not x.strip() for x in read_cells(n))
    click('problem-remove',n)
    n=tree()
    assert not find('problem-preview',n) and require('problem-ocr',n)['enabled']=='false'
    click('problem-pick',n)
    choose_document(img)
    require('problem-preview')
    enter_text('problem-paste','A=[[1,2],[1,2]] b=[1,3]')
    click('problem-fill')
    n=tree()
    assert read_cells(n)==['1','2','1','1','2','3']
    shot('photo-review')
    enter_text('problem-paste','A=[[1,2],[1/0,2]] b=[1,3]')
    click('problem-fill')
    n=tree()
    assert '分母不能为 0' in require('problem-message',n)['text']
    assert read_cells(n)==['1','2','1','1','2','3']
    event('passed',case='local-photo-parse-and-refuse-invalid-overwrite')
    enter_text('problem-paste','A=[[1,2],[1,2]] b=[1,3]')
    enter_text('problem-cell-5','5')
    click('problem-confirm')
    n=tree()
    assert not find('problem-pick',n) and not find('conversation-feed',n)
    click('lab-predict-closest',n)
    n=tree()
    assert '预测一致' in require('lab-verdict',n)['text']
    assert '(3, 3)' in require('equation-answer',n)['text']
    shot('photo-solved')
    click('lab-undo',n)
    click('lab-predict-closest')
    assert '(2, 2)' in require('equation-answer')['text']
    click('lab-redo')
    click('lab-predict-closest')
    assert '(3, 3)' in require('equation-answer')['text']
    click('lab-undo')
    n=switch('qwen4-max')
    click('lab-return-draft',n)
    n=tree()
    assert require('prompt-text',n)['text']==draft and require('lab-reading',n)['text']=='20 / 128'
    assert not find('conversation-feed',n) and not find('session-save-retry',n)
    event('passed',case='manual-correction-projection-undo-redo-draft-safe')
    print('PASS local image, manual transcription, invalid input, commit and restore. No model request.',flush=True)


if __name__=='__main__':
    run()
