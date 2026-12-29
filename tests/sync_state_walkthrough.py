"""Round-trip tests for the dedicated, unsent gallery demonstration."""
from sync_walkthrough import *
from instrument_walkthrough import popup_item, choose_document
import re

def session_count():
    click('session-switcher')
    line=require('查找与管理全部实验')['text']
    count=re.search(r'·\s*(\d+)',line)
    assert count,'No session count in session switcher'
    input_event('keyEvent',2070)
    require('lab-reading')
    return int(count[1])

def verify_duplicate(draft):
    before=session_count()
    notices=[]
    def check_notice():
        notices.append(bool(find('已导入过这个实验包',tree())))
    click('实验记录')
    popup_item('导入问矩实验包…')
    choose_document('问矩实验.wenju.json',after_confirm=check_notice)
    n=tree()
    notices.append(bool(find('已导入过这个实验包',n)))
    correct=bool(find('lab-map',n)) and '问矩实验画廊' in require('session-switcher',n)['text']
    unchanged=require('prompt-text',n)['text']==draft and require('lab-reading',n)['text']=='20 / 128'
    after=session_count()
    event('duplicate import check',counts=[before,after],notice_visible=notices,same_session=correct,draft_and_layer=unchanged)
    assert any(notices) and before==after and correct and unchanged, 'Duplicate notice, session count or saved position failed'
    event('passed',case='legacy-duplicate-preserves-current-lab')

def open_lab(section,name):
    n=gallery(section)
    click('lab-open-'+name,n)
    require('lab-switch')

def run():
    n=tree()
    if find('进入实验探究工作台',n):click('进入实验探究工作台',n)
    assert '问矩实验画廊' in require('session-switcher')['text']
    assert not find('conversation-feed')
    open_lab(2,'exact3')
    click('lab-reset')
    click('lab-edit')
    enter_text('lab-field-0','1/0')
    click('lab-fields-apply')
    require('分母不能为 0')
    enter_text('lab-field-0','1/2')
    click('lab-fields-apply')
    click('lab-predict-unique')
    assert '(2, 3, 2)' in require('equation-answer')['text']
    shot('fraction-result')
    click('lab-alternate')
    assert not find('equation-answer')
    click('lab-predict-family');require('预测一致')
    click('lab-reset')
    event('passed',case='exact-error-fraction-edit-prediction-reset')
    open_lab(0,'rank')
    click('lab-stop-3')
    require('秩 0')
    click('lab-stop-2')
    require('秩 1')
    play=require('lab-play')
    input_event('click',*point(play))
    time.sleep(.65)
    live=tree()
    assert require('lab-play',live)['text']=='暂停'
    input_event('click',*point(play))
    time.sleep(.3)
    assert require('lab-play')['text']=='继续'
    input_event('click',*point(play))
    time.sleep(.45)
    input_event('click',*point(play))
    time.sleep(.3)
    assert require('lab-play')['text']=='继续'
    click('lab-reset');require('秩 3')
    click('lab-why');click('回到实验')
    event('passed',case='rank-0-1-3-reset-explain-pause')
    open_lab(0,'mountain')
    click('lab-stop-2')
    assert require('lab-reading')['text']=='20 / 128'
    before=require('lab-note')['text']
    assert '相对误差' in before
    click('lab-cite')
    draft=require('prompt-text')['text']
    assert '【图像重建 · 保留层数 20 层】' in draft
    click('lab-cite')
    assert require('prompt-text')['text']==draft
    swipe(require('lab-map'),.23,.52,.78,.52)
    assert require('lab-reading')['text']!='20 / 128'
    open_lab(0,'mirror')
    click('lab-stop-3')
    assert require('lab-reading')['text']=='1.00 ×'
    shot('bird-full')
    click('lab-return-draft')
    assert require('lab-reading')['text']=='20 / 128' and require('lab-note')['text']==before
    shot('revisit-cited')
    event('passed',case='drag-image-cross-lab-citation')
    hdc('shell','aa','force-stop',BUNDLE)
    time.sleep(.6)
    assert 'success' in hdc('shell','aa','start','-a','EntryAbility','-b',BUNDLE)
    time.sleep(2)
    click('进入实验探究工作台')
    n=tree()
    assert require('lab-reading',n)['text']=='20 / 128'
    assert require('prompt-text',n)['text']==draft
    assert require('lab-note',n)['text']==before and not find('session-save-retry',n)
    event('passed',case='restart-active-image-quote-and-error')
    verify_duplicate(draft)
    print('PASS dedicated gallery edits and restart',flush=True)

if __name__=='__main__':run()
