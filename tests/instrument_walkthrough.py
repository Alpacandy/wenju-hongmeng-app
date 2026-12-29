"""Run the native desktop workflows against an installed WenjuPC HAP using HDC uitest."""
import argparse
import json
import os
import re
import shlex
import subprocess
import tempfile
import time
from pathlib import Path

from PIL import Image, ImageStat

TARGET = '127.0.0.1:5555'
BUNDLE = 'com.alpaca.wenju'
OUT = Path(os.environ.get('WENJU_VERIFICATION_DIR','verification/instrument'))
OUT.mkdir(parents=True, exist_ok=True)
HDC = Path(os.environ['ProgramFiles']) / 'Huawei/DevEco Studio/sdk/default/openharmony/toolchains/hdc.exe'
REMOTE = '/data/local/tmp/wenju_instrument'
TMP = Path(tempfile.gettempdir()) / 'wenju_instrument.json'
DOWNLOAD = '/storage/media/100/local/files/Docs/Download/'


def hdc(*args):
    result = subprocess.run([str(HDC), '-t', TARGET, *map(str,args)], capture_output=True,
                            encoding='utf-8', errors='replace', timeout=50)
    output = (result.stdout + result.stderr).strip()
    if result.returncode or '[Fail]' in output or output.startswith('Error:'):
        raise RuntimeError(output)
    return output


def event(step, **data):
    record = dict(time=time.strftime('%Y-%m-%d %H:%M:%S'), step=step, **data)
    print(json.dumps(record, ensure_ascii=False), flush=True)
    with (OUT / 'walkthrough.jsonl').open('a', encoding='utf-8') as file:
        file.write(json.dumps(record, ensure_ascii=False) + '\n')


def input_event(*args):
    if args[0]=='click':
        return hdc('shell','uinput','-T','-c',*args[1:])
    return hdc('shell',shlex.join(['uitest','uiInput',*map(str,args)]))


def hover_at(x,y):
    x,y=round(x),round(y)
    output=hdc('shell','uinput','-M','-m',x,y)
    event('mouse',target=[x,y],result=output[:160],position=hdc('shell','uinput','-M','-q')[:140])


def inspect_pointer():
    ensure_studio()
    click('mode-2D')
    click('toolbox')
    click('preset-identity')
    click('close-toolbox')
    click('board-reset')
    nodes=tree()
    canvas=require('studio-canvas',nodes)
    x,y,r,b=canvas['rect']
    metrics=hdc('shell','hidumper','-s','DisplayManagerService','-a','-a')
    density=float(re.search(r'Density:\s*([\d.]+)',metrics)[1])
    unit=max(62,min(110,min(r-x,b-y)*.19/density))*density
    hover_at(x+(r-x)*.39+unit,y+(b-y)*.61)
    labels=[n.get('text','') for n in tree()]
    assert any(t.startswith('e₁') and '·' in t for t in labels), [t for t in labels if re.match(r'^-?\d+\.\d+,',t)]
    shot('basis-hover')
    click('mode-3D')
    click('toolbox')
    click('space-preset-mirror')
    assert require('space-det')['text']=='det(A) = -2'
    enter_text('space-matrix-8','-1.5')
    assert require('space-det')['text']=='det(A) = -1.5'
    click('close-toolbox')
    assert '-1.50' in require('board-det')['text']
    shot('orbit-isometric')
    click('toolbox')
    click('space-preset-unit')
    click('close-toolbox')
    click('mode-2D')
    click('概念认知图谱')
    canvas=require('knowledgeDag')
    x,y,r,b=canvas['rect']
    s=min((r-x)/1060,(b-y)/420)
    hover_at((x+r)/2+(410-530)*s,(y+b)/2+(310-210)*s)
    require('行列式与有向面积测度')
    shot('graph-hover')


def tree(system=False, attempts=3, window=None):
    args = ['-w', str(window)] if window is not None else ([] if system else ['-b', BUNDLE])
    path = REMOTE + '.json'
    try:
        result = hdc('shell','uitest','dumpLayout',*args,'-p',path)
    except subprocess.TimeoutExpired:
        if attempts<=1:
            raise
        return tree(system,attempts-1,window)
    if 'saved' not in result.lower() and attempts>1 and 'timeout' in result.lower():
        return tree(system,attempts-1,window)
    if 'saved' not in result.lower():
        raise RuntimeError(result)
    hdc('file','recv',path,TMP)
    root = json.loads(TMP.read_text(encoding='utf-8'))
    nodes = []
    def visit(n):
        a = n.get('attributes', {})
        box = re.fullmatch(r'\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]', a.get('bounds',''))
        if box:
            a['rect'] = tuple(map(int,box.groups()))
            nodes.append(a)
        for child in n.get('children',[]):
            visit(child)
    for item in root if isinstance(root,list) else [root]:
        visit(item)
    if not system and attempts>1 and not any(n.get('text') for n in nodes):
        time.sleep(.5)
        return tree(system,attempts-1,window)
    return nodes


def find(key, nodes=None, exact=False):
    nodes = tree() if nodes is None else nodes
    for a in nodes:
        if key in (a.get('id'), a.get('text'), a.get('description')):
            return a
    if not exact:
        for a in nodes:
            if key and key in a.get('text',''):
                return a
    return None


def require(key, nodes=None):
    node = find(key,nodes)
    deadline=time.monotonic()+12
    while node is None and time.monotonic()<deadline:
        time.sleep(.25)
        node=find(key)
    if node is None:
        raise AssertionError('Control or expected result unavailable: ' + key)
    return node


def point(node, u=.5, v=.5):
    x,y,r,b = node['rect']
    return (round(x+(r-x)*u),round(y+(b-y)*v))


def popup_item(label):
    deadline=time.monotonic()+12
    while time.monotonic()<deadline:
        nodes=tree()
        for n in nodes:
            if n.get('type') in ('MenuItem','Text') and (n['text']==label or n['text'].startswith(label+' ')):
                click(n['text'],[n])
                return
        time.sleep(.2)
    raise AssertionError('Menu did not expose '+repr(label))


def focused_window(attempts=8):
    dump=hdc('shell',"hidumper -s WindowManagerService -a '-a'")
    window_id=int(re.search(r'Focus window:\s*(\d+)',dump)[1])
    for line in dump.splitlines():
        row=re.match(r'^\s*(\S+)\s+\d+\s+\d+\s+(\d+)\s+.*?\[\s*(-?\d+)\s+(-?\d+)\s+(\d+)\s+(\d+)\s*\]',line)
        if row and int(row[2])==window_id:
            x,y,w,h=map(int,row.groups()[2:])
            return window_id,row[1],dict(rect=(x,y,x+w,y+h))
    if attempts>1:
        time.sleep(.4)
        return focused_window(attempts-1)
    raise AssertionError('No rectangle for focused window '+str(window_id))


def picker_nodes():
    for _ in range(32):
        window_id,name,box=focused_window()
        if not re.fullmatch(r'wenju\d*',name) and not name.startswith('SCB'):
            nodes=tree(True,3,window_id)
            if len(nodes)>4 and any(n.get('text')=='下载' or n.get('text')=='取消' or n.get('type')=='TextInput' for n in nodes):
                event('picker',window=name,id=window_id,bounds=box['rect'],nodes=len(nodes))
                return nodes,box
        time.sleep(.4)
    raise AssertionError('Document picker did not acquire focus; focused window is '+name)


def dismiss_picker():
    wid,name,box=focused_window()
    if not name.startswith('com.alpaca.wenjuEntr'):
        return
    # The system's cancel button occupies the lower right of its document dialog.
    hdc('shell','uinput','-T','-c',*point(box,.82,.945))
    for _ in range(8):
        if focused_window()[0]!=wid:
            return
        time.sleep(.25)
    raise AssertionError('Document picker stayed open after Cancel')


def browse_download(nodes):
    matches=[n for n in nodes if n.get('text')=='下载']
    if not matches:
        raise AssertionError('The document picker did not show Downloads')
    download=min(matches,key=lambda n:point(n)[0])
    input_event('click',*point(download))
    deadline=time.monotonic()+20
    while time.monotonic()<deadline:
        nodes,_=picker_nodes()
        breadcrumb=[n for n in nodes if n.get('text')=='下载' and 'FirstSegComp' in n.get('id','')]
        if breadcrumb:
            event('picker location',path=breadcrumb[-1].get('id',''))
            return nodes
        time.sleep(.25)
    raise AssertionError('The save picker did not enter Downloads')


def choose_document(name, after_confirm=None):
    nodes,box=picker_nodes()
    nodes=browse_download(nodes)
    stem=Path(name).stem
    file=find(stem,nodes)
    if not file:
        raise AssertionError('Picker does not expose requested file '+name+'; labels='+repr([n.get('text','')[:60] for n in nodes if n.get('text')][:25]))
    input_event('click',*point(file))
    deadline=time.monotonic()+20
    while time.monotonic()<deadline:
        window_id,window,box=focused_window()
        if not window.startswith('com.alpaca.wenjuEntr'):
            event('document selected',filename=name)
            return
        nodes=tree(True,3,window_id)
        confirm=next((n for n in nodes if n.get('text') in ('打开','选择','确定')),
                     None)
        if confirm:
            input_event('click',*point(confirm))
            event('document selection confirmed',filename=name,button=confirm.get('text',''))
            time.sleep(.3)
            if after_confirm is not None:
                after_confirm()
        else:
            time.sleep(.25)
    raise AssertionError('The document picker did not return after selecting '+name)


def save_document():
    nodes,box=picker_nodes()
    nodes=browse_download(nodes)
    field=next((n for n in nodes if n.get('id')=='pickerFileNameTextInput'),None)
    if not field:
        field=next((n for n in nodes if n.get('type') in ('TextInput','TextField') and point(n)[1]>point(box)[1]),None)
    if not field:
        raise AssertionError('Picker does not expose the save name')
    name=field['text']
    assert name and '/' not in name and name not in ('.','..')
    assert name not in hdc('shell','ls','-A',DOWNLOAD).splitlines(), 'Refusing to replace existing '+name
    confirm=next((n for n in nodes if n.get('type')=='Button' and n.get('text') in ('保存','确定','另存为')),
                 None)
    if not confirm:
        raise AssertionError('Picker does not expose a save confirmation button')
    input_event('click',*point(confirm))
    event('save confirmed',filename=name,button=confirm.get('text',''),bounds=confirm['rect'])
    deadline=time.monotonic()+30
    last_size=-1
    stable=0
    picker_closed=False
    while time.monotonic()<deadline:
        try:
            _wid,window,_box=focused_window()
            picker_closed=not window.startswith('com.alpaca.wenjuEntr')
        except (RuntimeError,AssertionError):
            picker_closed=False
        if name in hdc('shell','ls','-A',DOWNLOAD).splitlines():
            size=hdc('shell','stat','-c','%s',DOWNLOAD+name)
            if size.isdigit() and int(size)>0 and int(size)==last_size:
                stable+=1
            elif size.isdigit() and int(size)>0:
                last_size=int(size)
                stable=0
            if picker_closed and stable>=2:
                event('file saved',filename=name,bytes=last_size)
                return name
        time.sleep(.5)
    raise AssertionError('The system picker did not finish writing '+name+'; picker_closed='+str(picker_closed)+' bytes='+str(last_size))


def select_popup(selector,index,count,expected):
    deadline=time.monotonic()+12
    while time.monotonic()<deadline:
        nodes=tree()
        selects=[n for n in nodes if n.get('type')=='Select']
        if selector>=len(selects):
            time.sleep(.25)
            continue
        if expected in selects[selector].get('text',''):
            return nodes
        anchor=selects[selector]
        if index<0 or index>=count:
            raise AssertionError('Select row outside its popup: '+str(index))
        input_event('click',*point(anchor))
        popup_item(expected)
        deadline=time.monotonic()+12
        while time.monotonic()<deadline:
            nodes=tree()
            selects=[n for n in nodes if n.get('type')=='Select']
            if selector<len(selects) and expected in selects[selector].get('text',''):
                return nodes
            time.sleep(.25)
        raise AssertionError('Select did not update to '+expected)
    raise AssertionError('Select control unavailable at index '+str(selector))


def enter_text(key, value):
    field=require(key)
    x,y=point(field,.25,.25)
    hdc('shell','uinput','-M','-m',x,y,'-c',0)
    field=require(key)
    if field.get('focused')!='true':
        raise AssertionError('Editor did not acquire focus: '+key)
    if field['text']:
        input_event('keyEvent',2072,2017)
        input_event('keyEvent',2055)
    # uiInput text simulates hardware keys, which the active IME can compose or autocorrect.
    # Paste the exact fixture into the focused editor and verify its value after the UI update.
    hdc('shell',shlex.join(['testhelper','set-pastedata',value]))
    input_event('keyEvent',2072,2038)
    deadline=time.monotonic()+10
    while time.monotonic()<deadline:
        actual=require(key)['text']
        if actual==value:
            return
        time.sleep(.15)
    raise AssertionError(f'{key} expected {value!r}, received {actual!r}')


def click(key, nodes=None):
    node=find(key,nodes)
    if node is None:
        node=require(key)
    if node.get('enabled')=='false':
        raise AssertionError('Disabled control: '+key)
    input_event('click',*point(node))
    event('click', control=key)
    time.sleep(.22)


def shot(name):
    local=OUT/(name+'.png')
    for attempt in range(4):
        remote=REMOTE+'_'+name+'_'+str(time.time_ns()+attempt)+'.png'
        received=TMP.with_suffix('.capture')
        try:
            hdc('shell','uitest','screenCap','-p',remote)
            hdc('file','recv',remote,received)
            with Image.open(received) as im:
                size=im.size
                im.load()
                if size!=(3120,2080):
                    raise RuntimeError('Unexpected capture dimensions '+repr(size))
                im.save(local,'PNG',dpi=(192,192))
        except (OSError,RuntimeError):
            if attempt==3:
                raise
            time.sleep(.75)
            continue
        event('screen',file=local.name,size=size,capture='png')
        return


def wait_preview(expected):
    deadline=time.monotonic()+60
    while time.monotonic()<deadline:
        nodes=tree()
        failed=find('runner-preview-error',nodes)
        if failed:
            raise AssertionError('Code preview failed: '+failed.get('text',''))
        ready=find('runner-preview-ready',nodes)
        if ready:
            actual=ready.get('description','')
            if expected not in actual:
                raise AssertionError('Preview output did not contain '+repr(expected)+': '+repr(actual[:300]))
            return actual
        time.sleep(.25)
    raise AssertionError('Code preview did not reach its rendered state')


def verify_preview_capture(name):
    path=OUT/(name+'.png')
    with Image.open(path) as source:
        image=source.convert('RGB')
        width,height=image.size
        page=image.crop((round(width*.08),round(height*.19),round(width*.92),round(height*.82)))
        if name=='svg':
            colored=sum(1 for red,green,blue in page.getdata() if red<80 and green>110 and blue>110 and abs(green-blue)<45)
            if colored<4000:
                raise AssertionError('SVG preview contains no visible teal artwork; matching source text is not sufficient')
        elif name=='html':
            heading=image.crop((round(width*.08),round(height*.19),round(width*.38),round(height*.46)))
            dark=sum(1 for red,green,blue in heading.getdata() if max(red,green,blue)<110)
            if dark<80:
                raise AssertionError('HTML preview contains no visible heading pixels')


def ensure_studio():
    dismiss_picker()
    nodes=tree()
    if find('Base URL',nodes,True):
        click('×',nodes)
        nodes=tree()
    for blocker in ['runner-close','workspace-close','close-toolbox','关闭设置','关闭']:
        if find(blocker,nodes):
            click(blocker,nodes)
            nodes=tree()
    if find('进入实验探究工作台',nodes):
        click('进入实验探究工作台',nodes)
    elif not find('toolbox',nodes):
        click('实验探究工作台',nodes)
    require('toolbox')


def sample_landing(name):
    pid=hdc('shell','pidof',BUNDLE).strip()
    trace=hdc('shell','hitrace','-b','16384','-t','3','graphic','ace')
    pattern=r' (\d+\.\d+): tracing_mark_write: B\|'+re.escape(pid)+r'\|H:DisplaySyncId\b'
    timestamps=[float(m) for m in re.findall(pattern,trace)]
    if len(timestamps)<2:
        raise AssertionError('The landing animation produced no measurable display-sync callbacks')
    intervals=[round((b-a)*1000,3) for a,b in zip(timestamps,timestamps[1:])]
    event('landing animation',size=name,frames=len(timestamps),duration=round(timestamps[-1]-timestamps[0],3),
          callbacks_per_second=round((len(timestamps)-1)/(timestamps[-1]-timestamps[0]),2),
          median_ms=sorted(intervals)[len(intervals)//2],max_ms=max(intervals))

def landing():
    nodes=tree()
    if not find('进入实验探究工作台',nodes):
        click('⌂',nodes)
    nodes=tree()
    t=[a for a in nodes if a['type']=='Canvas'][-1]
    input_event('swipe',*point(t,.45,.45),*point(t,.65,.52),700)
    sample_landing('3120x2080')
    shot('landing')
    click('进入实验探究工作台')
    require('toolbox')


def board():
    ensure_studio()
    if find('close-toolbox'):
        click('close-toolbox')
    click('空间坐标画板')
    click('mode-2D')
    click('toolbox')
    click('preset-identity')
    time.sleep(.4)
    click('close-toolbox')
    click('board-reset')
    nodes=tree()
    c=require('studio-canvas',nodes)
    input_event('click',*point(c,.12,.18))
    input_event('keyEvent',2072,2058)
    scale=require('board-scale')['text']
    assert scale=='120%',scale
    input_event('keyEvent',2072,2000)
    assert require('board-scale')['text']=='100%'
    x,y,r,b=c['rect']
    metrics=hdc('shell','hidumper','-s','DisplayManagerService','-a','-a')
    density=float(re.search(r'Density:\s*([\d.]+)',metrics)[1])
    unit=max(62,min(110,min(r-x,b-y)*.19/density))*density
    ox=x+.39*(r-x)
    oy=y+.61*(b-y)
    hover_at(ox+unit,oy)
    hover_visible=any(n.get('text','').startswith('e₁') and '·' in n['text'] for n in tree())
    click('board-snap',nodes)
    input_event('swipe',round(ox+unit),round(oy),round(ox+unit*1.55),round(oy-unit*.55),500)
    click('toolbox')
    nodes=tree()
    assert require('matrix-0',nodes)['text']=='1.5', require('matrix-0',nodes)['text']
    assert require('matrix-2',nodes)['text']=='0.5', require('matrix-2',nodes)['text']
    click('preset-singular',nodes)
    time.sleep(.5)
    assert require('matrix-0')['text']=='2'
    assert require('matrix-3')['text']=='0.5'
    assert require('matrix-metric-0')['text']=='0.00'
    assert require('matrix-metric-1')['text']=='1'
    input_event('click',*point(require('matrix-0')))
    input_event('keyEvent',2054)
    assert require('matrix-1').get('focused')=='true','Enter did not focus the next matrix element'
    shot('drawer')
    click('close-toolbox')
    click('scrub-prev')
    click('toolbox')
    restored=require('matrix-0')['text']
    assert restored=='1.5', restored
    click('close-toolbox')
    click('scrub-next')
    click('timeline-play')
    assert require('timeline-play')['text']=='暂停'
    click('timeline-play')
    click('resume-live')
    click('board-spectrum')
    click('board-plus')
    click('board-minus')
    click('board-scale')
    click('board-probe')
    click('board-probe')
    click('board-ink')
    for u in (.25,.32):
        input_event('swipe',*point(c,u,.35),*point(c,u+.12,.47),500)
    click('board-undo-ink')
    require('board-clear-ink')
    shot('board')
    click('board-capture')
    require('画板快照 ·')
    shot('artifact')
    click('几何叠图对齐')
    click('隐藏基底')
    click('显示基底')
    nodes=tree()
    opacity=next(n for n in nodes if n.get('type')=='Slider' and point(n)[1]<point(c)[1])
    input_event('click',*point(opacity,.35,.5))
    label=require('透明度 ')['text']
    assert label not in ('透明度 65%','透明度 100%'),label
    shot('overlay')
    click('空间坐标画板')
    click('board-clear-ink')
    click('board-ink')
    click('toolbox')
    click('preset-shear')
    click('close-toolbox')
    click('mode-3D')
    click('toolbox')
    click('space-preset-mirror')
    assert float(require('space-det')['text'].split('=')[-1].strip())<0
    input_event('click',*point(require('space-matrix-0')))
    enter_text('space-matrix-0','-')
    assert require('space-matrix-0')['text']=='-'
    input_event('keyEvent',2054)
    assert require('space-matrix-1').get('focused')=='true','Enter did not focus space-matrix-1'
    enter_text('space-matrix-0','-1.5')
    assert float(require('space-det')['text'].split('=')[-1].strip())>0
    click('space-preset-unit')
    click('close-toolbox')
    c=require('studio-canvas')
    input_event('swipe',*point(c,.37,.5),*point(c,.49,.46),600)
    shot('orbit')
    click('mode-2D')
    assert hover_visible, 'Basis handle hover did not display its coordinate readout'


def workspace():
    ensure_studio()
    click('实验记录')
    popup_item('查看与导出工作区文件')
    nodes=tree()
    require('diamond.py',nodes)
    click('diamond.py',nodes)
    click('workspace-run')
    output=require('runner-stdout-python')['text']
    if not output:
        deadline=time.monotonic()+12
        while not output and time.monotonic()<deadline:
            time.sleep(.25)
            output=require('runner-stdout-python')['text']
    assert '*****' in output, output
    shot('python')
    click('刷新运行')
    click('runner-close')
    click('workspace-copy')
    require('✓ 已复制')
    token='wj'+str(time.time_ns())
    click('workspace-export')
    filename=save_document()
    copy=TMP.parent/(token+'.py')
    try:
        assert filename=='diamond.py', 'Workspace suggested file name '+repr(filename)
        hdc('file','recv',DOWNLOAD+filename,copy)
        assert 'print_diamond(5)' in copy.read_text(encoding='utf-8'), 'Exported Python source differs, bytes='+str(copy.stat().st_size)
    finally:
        hdc('shell','rm','-f',DOWNLOAD+filename)
        copy.unlink(missing_ok=True)
    click('workspace-new')
    nodes=tree()
    filename='sample_'+str(time.time_ns())+'.html'
    enter_text('workspace-name',filename)
    enter_text('workspace-source','<h1>Matrix</h1>')
    assert require('workspace-source')['text']=='<h1>Matrix</h1>'
    click('创建文件')
    nodes=tree()
    require(filename,nodes)
    click('workspace-run',nodes)
    wait_preview('Matrix')
    shot('html')
    verify_preview_capture('html')
    click('runner-close')
    click('workspace-edit')
    enter_text('workspace-edit-source','<h1>Matrix Edited</h1>')
    click('workspace-save-edit')
    click('workspace-run')
    wait_preview('Matrix Edited')
    click('runner-close')
    click('workspace-delete')
    require('确认删除')
    click('确认删除')
    assert not find(filename,tree()), 'Deleted workspace file still appears'
    click('workspace-close')


def library():
    ensure_studio()
    click('误解与反例库')
    require('代数证伪与定理证明输出台')
    click('二阶幂零')
    require('乘积残差')
    click('旋转 90°')
    require('A 可逆')
    click('检验非对易律')
    require('代数反例与充要条件推导成功')
    click('斜投影')
    require('代数反例与充要条件推导成功')
    shot('library')
    click('空间核与降维 (')
    require('实数零乘法则泛化误解')
    shot('library-filter')
    click('调入画板观察几何状态')
    require('studio-canvas')


def graph():
    ensure_studio()
    click('概念认知图谱')
    nodes=tree()
    canvas=require('knowledgeDag',nodes)
    click('graph-plus',nodes)
    click('graph-minus')
    input_event('swipe',*point(canvas,.3,.4),*point(canvas,.38,.43),450)
    click('100%')
    x,y,r,b=canvas['rect']
    s=min((r-x)/1060,(b-y)/420)
    hover_at((x+r)/2+(410-530)*s,(y+b)/2+(310-210)*s)
    require('行列式与有向面积测度')
    input_event('click',round((x+r)/2+(410-530)*s),round((y+b)/2+(310-210)*s))
    require('行列式与有向面积测度')
    before=require('graph-progress')['text']
    click('graph-progress')
    assert require('graph-progress')['text']!=before
    click('graph-progress')
    shot('graph')
    select_popup(0,4,5,'先修路径')
    shot('graph-prerequisites')
    select_popup(0,0,5,'全部概念')
    click('重置进度')
    click('取消')
    click('调入画板验证此节点')
    require('studio-canvas')


def experiments():
    ensure_studio()
    click('toolbox')
    for control,rank,det in [('构造奇异降维态','1','0.00'),('观察基底剪切与等积变形','2','1.00'),
                             ('验证镜面反射与行列式负号','2','-1.00')]:
        click(control)
        nodes=tree()
        assert require('matrix-metric-0',nodes)['text']==det
        assert require('matrix-metric-1',nodes)['text']==rank
        require('请助教引导本实验',nodes)
    click('close-toolbox')
    click('误解与反例库')
    click('旋转 90°')
    click('计算特征值与特征方向')
    require('没有保持在同一直线')
    click('代数中心阵')
    require('每一条过原点')
    click('约旦块')
    require('实特征方向由向量')
    slider=require('preview-progress')
    input_event('click',*point(slider,.45,.5))
    assert not find('100%',tree(),True)
    click('生成非零反例')
    click('奇异降维')
    nodes=tree()
    inputs=[n for n in nodes if n['type']=='TextInput']
    assert len(inputs)==4
    input_event('click',*point(inputs[3]))
    input_event('keyEvent',2072,2017)
    input_event('text','3')
    require('A 可逆')
    click('应用最近奇异矩阵')
    require('乘积残差')
    for mode in ['检验非对易律','证伪行列式加法分配律','检验逆矩阵穿脱袜顺序','验证西尔维斯特秩不等式']:
        click(mode)
        require('代数证伪与定理证明输出台')
    click('调入画板观察几何状态')
    require('studio-canvas')


def runners():
    ensure_studio()
    click('实验记录')
    popup_item('查看与导出工作区文件')
    click('linear_kernel.js')
    click('workspace-run')
    output=wait_preview('特征核向量')
    assert '行列式 det = 0' in output and '特征核向量' in output, output
    shot('javascript')
    click('runner-close')
    click('workspace-new')
    nodes=tree()
    name='unit_'+str(time.time_ns())+'.svg'
    svg='<svg xmlns="http://www.w3.org/2000/svg" width="320" height="170"><circle cx="85" cy="85" r="55" fill="#12aab4"/><text x="165" y="95">Unit circle</text></svg>'
    enter_text('workspace-name',name)
    enter_text('workspace-source',svg)
    assert require('workspace-source')['text']==svg
    click('workspace-create')
    click('workspace-run')
    wait_preview('Unit circle')
    shot('svg')
    verify_preview_capture('svg')
    click('runner-close')
    click('workspace-new')
    enter_text('workspace-name','canvas_'+str(time.time_ns())+'.html')
    html=('<title>Canvas interaction</title><button style="position:fixed;inset:0;width:100%;height:100%;padding:0;border:0" '
          'aria-label="Change color"><canvas id=" canvas" width="40" height="40" style="width:100%;height:100%"></canvas></button>'
          '<script>const canvas=document.getElementById("canvas");'
          'canvas.width=window.innerWidth;canvas.height=window.innerHeight;'
          'const c=canvas.getContext("2d");'
          'function paint(color){c.fillStyle=color;c.fillRect(0,0,canvas.width,canvas.height)}'
          'paint("#2060a0");document.querySelector("button").onclick=()=>paint("#24b474");</script>')
    markup,script=html.split('<script>',1)
    html='<script>'+script+markup
    enter_text('workspace-source',html)
    click('workspace-create')
    click('workspace-run')
    wait_preview('')
    preview=require('runner-web-preview')
    p=point(preview)
    for name,color in [('canvas-before',(32,96,160)),('canvas-after',(36,180,116))]:
        if name.endswith('after'):
            input_event('click',*p)
        shot(name)
        with Image.open(OUT/(name+'.png')) as picture:
            pixel=picture.convert('RGB').getpixel(p)
            assert max(abs(a-b) for a,b in zip(pixel,color))<12,(name,pixel,color)
    click('runner-close')
    click('workspace-close')


def providers():
    ensure_studio()
    click('配置')
    click('保存配置')
    click('配置')
    try:
        options=[('硅基流动',0),('DeepSeek 官方 API',1),('OpenAI 官方 API',2),('自定义 OpenAI-Compatible',3)]
        for name,index in options:
            nodes=select_popup(0,index,4,name)
            require('Base URL',nodes)
        nodes=tree()
        selects=[a for a in nodes if a.get('type')=='Select']
        if len(selects)<2:
            raise AssertionError('The model selector disappeared for the custom provider')
        select_popup(1,0,1,'自定义模型名称')
        nodes=tree()
        key_label=require('API Key',nodes)
        custom=next((n for n in nodes if n.get('type')=='TextInput' and n['rect'][1]<key_label['rect'][1]),None)
        assert custom, 'Custom model field missing above API Key'
        input_event('inputText',*point(custom),'wenju-test-model')
        require('wenju-test-model')
        click('恢复默认免费')
        require('Qwen-2.5-7B')
    finally:
        nodes=tree()
        if find('Base URL',nodes,True):
            click('×',nodes)


def paste():
    ensure_studio()
    click('实验记录')
    popup_item('查看与导出工作区文件')
    click('diamond.py')
    click('workspace-copy')
    require('✓ 已复制')
    click('workspace-close')
    nodes=tree()
    prompt=require('prompt-text',nodes)
    input_event('click',*point(prompt))
    input_event('keyEvent',2072,2038)
    value=require('prompt-text')['text']
    assert 'print_diamond' in value,value[:60]
    input_event('keyEvent',2072,2017)
    input_event('keyEvent',2055)
    nodes=tree()
    paste_button=next(n for n in nodes if n['type']=='PasteButton' or n['text']=='粘贴')
    input_event('click',*point(paste_button))
    value=require('prompt-text')['text']
    assert 'print_diamond' in value,value[:60]
    input_event('click',*point(require('prompt-text')))
    input_event('keyEvent',2072,2017)
    input_event('keyEvent',2055)


def exports():
    ensure_studio()
    folder='/storage/media/100/local/files/Docs/Download/'
    for menu,ext in [('导出实验轨迹 3.0.0 JSON','json'),('导出会话审计 JSONL','jsonl')]:
        token='wj'+str(time.time_ns())
        for attempt in range(2):
            click('实验记录')
            try:
                popup_item(menu)
                break
            except AssertionError:
                if attempt:
                    raise
                time.sleep(.8)
        name=''
        target=TMP.parent/(token+'.'+ext)
        try:
            name=save_document()
            expected='\u5b9e\u9a8c\u8f68\u8ff9.json' if ext=='json' else '\u4f1a\u8bdd\u5ba1\u8ba1.jsonl'
            assert name==expected, 'Export picker suggested '+repr(name)+' for '+ext
            hdc('file','recv',folder+name,target)
            content=target.read_text(encoding='utf-8')
            if ext=='json':
                archive=json.loads(content)
                assert archive['version']=='3.0.0'
                count=len(archive['snapshots'])
                before=archive['currentIndex']+1
                click('toolbox')
                click('preset-reflection')
                click('close-toolbox')
                click('实验记录')
                popup_item('导入实验轨迹 JSON')
                choose_document(name)
                assert require('trajectory-count')['text']==f'{before} / {count}'
                time.sleep(1.0)
            else:
                records=[json.loads(line) for line in content.splitlines()]
                assert records and all('trace_id' in row for row in records)
                visual=next((r for r in reversed(records) if r.get('has_image') and r.get('answer_text')),None)
                if visual:
                    event('archived visual answer',model=visual['model_name'],characters=len(visual['answer_text']))
            event('export verified',ext=ext,bytes=target.stat().st_size)
        finally:
            if name:
                hdc('shell','rm','-f',folder+name)
            target.unlink(missing_ok=True)


def annotated_turn():
    ensure_studio()
    click('空间坐标画板')
    click('mode-2D')
    click('board-send')
    retried=False
    deadline=time.monotonic()+115
    while time.monotonic()<deadline:
        nodes=tree()
        send=find('prompt-send',nodes)
        feed=find('conversation-feed',nodes)
        terminal=feed.get('description','') if feed else ''
        if send and send['text']=='↑' and '视觉推演 ·' in terminal:
            event('snapshot turn',status=terminal[:140])
            if '首帧超时' in terminal and not retried:
                retries=[n for n in nodes if '立即重试' in n.get('text','')]
                assert retries,terminal
                input_event('click',*point(retries[-1]))
                retried=True
                event('visual retry')
                continue
            if 'Qwen' in require('dock-model',nodes)['text']:
                assert 'Qwen/Qwen3-VL-8B-Instruct' in terminal,terminal
            assert terminal.endswith('云端推演') or terminal.endswith('当前模型未启用工具'),terminal
            time.sleep(.6)
            shot('annotated-answer')
            return
    raise AssertionError('No terminal visual assistant turn')


def approvals():
    ensure_studio()
    click('dock-access')
    popup_item('确认后执行')
    assert '确认后执行' in require('dock-access')['text']
    try:
        text=require('prompt-text')
        query='Please use the drive_canvas_affine_transform tool to apply the shear preset on my board. Execute the tool.'
        enter_text('prompt-text',query)
        click('prompt-send')
        deadline=time.monotonic()+150
        while time.monotonic()<deadline:
            nodes=tree()
            yes=find('允许执行',nodes)
            if yes:
                shot('approval')
                click('允许执行',nodes)
                break
            if find('prompt-send',nodes) and find('prompt-send',nodes)['text']=='↑':
                feed=find('conversation-feed',nodes)
                raise AssertionError('The model completed without requesting approval: '+(feed.get('description','') if feed else ''))
            time.sleep(.3)
        else:
            raise AssertionError('No approval card appeared')
        deadline=time.monotonic()+150
        while time.monotonic()<deadline:
            nodes=tree()
            if require('prompt-send',nodes)['text']=='↑':
                break
            time.sleep(.3)
        else:
            raise AssertionError('The approved turn did not finish')
    finally:
        nodes=tree()
        if find('prompt-send',nodes) and require('prompt-send',nodes)['text']=='■':
            click('prompt-send',nodes)
        click('dock-access')
        popup_item('完全访问')


def retry_transport(nodes, attempt):
    if attempt >= 2:
        return False
    feed=find('conversation-feed',nodes)
    banner=feed.get('description','') if feed else ''
    if not re.search(r'Failed to resolve|timed? ?out|超时|HTTP (?:429|50[0234])',banner,re.I):
        return False
    retries=[n for n in nodes if '立即重试' in n.get('text','') and feed['rect'][1]<=point(n)[1]<=feed['rect'][3]]
    if not retries:
        return False
    event('transport retry',attempt=attempt+1,status=banner[:160])
    input_event('click',*point(retries[-1]))
    time.sleep(.6)
    return True


def capture_illustration(name):
    rect=require('artifact-surface')['rect']
    started=time.monotonic()
    for attempt in range(4):
        shot(name)
        path=OUT/(name+'.png')
        with Image.open(path) as picture:
            scene=picture.crop(rect).resize((120,90)).convert('RGB')
            stat=ImageStat.Stat(scene)
            variation=stat.stddev
            span=max(hi-lo for lo,hi in stat.extrema)
        if max(variation)>15 or (max(variation)>5.5 and span>100):
            event('visible illustration',file=path.name,observed_ms=round((time.monotonic()-started)*1000),
                  samples=attempt+1,channel_deviation=[round(v,1) for v in variation],span=span)
            return
        path.rename(OUT/(name+'-blank-'+str(time.time_ns())+'.png'))
    raise AssertionError('Stage reported ready but its captured pixels stayed blank')


def artifact_desktop():
    ensure_studio()
    click('空间坐标画板')
    model=require('dock-model')['text']
    if 'deepseek-v4-pro' in model or 'DeepSeek-V4-Pro' in model:
        click('dock-model')
        popup_item('DeepSeek-V4.1-Flash')
    event('artifact model',model=require('dock-model')['text'])
    query='在artifact画一个鹈鹕骑自行车'
    enter_text('prompt-text','第一行')
    input_event('keyEvent',2047,2054)
    nodes=tree()
    assert require('prompt-text',nodes)['text']=='第一行\n',repr(require('prompt-text',nodes)['text'])
    assert require('prompt-send',nodes)['text']=='↑'
    shot('shift-enter')
    input_event('keyEvent',2072,2054)
    nodes=tree()
    assert require('prompt-text',nodes)['text']=='第一行\n\n'
    assert require('prompt-send',nodes)['text']=='↑'
    enter_text('prompt-text',query)
    input_event('keyEvent',2054)
    attempt=0
    deadline=time.monotonic()+180
    while time.monotonic()<deadline:
        nodes=tree()
        ready=find('stage-ready',nodes)
        if ready and find('card-project',nodes) and require('prompt-send',nodes)['text']=='↑':
            break
        feed=find('conversation-feed',nodes)
        banner=(feed or {}).get('description','')
        preview_error=find('stage-preview-error',nodes)
        if not preview_error and require('prompt-send',nodes)['text']=='↑' and retry_transport(nodes,attempt):
            attempt+=1
            continue
        if preview_error or (require('prompt-send',nodes)['text']=='↑' and banner and banner!='云端推演'):
            raise AssertionError('模型或预览失败 '+(preview_error['text'] if preview_error else banner))
        time.sleep(.4)
    else:
        shot('artifact-timeout')
        raise AssertionError('画幅未在 180 秒内显示')
    assert not find('MODEL_NO_TOOLCALL',nodes)
    assert require('prompt-text',nodes)['text'] in ('','输入问题或描述画幅，Enter 发送，Shift+Enter 换行…')
    assert find(query,nodes,True), 'Submitted turn text differs'
    assert not any(n['type']=='Text' and '<svg' in n['text'] and len(n['text'])>150 for n in nodes)
    capture_illustration('pelican')
    hdc('shell','aa','force-stop',BUNDLE)
    hdc('shell','aa','start','-a','EntryAbility','-b',BUNDLE)
    deadline=time.monotonic()+45
    while time.monotonic()<deadline:
        try:
            if find('进入实验探究工作台',tree(attempts=1)):
                break
        except RuntimeError:
            pass
        time.sleep(.4)
    require('进入实验探究工作台')
    ensure_studio()
    nodes=tree()
    require('card-project',nodes)
    assert find(query,tree(),True)
    assert not find('查看历史回复',nodes)
    require('stage-ready')
    click('prompt-text')
    input_event('keyEvent',2012)
    assert require('prompt-text')['text']==query
    input_event('keyEvent',2082)
    input_event('keyEvent',2013)
    assert require('prompt-text')['text'] in ('','输入问题或描述画幅，Enter 发送，Shift+Enter 换行…')
    click('dock-history')
    assert require('prompt-text')['text']==query
    click('dock-history')
    assert require('prompt-text')['text'] in ('','输入问题或描述画幅，Enter 发送，Shift+Enter 换行…')
    capture_illustration('restored-chat')
    click('刷新')
    require('stage-ready')
    click('展开')
    require('runner-preview-ready')
    click('全屏')
    click('runner-zoom')
    require('缩放 · 100%')
    click('runner-zoom')
    require('缩放 · 150%')
    click('runner-zoom')
    require('缩放 · 200%')
    click('runner-zoom')
    require('缩放 · 适应')
    click('runner-copy')
    require('✓ 已复制')
    click('还原窗口')
    input_event('keyEvent',2070)
    assert not find('runner-close')
    cards=[n for n in tree() if n.get('id')=='artifact-chat-card']
    x,y,r,b=cards[-1]['rect']
    btn=next(n for n in tree() if n.get('id')=='card-source' and x<=point(n)[0]<=r and y<=point(n)[1]<=b)
    input_event('click',*point(btn))
    require('收起源码')
    click('收起源码')
    before=require('artifact-surface')['rect']
    click('固定到画板')
    require('透明度')
    canvas=require('studio-canvas')
    input_event('swipe',*point(canvas,.4,.45),*point(canvas,.5,.47),400)
    click('overlay-scale-up')
    require('对齐复位 · 125%')
    click('对齐复位 · 125%')
    require('对齐复位 · 100%')
    shot('pinned-preview')
    click('视觉画幅 Artifact')
    require('导出图像')
    capture_illustration('pinned-snapshot')
    after=require('artifact-surface')['rect']
    with Image.open(OUT/'restored-chat.png') as original, Image.open(OUT/'pinned-snapshot.png') as snapshot:
        a=original.crop(before).convert('L').resize((24,18))
        b=snapshot.crop(after).convert('L').resize((24,18))
        correlation=ImageStat.Stat(a).stddev[0]*ImageStat.Stat(b).stddev[0]
        assert correlation>0,'Snapshot lost its image content'
        mean_a,mean_b=ImageStat.Stat(a).mean[0],ImageStat.Stat(b).mean[0]
        similarity=sum((x-mean_a)*(y-mean_b) for x,y in zip(a.getdata(),b.getdata()))/(24*18*correlation)
        event('snapshot correspondence',correlation=round(similarity,3))
        assert similarity>.65,'Snapshot pixels differ from the displayed illustration'
    click('移除')
    require('stage-ready')


def partial_matrix():
    ensure_studio()
    click('误解与反例库')
    click('奇异降维')
    before=require('乘积残差')['text']
    for partial in ['-','1.']:
        enter_text('library-matrix-0',partial)
        nodes=tree()
        assert require('乘积残差',nodes)['text']==before and not find('请输入四个',nodes)
        assert require('library-matrix-0',nodes)['text']==partial
    shot('library-partial')
    click('奇异降维')
    click('实验探究工作台')


def basis_keys():
    ensure_studio()
    click('mode-2D')
    click('toolbox')
    click('preset-identity')
    click('close-toolbox')
    click('board-reset')
    canvas=require('studio-canvas')
    x,y,r,b=canvas['rect']
    density=float(re.search(r'Density:\s*([\d.]+)',hdc('shell','hidumper','-s','DisplayManagerService','-a','-a'))[1])
    unit=max(62,min(110,min(r-x,b-y)*.19/density))*density
    ox=x+(r-x)*.39
    oy=y+(b-y)*.61
    input_event('swipe',round(ox),round(oy-unit),round(ox+unit),round(oy-unit*1.5),550)
    click('toolbox')
    values=[float(require('matrix-'+str(i))['text']) for i in range(4)]
    assert values[0]==1 and values[2]==0 and abs(values[1]-1)<.13 and abs(values[3]-1.5)<.13, values
    click('close-toolbox')
    count=require('trajectory-count')['text']
    input_event('keyEvent',2045,2014)
    assert require('trajectory-count')['text']!=count
    input_event('keyEvent',2045,2015)
    assert require('trajectory-count')['text']==count
    click('↺ 恢复原画板')
    assert require('board-scale')['text']=='100%'
    event('second basis and replay',matrix=values,cursor=count)
    shot('second-basis')


def graphics_tool():
    ensure_studio()
    click('空间坐标画板')
    query='请调用 render_canvas_graphics 在画板绘制一个青色菱形，标题为“菱形 ABCD”，并简短说明它的面积。'
    enter_text('prompt-text',query)
    input_event('keyEvent',2054)
    deadline=time.monotonic()+150
    while time.monotonic()<deadline:
        nodes=tree()
        if find('允许执行',nodes):
            click('允许执行',nodes)
        if require('prompt-send',nodes)['text']=='↑' and find('stage-ready',nodes):
            break
    else:
        raise AssertionError('Geometry tool did not project its result')
    require('几何图元绘制',nodes)
    require('已绘制',nodes)
    require('SVG',nodes)
    assert require('conversation-feed',nodes)['description']=='云端推演'
    capture_illustration('graphics-tool')
    feed=require('conversation-feed')['rect']
    heads=[n for n in tree() if n['type']=='Text' and n.get('text')=='✧  几何图元绘制' and
           feed[1]<point(n)[1]<feed[3]]
    assert heads,'The visible tool call has no expandable header'
    input_event('click',*point(heads[-1]))
    require('返回值')
    input_event('click',*point(heads[-1]))


def image_configuration():
    ensure_studio()
    model=require('dock-model')['text']
    enter_text('prompt-text','请调用 generate_visual_illustration 用 Kolors 生成一张青色圆形位图。请如实说明工具的执行结果。')
    input_event('keyEvent',2054)
    if 'DeepSeek-V4' in model or 'deepseek' in model:
        deadline=time.monotonic()+120
        while time.monotonic()<deadline:
            nodes=tree()
            if find('允许执行',nodes):
                click('允许执行',nodes)
            if require('prompt-send',nodes)['text']=='↑' and find('生成位图需要硅基流动',nodes):
                require('插画生成',nodes)
                assert not any('NO_API_KEY' in n['text'] for n in nodes)
                shot('image-configuration')
                return
        raise AssertionError('The image tool did not show provider configuration guidance')
    deadline=time.monotonic()+150
    while time.monotonic()<deadline:
        nodes=tree()
        if find('允许执行',nodes):
            click('允许执行',nodes)
        if require('prompt-send',nodes)['text']=='↑' and find('插画生成',nodes):
            if find('生成位图需要硅基流动',nodes) or find('请先打开实验画板',nodes):
                raise AssertionError('SiliconFlow provider failed to run image generation')
            if find('image-stage-error',nodes):
                raise AssertionError(require('image-stage-error',nodes)['text'])
            if not find('image-stage-ready',nodes):
                time.sleep(.4)
                continue
            capture_illustration('image-configuration')
            return
    raise AssertionError('The image tool did not execute on SiliconFlow')


def chat_code():
    ensure_studio()
    click('dock-access')
    popup_item('只读观察')
    assert '只读观察' in require('dock-access')['text']
    try:
        cases=[('python','print(6 * 7)','42'),('html','<h1>Eigen plane</h1>','Eigen plane')]
        for lang,source,expected in cases:
            query='Reply with exactly one fenced '+lang+' code block containing only '+source+'. No prose and no tools.'
            enter_text('prompt-text',query)
            click('prompt-send')
            for _ in range(30):
                nodes=tree()
                cards=[n for n in nodes if n.get('id')=='artifact-chat-card']
                if require('prompt-send',nodes)['text']=='↑' and cards:
                    x,y,r,b=cards[-1]['rect']
                    inside=[n for n in nodes if x<=point(n)[0]<=r and y<=point(n)[1]<=b]
                    candidates=[n for n in inside if '运行预览' in n['text'] and any(t['text']==lang for t in inside)]
                    if candidates:
                        break
            else:
                raise AssertionError('No runnable '+lang+' block in the new assistant reply')
            time.sleep(.28)
            nodes=tree()
            cards=[n for n in nodes if n.get('id')=='artifact-chat-card']
            x,y,r,b=cards[-1]['rect']
            inside=[n for n in nodes if x<=point(n)[0]<=r and y<=point(n)[1]<=b]
            candidates=[n for n in inside if '运行预览' in n['text'] and any(t['text']==lang for t in inside)]
            copy=next(n for n in inside if n.get('text')=='复制')
            input_event('click',*point(copy))
            require('✓ 已复制')
            input_event('click',*point(candidates[-1]))
            if lang=='python':
                assert require('runner-stdout-python')['text'].strip()==expected
                shot('chat-python')
            else:
                wait_preview(expected)
                l,t,r,b=require('runner-web-preview')['rect']
                for _ in range(4):
                    shot('chat-html')
                    with Image.open(OUT/'chat-html.png') as picture:
                        heading=picture.crop((l+2,t+2,(l+r)//2,t+(b-t)//3)).convert('L')
                        ink=sum(heading.histogram()[:100])
                    if ink>200:
                        break
                else:
                    raise AssertionError('The modal reported HTML ready but its heading stayed blank')
            click('runner-close')
            field=require('prompt-text')
            input_event('click',*point(field))
            input_event('keyEvent',2072,2038)
            assert require('prompt-text')['text'].strip()==source, 'Chat code copy did not match the rendered source'
            input_event('keyEvent',2072,2017)
            input_event('keyEvent',2055)
            nodes=tree()
            card=[n for n in nodes if n.get('id')=='artifact-chat-card'][-1]
            left,top,right,bottom=card['rect']
            project=next(n for n in nodes if n.get('id')=='card-project' and left<=point(n)[0]<=right and top<=point(n)[1]<=bottom)
            input_event('click',*point(project))
            if lang=='python':
                assert require('stage-stdout-python')['text'].strip()==expected
            else:
                assert expected in require('stage-ready')['description']
                time.sleep(.25)
                nodes=tree()
                card=[n for n in nodes if n.get('id')=='artifact-chat-card'][-1]
                left,top,right,bottom=card['rect']
                button=next(n for n in nodes if n.get('text')=='下载' and left<=point(n)[0]<=right and top<=point(n)[1]<=bottom)
                input_event('click',*point(button))
                filename=save_document()
                copy=TMP.parent/('wj_source_'+str(time.time_ns())+'.html')
                try:
                    hdc('file','recv',DOWNLOAD+filename,copy)
                    assert copy.read_text(encoding='utf-8')==source
                    event('chat source download',name=filename,bytes=copy.stat().st_size)
                finally:
                    hdc('shell','rm','-f',DOWNLOAD+filename)
                    copy.unlink(missing_ok=True)
    finally:
        click('dock-access')
        popup_item('完全访问')


def media():
    ensure_studio()
    # A small local geometry image for the system document picker.
    from PIL import ImageDraw,ImageFont
    name='wenju_geometry_'+str(time.time_ns())+'.png'
    local=TMP.parent/name
    im=Image.new('RGB',(240,160),'white')
    draw=ImageDraw.Draw(im)
    draw.polygon([(40,120),(90,35),(180,35),(130,120)],outline='#127fa3',width=4)
    identifier='WJ-'+str(time.time_ns())[-4:]
    draw.text((50,61),identifier,font=ImageFont.truetype('arial.ttf',31),fill='#122136',stroke_width=1,stroke_fill='white')
    im.save(local)
    folder='/storage/media/100/local/files/Docs/Download/'
    hdc('file','send',local,folder+name)
    def verify_saved_image(label):
        token='wj'+str(time.time_ns())
        copy=TMP.parent/(token+'.png')
        click(label)
        saved=save_document()
        try:
            assert saved=='\u5b9e\u9a8c\u56fe\u50cf.png', 'Image picker suggested '+repr(saved)
            hdc('file','recv',folder+saved,copy)
            with Image.open(copy) as restored:
                assert restored.size==im.size and restored.convert('RGB').tobytes()==im.tobytes()
            event('saved image',control=label,dimensions=im.size,bytes=copy.stat().st_size)
        finally:
            hdc('shell','rm','-f',folder+saved)
            copy.unlink(missing_ok=True)
    try:
        click('视觉画幅 Artifact')
        click('导入图片')
        choose_document(name)
        require('导入图像')
        verify_saved_image('导出图像')
        click('几何叠图对齐')
        require('透明度')
        click('空间坐标画板')
        click('＋')
        choose_document(name)
        remove=require('attachment-remove-0')
        nodes=tree()
        pics=[n for n in nodes if n.get('type')=='Image' and point(n)[0]<point(remove)[0] and abs(point(n)[1]-point(remove)[1])<16]
        assert pics, 'No dock image preview'
        input_event('click',*point(pics[-1]))
        require('保存图片')
        verify_saved_image('保存图片')
        click('workspace-close')
        shot('attachment')
        enter_text('prompt-text','请只抄写图片中的英文和数字编号。')
        input_event('keyEvent',2054)
        attempt=0
        deadline=time.monotonic()+120
        while time.monotonic()<deadline:
            nodes=tree()
            if require('prompt-send',nodes)['text']=='↑':
                if retry_transport(nodes,attempt):
                    attempt+=1
                    continue
                assert any(identifier in n['text'] for n in nodes),'视觉模型未读出图片内的编号 '+identifier
                event('visual reading',expected=identifier,status=require('conversation-feed',nodes)['description'])
                shot('image-reading')
                break
        else:
            raise AssertionError('视觉识别超时')
        import base64
        data_url='data:image/png;base64,'+base64.b64encode(local.read_bytes()).decode('ascii')
        hdc('shell',shlex.join(['testhelper','set-pastedata',data_url]))
        input_event('click',*point(require('prompt-text')))
        input_event('keyEvent',2072,2038)
        remove=require('attachment-remove-0')
        nodes=tree()
        assert 'data:image/' not in require('prompt-text',nodes)['text']
        preview=next(n for n in nodes if n['type']=='Image' and point(n)[0]<point(remove)[0] and abs(point(n)[1]-point(remove)[1])<16)
        input_event('click',*point(preview))
        require('保存图片')
        shot('image-paste')
        click('workspace-close')
        click('attachment-remove-0')
    finally:
        # Remove only this run's unique test fixture.
        hdc('shell','rm','-f',folder+name)
        local.unlink(missing_ok=True)


def window_widths():
    ensure_studio()
    def rect():
        windows=hdc('shell','hidumper','-s','WindowManagerService','-a','-a')
        row=next(line for line in windows.splitlines() if re.match(r'\s*wenju\d*\s',line))
        return tuple(map(int,re.search(r'\[\s*(-?\d+)\s+(-?\d+)\s+(\d+)\s+(\d+)\s*\]',row).groups()))
    try:
        x,y,w,h=rect()
        if w>=3000:
            click('EnhanceMaximizeBtn')
            time.sleep(.7)
            x,y,w,h=rect()
        event('restored window',rect=[x,y,w,h])
        if w>=3000:
            raise AssertionError('The window manager did not enter a resizable layout')
        for width,height in [(1311,825),(1024,820)]:
            hdc('shell','uinput','-M','-g',x+w-3,y+h-3,x+width-3,y+height-3,650)
            time.sleep(.6)
            x,y,w,h=rect()
            event('guest window',requested=[width,height],actual=[x,y,w,h])
            require('toolbox')
            if abs(w-width)>12 or abs(h-height)>12:
                raise AssertionError(f'Resize requested {width}x{height}, measured {w}x{h}')
            click('compact-pane-0')
            click('空间坐标画板')
            canvas=require('studio-canvas')['rect']
            assert canvas[3]-canvas[1]>=210, canvas
            if width==1024:
                more=require('board-more')
                assert canvas[0]<=more['rect'][0]<more['rect'][2]<=canvas[2]
                click('board-more')
                require('发送给视觉助教')
                input_event('keyEvent',2070)
            shot('window-'+str(width))
            click('compact-pane-1')
            require('prompt-text')
            shot('window-chat-'+str(width))
            click('反例库')
            require('library-matrix-0')
            shot('window-library-'+str(width))
            click('图谱')
            require('knowledgeDag')
            shot('window-graph-'+str(width))
            click('⌂')
            require('进入实验探究工作台')
            sample_landing(f'{w}x{h}')
            shot('window-landing-'+str(width))
            click('进入实验探究工作台')
            click('compact-pane-0')
    finally:
        if rect()[2]<3000:
            click('EnhanceMaximizeBtn')


def menus():
    ensure_studio()
    for level in ['只读观察','确认后执行','完全访问']:
        click('dock-access')
        popup_item(level)
        assert level in require('dock-access')['text']
    previous=require('dock-model')['text'].split(' ▾')[0]
    alternatives={'DeepSeek-V4.1-Flash':'DeepSeek-V4-Pro','DeepSeek-V4-Pro':'DeepSeek-V4.1-Flash',
                  'deepseek-flash':'deepseek-v4-pro','deepseek-v4-pro':'deepseek-flash',
                  'gpt-4o':'gpt-4o-mini','gpt-4o-mini':'gpt-4o','o3-mini':'gpt-4o',
                  'Qwen-3-8B':'Qwen-2.5-7B'}
    alternate=alternatives.get(previous,'Qwen-3-8B')
    click('dock-model')
    popup_item(alternate)
    assert alternate in require('dock-model')['text']
    click('dock-model')
    popup_item(previous)
    assert previous in require('dock-model')['text']
    if previous.startswith('Qwen'):
        click('dock-model')
        popup_item('DeepSeek-R1')
        require('思考 ·')
    if find('思考 ·'):
        click('思考 ·')
        popup_item('高')
        require('思考 · 高')
        click('思考 ·')
        popup_item('低')
        require('思考 · 低')
    if previous.startswith('Qwen'):
        click('dock-model')
        popup_item(previous)
        assert not find('思考 ·')
    click('＋')
    picker,_=picker_nodes()
    require('取消',picker)
    dismiss_picker()
    require('prompt-text')
    click('实验记录')
    popup_item('导出会话审计 JSONL')
    picker_nodes()
    dismiss_picker()
    require('prompt-text')


def assistant():
    ensure_studio()
    query='Use the current matrix and give its trace in one sentence.'
    enter_text('prompt-text',query)
    input_event('keyEvent',2119)
    for _ in range(40):
        nodes=tree()
        feed=find('conversation-feed',nodes)
        status=feed.get('description','') if feed else ''
        send=find('prompt-send',nodes)
        if send and send['text']=='↑' and status:
            assert '云端推演' in status and 'MODEL_NO_TOOLCALL' not in status, status
            assert find(query,nodes,True) and require('prompt-text',nodes)['text']==''
            event('assistant result',status=status[:140])
            break
        time.sleep(.5)
    else:
        raise AssertionError('No terminal assistant state')
    time.sleep(.6)
    shot('assistant')
    enter_text('prompt-text','Please derive step by step why a singular 2x2 matrix collapses plane area to zero, including two numeric examples.')
    send=require('prompt-send')
    input_event('click',*point(send))
    time.sleep(.45)
    send=require('prompt-send')
    if send['text']=='■':
        input_event('click',*point(send))
        require('立即重试')


def settings():
    ensure_studio()
    if not find('Base URL'):
        click('配置')
    require('Base URL')
    click('物理连通性测试')
    for _ in range(20):
        nodes=tree()
        result=next((n['text'] for n in nodes if 'HTTP ' in n['text'] or '未收到 HTTP 响应' in n['text']),None)
        if result:
            event('probe result', result=result)
            break
        time.sleep(1)
    else:
        raise AssertionError('No probe result')
    shot('settings')
    click('×')


def craft_ux():
    ensure_studio()
    if find('pechdt-toggle'):
        click('pechdt-toggle')
        popup_item('自由直答模式')
        require('PECHDT · 直接探究')
        click('pechdt-toggle')
        popup_item('开启探究引导')
        require('PECHDT · 待探究')
    click('配置')
    require('settings-refresh-models')
    require('思考深度')
    require('采样温度')
    click('×')
    if not find('clear-chat'):
        click('compact-pane-1')
    click('clear-chat')
    require('确认清空')
    click('取消')
    assert not find('确认清空')
    shot('craft-ux')


if __name__=='__main__':
    cases=dict(artifactdesktop=artifact_desktop,partialmatrix=partial_matrix,graphics=graphics_tool,landing=landing,board=board,workspace=workspace,library=library,graph=graph,settings=settings,menus=menus,assistant=assistant,annotated=annotated_turn,approvals=approvals,media=media,paste=paste,runners=runners,providers=providers,exports=exports,experiments=experiments,window=window_widths,chatcode=chat_code,hover=inspect_pointer,craft=craft_ux)
    cases['basiskeys']=basis_keys
    cases['imageconfig']=image_configuration
    p=argparse.ArgumentParser()
    p.add_argument('case', nargs='*', default=list(cases))
    args=p.parse_args()
    failures=[]
    for name in args.case:
        event('begin', case=name)
        try:
            cases[name]()
        except Exception as error:
            import traceback
            event('failed', case=name, error=repr(error), traceback=traceback.format_exc())
            if name in ('media','artifactdesktop','board','window'):
                shot(name+'-failure')
                observed=tree(attempts=1)
                event('viewport at failure',controls=[n.get('id') or n['text'][:45] for n in observed
                      if n['type'] in ('Button','Image','Web') and (n.get('id') or n['text'])][-95:])
            if name in ['media','exports']:
                dismiss_picker()
            failures.append(name+': '+repr(error))
            continue
        event('passed', case=name)
    if failures:
        raise SystemExit('\n'.join(failures))
