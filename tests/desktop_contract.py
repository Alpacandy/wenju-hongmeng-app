"""Host-side checks of the packaged web code. The model transport and file picker are fixtures."""
import functools
import json
import re
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / 'entry/src/main/resources/rawfile/site'

class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

FIXTURE = r"""
const channel = new MessageChannel();
window.events = [];
window.commands = m => channel.port1.postMessage(JSON.stringify(m));
window.calls = [];
window.stored = window.fixtureDatabase || {};
function result(id,data){commands({kind:'result',id,data});}
channel.port1.onmessage = ev => {
  const m=JSON.parse(ev.data);
  events.push(m);
  if(m.kind==='restore'){
    if(!Object.keys(stored).length) for(const i of JSON.parse(m.data))stored[i.key]=i.value;
    result(m.id,JSON.stringify(Object.entries(stored).map(([key,value])=>({key,value}))));
  } else if(m.kind==='write'){stored[m.key]=m.value;result(m.id);}
  else if(m.kind==='save'){window.lastSaved=m;result(m.id,window.cancelSave?'cancelled':'saved');}
  else if(m.kind==='net'){
    const body=JSON.parse(m.body);calls.push(body);
    if(window.netMode==='stall') return;
    if(window.netMode==='401'){commands({kind:'chunk',id:m.id,data:'Unauthorized'});commands({kind:'netEnd',id:m.id,status:401});return;}
    if(m.endpoint.endsWith('/images/generations') || body.stream===false){
      const response=m.endpoint.endsWith('/images/generations')?{images:[{url:'https://fixture.invalid/image.png'}]}:
        {choices:[{message:{content:'契约样例'}}],model:body.model};
      commands({kind:'chunk',id:m.id,data:JSON.stringify(response)});commands({kind:'netEnd',id:m.id,status:200});return;
    }
    const isToolReturn=body.messages.some(m=>m.role==='tool');
    let parts=[];
    if(!isToolReturn && window.netMode==='counter'){
      parts=[{tool_calls:[{index:0,id:'canvas-test',function:{name:'construct_counterexample_matrix',
        arguments:JSON.stringify({target_property:'AB_ZERO',matrix_elements:[[2,1],[4,2]]})}}]}];
    } else if (!isToolReturn && body.tools && body.tools.length){
      parts=[
        {tool_calls:[{index:0,id:'call_demo',function:{name:'solve_linear_',arguments:'{"matrix_a":[[1,'}}]},
        {tool_calls:[{index:0,function:{name:'system',arguments:'2],[2,4]],"vector_b":[1,2]}'}}]}
      ];
    } else {parts=[{content:'矩阵的秩'},{content:'为一。'}];}
    const data=parts.map(delta=>'data: '+JSON.stringify({choices:[{delta}]})+'\n\n').join('')+
      (window.netMode==='truncated'?'':'data: [DONE]');
    for(let i=0;i<data.length;i+=9)commands({kind:'sse',id:m.id,data:data.slice(i,i+9)});
    commands({kind:'netEnd',id:m.id,status:200});
  }
};
window.postMessage('wenju-host','*',[channel.port2]);
"""

def run():
    server = ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(SITE)))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    try:
        with sync_playwright() as pw:
            browser=pw.chromium.launch(channel='chrome', headless=True,
                                       args=[f'--explicitly-allowed-ports={server.server_port}'])
            page=browser.new_page(viewport={'width':1080,'height':760})
            page.set_default_timeout(6000)
            page.set_default_navigation_timeout(45000)
            errors=[]
            external=[]
            def local_only(route):
                if route.request.url.startswith(('http://127.0.0.1:', 'blob:', 'data:', 'about:')):
                    route.continue_()
                else:
                    external.append(route.request.url.split('?')[0])
                    route.abort()
            page.route(re.compile(r'^https?://(?!127\.0\.0\.1:)'),local_only)
            page.on('pageerror', lambda err:errors.append(str(err)))
            url=f'http://127.0.0.1:{server.server_port}/home.html'
            def wait(predicate):
                deadline = time.monotonic() + 6
                while time.monotonic() < deadline:
                    if page.evaluate(predicate):
                        return
                    time.sleep(0.03)
                recent = page.evaluate("events.filter(e=>['notice','state','busy'].includes(e.kind)).slice(-4)")
                raise AssertionError((predicate,recent,errors))
            def load(database=None):
                page.goto(url)
                if database:page.evaluate('(v)=>window.fixtureDatabase=v',database)
                page.evaluate(FIXTURE)
                wait("events.some(e=>e.kind==='ready')")
            def command(kind,data=''):
                page.evaluate('m=>commands(m)',{'kind':kind,'data':data})
            def studio():
                command('navigate','studio')
                wait("events.some(e=>e.kind==='studioReady')")
            def state():
                return page.evaluate("JSON.parse(events.filter(e=>e.kind==='state').at(-1).data)")
            def wait_state(expr):
                wait("(()=>{const s=JSON.parse(events.filter(e=>e.kind==='state').at(-1).data);return "+expr+"})()")
            load()
            for where in ['library','graph','landing']:
                command('navigate',where);wait("window.location.hash==='#"+where+"'" if where!='landing' else "!location.hash")
            studio()
            command('matrix','[1,2,2,4]')
            wait_state('s.matrix[1]===2 && s.total>=2')
            command('counter')
            wait_state('s.reference.length===4')
            command('reference',json.dumps({'matrix':[1,2,2,4],'reference':[2,-1,-1,0.5]}))
            wait_state('s.reference[0]===2')
            print('PASS local routes, matrix state, visible counterexample')
            command('export','trace')
            wait('window.lastSaved?.name.endsWith(".json")')
            archive=json.loads(page.evaluate('window.lastSaved.value'))
            assert archive['version']=='3.0.0'
            archive['currentIndex']=0
            command('import',json.dumps(archive))
            wait_state('s.index===0 && s.matrix[0]===1 && s.matrix[1]===0')
            persisted=page.evaluate('stored')
            load(persisted);studio();wait_state('s.index===0 && s.total>=2')
            command('scrub','1');wait_state('s.index===1 && s.matrix[1]===2')
            command('import','{"version":"bad"}')
            wait("events.some(e=>e.kind==='notice'&&e.data.includes('3.0.0'))")
            assert state()['matrix']==[1,2,2,4]
            print('PASS 3.0 import/export, cursor restore, rejected invalid import')
            command('submit',json.dumps({'text':'观察这个矩阵，试着调用线性方程工具。','image':''}))
            wait("events.some(e=>e.kind==='reply'&&JSON.parse(e.data).text.includes('为一。'))")
            wait("events.some(e=>e.kind==='busy'&&e.data==='false')")
            assert page.evaluate("calls.some(b=>b.messages.some(m=>m.role==='tool'&&m.tool_call_id==='call_demo'))")
            print('PASS split SSE, tool call accumulation and second-round feedback')
            page.evaluate("window.netMode='counter';window.events.length=0")
            command('submit',json.dumps({'text':'请在画布上构造零乘积反例','image':''}))
            wait("events.some(e=>e.kind==='busy'&&e.data==='false')")
            wait_state('s.matrix.join() === "2,1,4,2" && s.reference.length===4')
            assert page.evaluate("calls.some(b=>b.messages.some(m=>m.role==='tool'&&m.tool_call_id==='canvas-test'))")
            print('PASS agent tool updates the shared canvas and returns its result')
            page.evaluate("window.netMode='401';window.events.length=0")
            command('submit',json.dumps({'text':'解释核空间','image':''}))
            wait("events.some(e=>e.kind==='reply' && JSON.parse(e.data).text.includes('401'))")
            wait("events.some(e=>e.kind==='busy'&&e.data==='false')")
            page.evaluate("window.netMode='stall';window.events.length=0")
            command('submit',json.dumps({'text':'停止这次测试','image':''}))
            wait("events.some(e=>e.kind==='net')")
            command('stop')
            wait("events.some(e=>e.kind==='cancel') && events.some(e=>e.kind==='busy' && e.data==='false')")
            print('PASS authentication failure and cancellation')
            page.evaluate("window.netMode='truncated';window.events.length=0")
            command('submit',json.dumps({'text':'观察核空间','image':''}))
            wait("events.some(e=>e.kind==='reply'&&JSON.parse(e.data).text.includes('中断'))")
            wait("events.some(e=>e.kind==='busy'&&e.data==='false')")
            page.evaluate("window.netMode=''")
            result=page.evaluate("""async()=>{
              const client=new UnifiedModelClient({baseURL:'https://custom.example/v1',apiKey:'test-personal'});
              const ocr=await client.ocrImage('data:image/png;base64,AA==');
              const translation=await client.translate('matrix','中文','英语');
              const image=await client.generateImage('矩阵');
              return [ocr.content,translation.content,image.images[0].url,events.filter(e=>e.kind==='net').slice(-3)];
            }""")
            assert result[:3]==['契约样例','契约样例','https://fixture.invalid/image.png']
            requests=result[3]
            assert all(x['credential']=='test-personal' and x['endpoint'].startswith('https://custom.example/v1/') for x in requests)
            assert json.loads(requests[0]['body'])['messages'][0]['content'][1]['image_url']['url'].startswith('data:image/png;')
            assert json.loads(requests[1]['body'])['model']=='tencent/Hunyuan-MT-7B'
            assert requests[2]['endpoint'].endswith('/images/generations')
            print('PASS truncated stream, custom provider and image, translation, OCR payloads')
            r=page.evaluate("executeIsolated('console.log(7);return 3+4',2000)")
            assert r=={'result':7,'stdout':'7'},r
            assert page.evaluate("executeIsolated('return typeof Desktop',2000).then(x=>x.result)")=='undefined'
            page.evaluate("window.cancelSave=true")
            command('export','audit')
            wait("window.lastSaved?.name.endsWith('.jsonl')")
            file=page.evaluate("""async()=>{
              const first=new WorkspaceFileSkill(),second=new WorkspaceFileSkill();
              await first.execute({action:'write',filepath:'example.txt',content:'矩阵'});
              return second.execute({action:'read',filepath:'example.txt'});
            }""")
            assert file['content']=='矩阵'
            command('exportFile','example.txt')
            wait("window.lastSaved?.name==='example.txt' && window.lastSaved.value==='矩阵'")
            page.goto(url.replace('home.html','harmony/formula.html'))
            page.evaluate("s=>showFormula(s)","$x^2$\n```js\nconsole.log(7)\n```")
            assert page.locator('.katex').count()==1
            page.get_by_role('button',name='预览代码').click()
            page.get_by_text('7',exact=True).wait_for()
            assert not external,external
            assert not errors, errors
            print('PASS isolated computation, audit and workspace exports, offline KaTeX and reply preview')
            browser.close()
    finally:
        server.shutdown()
        server.server_close()

if __name__=='__main__':
    run()

