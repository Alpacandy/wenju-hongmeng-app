"""WenjuPC model and read-only quota UI checks. Never send a chat or invoke the paid probe."""
from sync_walkthrough import *
from instrument_walkthrough import popup_item

MODELS={
    'qwen4-max':('Qwen4-Max',{'none','high'}),
    'glm-5.3-flash':('GLM-5.3-Flash',{'low','high','max'}),
    'glm-5.4':('GLM-5.4',{'low','high','max'}),
    'deepseek-flash':('DeepSeek V4.1 Flash',{'none','low','high','max'}),
    'deepseek-v4-pro':('DeepSeek V4 Pro',{'none','low','high','max'})
}
def studio():
    hdc('shell','power-shell','wakeup')
    n=tree()
    if len(n)<3:
        assert 'success' in hdc('shell','aa','start','-a','EntryAbility','-b',BUNDLE)
        time.sleep(1)
        n=tree()
    if find('进入实验探究工作台',n):click('进入实验探究工作台',n);n=tree()
    assert find('问矩实验画廊',n) and not find('conversation-feed',n)
    return n

def switch(id):
    click('dock-model')
    n=tree()
    for key in MODELS:require('dock-hosted-'+key,n)
    if id=='deepseek-flash':shot('model-menu')
    click('dock-hosted-'+id,n)
    n=tree()
    assert MODELS[id][0] in require('dock-model',n)['text']
    assert bool(find('dock-smart',n))==id.startswith('deepseek-')
    return n

def quota(n):
    click('hosted-quota',n)
    for i in range(10):
        n=tree();line=require('hosted-balance',n)['text']
        if '正在' not in line:break
        time.sleep(.5)
    assert '今日剩余' in line,line
    event('passed',case='quota-https',title='browser' if '此应用' in line else 'site')
    return n

def run():
    h=Path('verification/distribution/wenju-2in1-internal-unsigned.hap')
    event('candidate',sha256=hashlib.sha256(h.read_bytes()).hexdigest())
    n=studio()
    initial=require('prompt-text',n)['text']
    before=require('lab-reading',n)['text']
    if not find('settings-hosted',n):
        click('open-api-settings',n);n=tree()
    if not find('hosted-quota',n):click('settings-hosted',n);n=tree()
    assert require('hosted-backup',n).get('checked')!='true'
    for key,(label,levels) in MODELS.items():
        click('hosted-'+key,n)
        n=tree()
        keys={x['id'].replace('hosted-effort-','') for x in n if x.get('id','').startswith('hosted-effort-')}
        assert keys==levels,(keys,levels)
    click('hosted-backup',n)
    n=tree()
    assert require('hosted-backup',n)['checked']=='true'
    click('hosted-backup',n)
    click('settings-default')
    n=quota(tree())
    shot('settings-quota')
    click('settings-direct',n)
    n=tree()
    assert find('direct-provider',n) and find('direct-model',n)
    assert not find('hosted-quota',n)
    click('direct-provider',n)
    popup_item('DeepSeek 官方 API')
    click('direct-model')
    n=tree()
    for name in ('DeepSeek-V4.1-Flash','DeepSeek-V4-Pro','deepseek-chat · 历史兼容','deepseek-reasoner · 历史兼容'):
        require(name,n)
    shot('direct-deepseek')
    popup_item('deepseek-chat')
    n=tree()
    assert find('deepseek-chat · 历史兼容',n) and not find('deepseek-reasoner · 历史兼容',n)
    click('direct-model')
    popup_item('deepseek-reasoner')
    n=tree()
    assert find('deepseek-reasoner · 历史兼容',n) and not find('deepseek-chat · 历史兼容',n)
    event('passed',case='official-deepseek-v4-and-two-legacy-aliases')
    click('direct-provider')
    popup_item('MiniMax')
    n=tree()
    assert find('MiniMax-M3.1-Flash',n) and find('HTTPS 地址',n)
    assert not require('direct-url',n)['text'].startswith('http')
    click('direct-model',n)
    popup_item('MiniMax-M3')
    assert find('MiniMax-M3')
    click('settings-save')
    require('请填写有效')
    click('settings-hosted')
    click('hosted-glm-5.4')
    click('hosted-effort-max')
    click('settings-save')
    n=tree()
    assert 'GLM-5.4' in require('dock-model',n)['text'] and '极高' in require('dock-effort',n)['text']
    event('passed',case='five-profiles-minimax-guard-and-effort')
    n=switch('deepseek-flash')
    click('dock-web-search',n)
    assert find('仅本次提问')
    click('dock-web-read');shot('deepseek-web')
    click('dock-web-off')
    assert not find('route-hint')
    n=switch('deepseek-v4-pro')
    click('dock-smart',n)
    require('证明和极高深度使用 Pro')
    click('dock-web-read')
    assert find('仅本次提问')
    click('dock-web-off')
    click('dock-smart')
    n=switch('glm-5.3-flash')
    click('dock-effort',n)
    popup_item('低')
    assert '低' in require('dock-effort')['text']
    n=switch('qwen4-max')
    assert '高' in require('dock-effort',n)['text']
    event('passed',case='quick-switch-dock-browse-smart')
    hdc('shell','aa','force-stop',BUNDLE)
    time.sleep(.7)
    assert 'success' in hdc('shell','aa','start','-a','EntryAbility','-b',BUNDLE)
    time.sleep(1.8)
    n=studio()
    assert require('prompt-text',n)['text']==initial
    assert require('lab-reading',n)['text']==before
    assert 'Qwen4-Max' in require('dock-model',n)['text']
    click('open-api-settings',n)
    n=quota(tree())
    assert require('hosted-backup',n)['checked']!='true'
    click('settings-close' if find('settings-close',n) else '×',n)
    assert not find('settings-hosted')
    event('passed',case='restart-quota-config-and-experiment-preserved')
    print('PASS native model settings, quota GET and restart. No online chat sent.',flush=True)

if __name__=='__main__':run()
