/* The trusted top document owns the experiment. Native views project its committed state. */
const Desktop = (() => {
  let port, started = false, seq = 0, lastMatrix = '', route = 'landing', transcript = [];
  const cache = new Map(), calls = new Map();
  const keys = ['wenju_trajectory_archive','wenju_trajectories','wenju_workspace_files','wenju_dialogue'];
  const send = msg => { if (!port) throw Error('鸿蒙接口尚未就绪'); port.postMessage(JSON.stringify(msg)); };
  const transport = new WenjuTransport(send);
  function request(kind, fields) {
    const id = 'op-' + (++seq);
    return new Promise((resolve,reject) => { calls.set(id,{resolve,reject}); send({kind,id,...fields}); });
  }
  function report(error) { send({kind:'notice',data:error.message || String(error)}); }
  const storage = {
    getItem(key) { return cache.get(key) ?? null; },
    setItem(key,value) {
      if (!keys.includes(key)) throw Error('未知存储项');
      if (cache.get(key)===value) return;
      const previous=cache.get(key);
      cache.set(key,value);
      request('write',{key,value}).catch(error=>{
        if(cache.get(key)===value) {
          if(previous===undefined)cache.delete(key);else cache.set(key,previous);
        }
        report(error);
      });
    },
    removeItem(key) { this.setItem(key,key==='wenju_workspace_files'?'{}':'[]'); }
  };
  function view() {
    const viz=window.workspaceVisualizer, rec=window.trajectoryRecorder;
    if (!viz || !rec) return;
    const matrix = viz.getMatrix(), b=viz.oracleMatrixB;
    const overlay = b && [b.a,b.b,b.c,b.d].every(Number.isFinite) ? [b.a,b.b,b.c,b.d] : [];
    const state = {matrix:[matrix.a,matrix.b,matrix.c,matrix.d],reference:overlay, index:rec.currentIndex,total:rec.snapshots.length};
    const encoded=JSON.stringify(state);
    if(lastMatrix!==encoded){lastMatrix=encoded;send({kind:'state',data:encoded});}
  }
  function setFromRecord(rec,viz) {
    const snap=rec.getCurrentSnapshot(), m=snap?.matrixState?.elements;
    if (m) {
      viz.oracleMatrixB=snap.matrixState.reference || null;
      viz.setMatrix({a:m[0][0],b:m[0][1],c:m[1][0],d:m[1][1]});
    }
    view();
  }
  function remember(text) {
    const rec=window.trajectoryRecorder,viz=window.workspaceVisualizer;
    if(!rec || !viz)return;
    const m=viz.getMatrix(), analysis=window.LinearAlgebraMathEngine.analyzeMatrix2x2(m.a,m.b,m.c,m.d);
    rec.record({matrixState:{...analysis,elements:[[m.a,m.b],[m.c,m.d]],reference:viz.oracleMatrixB || null},dialogueDelta:{role:'user',content:text}});
    view();
  }
  function studioReady(rec,viz) {
    if(!rec.__desktopReady) {
      rec.__desktopReady=true;
      rec.subscribe(view);
      setFromRecord(rec,viz);
    }
    view(); send({kind:'studioReady'});
  }
  function signalRoute(value) { route=value; send({kind:'route', data:value}); }
  function modelInfo() {
    const cfg=window.getAgentEngine().getConfig();
    const ids=Array.from(new Set([cfg.model,...window.ModelCatalog.getChatModels().map(m=>m.id)]));
    send({kind:'models',data:JSON.stringify({ids,selected:cfg.model})});
  }
  function saveChat() { storage.setItem('wenju_dialogue', JSON.stringify(transcript)); }
  function addUser(text, image) {
    transcript.push({role:'user',text:text || '所附图片',tools:'',image:image||''});
    transcript.push({role:'assistant',text:'',tools:''});
    send({kind:'chat',data:JSON.stringify(transcript)});
    saveChat(); send({kind:'busy',data:'true'});
  }
  function update(event) {
    const item=transcript.at(-1);
    if (!item || item.role!=='assistant') return;
    if(event.answerText!==undefined) item.text=String(event.answerText);
    if(Array.isArray(event.steps)) {
      item.tools=event.steps.map(s=>[s.title,s.status,s.result?.error?.message||s.result?.error].filter(Boolean).join(' · ')).join('\n');
      const illustration=event.steps.find(s=>s.tool==='generate_visual_illustration' && s.result?.imageUrl);
      if(illustration && /^(https:\/\/|data:image\/(png|jpeg|webp);base64,)/i.test(illustration.result.imageUrl))item.image=illustration.result.imageUrl;
    }
    send({kind:'reply',data:JSON.stringify(item)});
    if(event.type==='done') saveChat();
  }
  function chatError(e) {
    const item=transcript.at(-1);
    if(item?.role==='assistant') {item.text=(item.text?item.text+'\n':'')+(e.message||String(e)); send({kind:'reply',data:JSON.stringify(item)});saveChat();}
  }
  function importArchive(text) {
    const v=JSON.parse(text);
    if(v.version!=='3.0.0' || !Array.isArray(v.snapshots) || !v.snapshots.length ||
      !Array.isArray(v.eventStore) || !Number.isInteger(v.currentIndex) || v.currentIndex<0 || v.currentIndex>=v.snapshots.length ||
      !v.snapshots.every(s=>{const m=s?.matrixState?.elements;return Array.isArray(m)&&m.length===2&&m.every(r=>Array.isArray(r)&&r.length===2&&r.every(Number.isFinite));}) ||
      !v.eventStore.every(e=>e && Number.isInteger(e.version) && typeof e.event_type==='string' && e.payload && typeof e.payload==='object')) {
      throw Error('请选择有效的问矩 3.0.0 轨迹 JSON');
    }
    const rec=window.trajectoryRecorder;
    if(!rec.importJSON(text)) throw Error('轨迹导入失败');
    setFromRecord(rec,window.workspaceVisualizer);
  }
  async function command(m) {
    const viz=window.workspaceVisualizer, rec=window.trajectoryRecorder;
    if(m.kind==='navigate') { window.wenjuNavigate(m.data); return; }
    if(m.kind==='model'){
      const engine=window.getAgentEngine();
      engine.saveConfig({model:m.data});
      modelInfo();return;
    }
    if(m.kind==='settings'){window.openApiModal(); return;}
    if(m.kind==='stop'){for(const id of [...transport.active.keys()])transport.abort(id);return;}
    if(m.kind==='models'){modelInfo();return;}
    if(m.kind==='import'){importArchive(m.data);return;}
    if(m.kind==='export'){await request('save',{name:m.data==='audit'?'问矩会话.jsonl':'问矩轨迹.json',value:m.data==='audit'?rec.exportToJSONL():rec.exportJSON()});return;}
    if(m.kind==='exportFile'){const files=JSON.parse(storage.getItem('wenju_workspace_files')||'{}');if(!Object.hasOwn(files,m.data))throw Error('文件不存在');await request('save',{name:m.data.split(/[\\/]/).pop(),value:files[m.data]});return;}
    if(m.kind==='files'){send({kind:'files',data:JSON.stringify(Object.keys(JSON.parse(storage.getItem('wenju_workspace_files')||'{}')))});return;}
    if(!viz || !rec) throw Error('实验台正在初始化');
    if(m.kind==='matrix'){
      const a=JSON.parse(m.data);
      if(!Array.isArray(a)||a.length!==4||!a.every(Number.isFinite))throw Error('矩阵需要四个有限实数');
      viz.oracleMatrixB=null;
      viz.setMatrix({a:a[0],b:a[1],c:a[2],d:a[3]});remember('修改矩阵');
    } else if(m.kind==='scrub'){
      const index=Number(m.data);
      if(!Number.isInteger(index)||index<0||index>=rec.snapshots.length)throw Error('回放位置无效');
      rec.scrubTo(index);setFromRecord(rec,viz);
    } else if(m.kind==='reference'){
      const {matrix,reference,label}=JSON.parse(m.data);
      const a=viz.getMatrix();
      if(![matrix,reference].every(v=>Array.isArray(v)&&v.length===4&&v.every(Number.isFinite)))throw Error('反例矩阵格式错误');
      if(![a.a,a.b,a.c,a.d].every((v,i)=>v===matrix[i]))throw Error('当前矩阵已经改变，请重新构造反例');
      const sync=window.applyObservationToCanvas(viz,{kind:'counterexample',matrixA:a,
        matrixB:[[reference[0],reference[1]],[reference[2],reference[3]]]});
      if(!sync.applied||!sync.oracleBReadable)throw Error('反例尚未写入画布');
      remember(label||'构造非零矩阵 B');
    } else if(m.kind==='counter'){
      const a=viz.getMatrix();
      const r=await new window.CounterexampleSkill().execute({target_property:'AB_ZERO',matrix_elements:[[a.a,a.b],[a.c,a.d]]},{workspaceVisualizer:viz});
      if(r.status!=='success')throw Error(r.detail||r.message||r.error||'未找到非零反例');
      remember('构造非零矩阵 B');view();
    } else if(m.kind==='solve'){
      const a=viz.getMatrix();
      const r=await new window.LinearSystemSolverSkill().execute({matrix_a:[[a.a,a.b],[a.c,a.d]],vector_b:JSON.parse(m.data)},{workspaceVisualizer:viz});
      send({kind:'notice',data:r.detail||r.error||r.solutionType});
    } else if(m.kind==='submit'){
      const q=JSON.parse(m.data);
      await window.submitQueryToAgent(q.text,q.image || null);
    }
  }
  async function receive(e) {
    try {
      const m=JSON.parse(e.data);
      if(['chunk','sse','netEnd','netError'].includes(m.kind)){transport.handle(m);return;}
      if(m.kind==='result'){const c=calls.get(m.id);if(!c)return;calls.delete(m.id);m.error?c.reject(Error(m.error)):c.resolve(m.data);return;}
      await command(m);
    } catch(error){report(error);}
  }
  window.addEventListener('message',async event=>{
    if(port || (event.source && event.source!==window) || event.data!=='wenju-host' || event.ports.length!==1)return;
    port=event.ports[0];port.onmessage=receive;
    try{
      const legacy=keys.map(key=>({key,value:localStorage.getItem(key)})).filter(i=>i.value!==null);
      const stored=JSON.parse(await request('restore',{data:JSON.stringify(legacy)}));
      stored.forEach(i=>cache.set(i.key,i.value));
      transcript=JSON.parse(cache.get('wenju_dialogue')||'[]');
      initTeachAgentStudio();
      started=true;modelInfo();send({kind:'chat',data:JSON.stringify(transcript)});send({kind:'ready'});
    }catch(error){report(Error('工作台启动失败：'+(error.message || String(error))));}
  });
  // Signal after the listener and all parser-loaded application scripts are available.
  document.addEventListener('DOMContentLoaded',()=>{document.title='问矩 · 工作台就绪';},{once:true});
  return {fetch:transport.fetch.bind(transport), storage, request, view, remember, studioReady, signalRoute, addUser, update, chatError, modelInfo,
    idle(){send({kind:'busy',data:'false'});}, stop(){for(const id of [...transport.active.keys()])transport.abort(id);}};
})();
