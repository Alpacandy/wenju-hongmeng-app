import assert from 'node:assert/strict';
import {experimentFromFields,spectrum} from '../entry/src/main/ets/model/Matrix.ts';
import {ModelCatalog} from '../entry/src/main/ets/model/ModelCatalog.ts';
import {CognitiveTracker} from '../entry/src/main/ets/service/CognitiveTracker.ts';
import {runPython} from '../entry/src/main/ets/service/RestrictedPython.ts';
import {WorkspaceFiles} from '../entry/src/main/ets/service/WorkspaceFiles.ts';
import { appendInkPoint,boardCoordinate,circleImage,labelAnchor,placeLabel,attachmentBytes, kernelHit, normalizeShape, presets, safeSummary, snap } from '../entry/src/main/ets/model/StudioGeometry.ts';
import { messageBlocks, renderBlocks } from '../entry/src/main/ets/model/MessageBlocks.ts';
import { ErrorCodes as E } from '../entry/src/main/ets/model/ErrorCodes.ts';
import { BackendRegistry } from '../entry/src/main/ets/service/BackendRegistry.ts';

function makeStorage() {
  const data = new Map();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => { data.set(key, value); }
  };
}

// 1. Spatial normalization, kernel hit, snap, attachments, and payload sanitization
{
  const diamond = normalizeShape({ type: 'diamond', centerX: 150, centerY: -100, width: 250, height: 400 });
  assert.equal(diamond.centerX, 3);
  assert.equal(diamond.centerY, -2);
  assert.equal(diamond.width, 5);
  assert.equal(diamond.height, 5.5);
  assert.equal(diamond.vertices?.length, 4);
  const triangle={type:'polygon',vertices:[[1,1],[4,1],[1,4]]};
  assert.deepEqual(labelAnchor(normalizeShape(triangle)),[2,2,0]);
  const origin=Object.assign({},triangle,{centerX:0,centerY:0});
  assert.deepEqual(labelAnchor(origin),[2,2,0]);
  assert.deepEqual(labelAnchor(normalizeShape(origin)),[0,0,0]);
  assert.deepEqual(labelAnchor(normalizeShape(Object.assign({},triangle,{centerY:0}))),[2,0,0]);
  assert.equal(normalizeShape({type:'circle',radius:.08}).radius,.08);

  const curve = normalizeShape({ type: 'function_curve', expression: 'Math.sin(x)', domain: [-3, 3] });
  assert.equal(curve.vertices?.length, 121);
  assert.ok(Math.abs(curve.vertices[60][1]) < 1e-9);

  assert.equal(kernelHit([1, 0, 0, 0.000002], [0, 1]), false);
  assert.equal(kernelHit([0.000002, 0, 0, 0.000002], [0, 1]), false);
  assert.equal(kernelHit([2e-8, 1e-8, 1e-8, 0.5e-8], [1, -2]), true);
  assert.equal(kernelHit([2, 1, 1, 0.5], [1, -2]), true);
  assert.equal(kernelHit([2, 1, 1, 0.5], [0, 0]), false);
  assert.equal(kernelHit([2, 1, 1, 0.5], [1, 1]), false);

  assert.equal(snap(1.43), 1.5);
  assert.equal(snap(1.2), 1.2);

  const tinyPng = 'data:image/png;base64,' + 'QUJDRA==';
  assert.equal(attachmentBytes(tinyPng), 4);
  assert.equal(attachmentBytes('https://example.com/a.png'), Infinity);

  const redacted = safeSummary('sk-secret1234567890abcdef data:image/png;base64,AAAA ' + 'B'.repeat(140));
  assert.ok(!redacted.includes('sk-secret'));
  assert.ok(!redacted.includes('AAAA'));
  assert.ok(redacted.includes('[凭据]'));
  assert.ok(redacted.includes('[图片]'));
  assert.ok(redacted.includes('[二进制数据]'));

  const refl = presets.find((p) => p.id === 'reflection');
  assert.deepEqual(refl?.values, [0, 1, 1, 0]);
}

// 2. Markdown, display math, inline mixed math, and code block parsing
{
  const md = [
    '# 矩阵特征分析',
    '- 行内公式 \\(\\det(A) = ad - bc\\)',
    '$$A = \\begin{pmatrix} 2 & 1 \\\\ 1 & 0.5 \\end{pmatrix}$$',
    '```javascript',
    'console.log(42);',
    '```'
  ].join('\n');
  const blocks = messageBlocks(md);
  assert.equal(blocks[0].kind, 'heading');
  assert.equal(blocks[0].body, '矩阵特征分析');
  assert.equal(blocks[1].kind, 'mixed');
  assert.ok(blocks[1].body.includes('$\\det(A) = ad - bc$'));
  assert.equal(blocks[2].kind, 'math');
  assert.equal(blocks[3].kind, 'code');
  assert.equal(blocks[3].language, 'javascript');
  assert.equal(blocks[3].body, 'console.log(42);');

  const partial = messageBlocks('```html\n<svg><circle r="5"/></svg>');
  assert.equal(partial[0].kind, 'code');
  assert.equal(partial[0].language, 'html');

  const nestedMatrix = messageBlocks('设 \\(B = \\begin{pmatrix} b_1 & b_2 \\end{pmatrix}\\)，其中 \\(b_i\\) 属于 \\(A\\) 的零空间。');
  assert.equal(nestedMatrix.some((b) => b.body.includes('\\(') || b.body.includes('\\)')), false);
  assert.equal(nestedMatrix.some((b) => b.kind === 'math' && b.body.includes('\\begin{pmatrix}')), true);
  assert.equal(nestedMatrix.some((b) => b.kind === 'mixed' && b.body.includes('$b_i$')), true);

  const merged = renderBlocks(md);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].kind, 'rich');
  assert.equal(merged[1].kind, 'code');
}

// 3. Canvas readback guard, sandbox timeout guard, tracker events, and onTool/onToolArgs separation
{
  let matrix = [1, 0, 0, 1];
  let ref = null;
  let mismatchMode = false;
  const transport = {
    send: async (input, emit) => {
      emit({ kind: 'sse', id: input.id, data: 'data: [DONE]\n\n' });
      emit({ kind: 'netEnd', id: input.id, status: 200 });
    },
    cancel: () => {}
  };
  const registry = new BackendRegistry(transport, makeStorage());
  registry.context.canvas = {
    readMatrix: () => matrix.slice(),
    readReference: () => ref ? ref.slice() : null,
    setObservation: async (m, _basis, r) => {
      matrix = m.slice();
      ref = r ? r.slice() : null;
    },
    transform: async (target) => {
      if (!mismatchMode) {
        matrix = target.slice();
      }
    },
    graphics: async () => {}
  };
  registry.context.sandbox = {
    runJavaScript: async (code, timeoutMs) => {
      if (code.includes('HANG')) {
        await new Promise((r) => setTimeout(r, timeoutMs + 30));
      }
      return ['sandbox-ok:' + code.length];
    }
  };

  const tweenOk = await registry.mcp.callTool('drive_canvas_affine_transform', { preset: 'shear', duration_ms: 10 });
  assert.equal(tweenOk.status, 'success');
  assert.deepEqual(matrix, [1, 1.5, 0, 1]);

  mismatchMode = true;
  const tweenMismatch = await registry.mcp.callTool('drive_canvas_affine_transform', { preset: 'identity', duration_ms: 10 });
  assert.equal(tweenMismatch.status, 'error');
  assert.equal(tweenMismatch.code, E.CANVAS_SYNC_MISMATCH);
  mismatchMode = false;

  const jsOut = await registry.mcp.callTool('execute_code_sandbox', { language: 'javascript', code: 'console.log(1)', timeout_ms: 300 });
  assert.equal(jsOut.status, 'success');
  assert.equal(jsOut.stdout, 'sandbox-ok:14');

  const jsTimeout = await registry.mcp.callTool('execute_code_sandbox', { language: 'javascript', code: 'HANG', timeout_ms: 40 });
  assert.equal(jsTimeout.status, 'error');
  assert.equal(jsTimeout.code, E.LOCAL_ERROR);

  let pechdtNotified = 0;
  registry.context.pechdt.onChange = () => { pechdtNotified++; };
  assert.equal(registry.context.pechdt.label(), '待探究');
  registry.context.pechdt.setStage('ENGAGE', false);
  assert.equal(pechdtNotified, 1);
  assert.notEqual(registry.context.pechdt.label(), '待探究');

  registry.context.tracker.recordPhysicalEvent('basis_dragged', {});
  registry.context.tracker.recordPhysicalEvent('probe_kernel_hit', { x: 1, y: -2 });
  assert.equal(registry.context.tracker.getNodeStates().get('nullspace'), 'mastered');
}

// 4. TeachAgentEngine two-round streaming preserves 3-arg onTool and passes raw JSON to onToolArgs
{
  let round = 0;
  const chunksRound1 = [
    'data: {"choices":[{"delta":{"reasoning_content":"[物理环境感知] 检查二维基底"}}]}\n\n',
    'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"c1","function":{"name":"solve_linear_system","arguments":"{\\"matrix_a\\":[[2,0],[0,4]],\\"vector_b\\":[6,8]}"}}]}}]}\n\n',
    'data: [DONE]\n\n'
  ];
  const chunksRound2 = [
    'data: {"choices":[{"delta":{"content":"解向量为 $(3, 2)^T$。"}}]}\n\n',
    'data: [DONE]\n\n'
  ];
  const transport = {
    send: async (input, emit) => {
      round++;
      const list = round === 1 ? chunksRound1 : chunksRound2;
      for (const c of list) emit({ kind: 'sse', id: input.id, data: c });
      emit({ kind: 'netEnd', id: input.id, status: 200 });
    },
    cancel: () => {}
  };
  const registry = new BackendRegistry(transport, makeStorage());
  registry.context.client.saveConfig({
    providerId: 'siliconflow',
    baseURL: 'https://api.siliconflow.cn/v1',
    modelId: 'Qwen/Qwen2.5-7B-Instruct',
    credential: 'sk-test-phase3-token'
  });

  const onToolEvents = [];
  const onToolArgsEvents = [];
  const answer = await registry.engine.run({
    requestId: 'req-p3',
    query: '求解线性方程组',
    matrix: [2, 0, 0, 4],
    accessLevel: 'full',
    onToolArgs: (id, name, json) => { onToolArgsEvents.push([id, name, json]); },
    onTool: (...args) => { onToolEvents.push(args); }
  });

  assert.equal(answer.mode, 'model');
  assert.ok(answer.content.includes('(3, 2)'));
  assert.equal(onToolArgsEvents.length, 1);
  assert.deepEqual(JSON.parse(onToolArgsEvents[0][2]), { matrix_a: [[2, 0], [0, 4]], vector_b: [6, 8] });
  assert.deepEqual(onToolEvents[0], ['c1', 'solve_linear_system', 'started']);
  assert.equal(onToolEvents[1][0], 'c1');
  assert.equal(onToolEvents[1][2], 'completed');
  assert.deepEqual(onToolEvents[1][3].particularSolution, [3, 2]);
}

{
  const {inlineParts,artifactTitle,visibleAnswer}=await import('../entry/src/main/ets/model/MessageBlocks.ts');
  assert.equal(visibleAnswer('几何说明\n<｜｜DSML｜｜calls><｜｜DSML｜｜invoke name="x">raw</｜｜DSML｜｜calls>\n结论'), '几何说明\n\n结论');
  assert.equal(visibleAnswer('<|DSML|function_calls>partial'), '');
  assert.ok(!renderBlocks('插画返回 NO_API_KEY，调用 generate_visual_illustration。')[0].body.includes('NO_API_KEY'));
  assert.equal(renderBlocks('```js\nconst NO_API_KEY=1;\n```')[0].body,'const NO_API_KEY=1;');
  ModelCatalog.clearDiscovered();
  assert.equal(ModelCatalog.imageModel({baseURL:'https://api.deepseek.com/v1',providerId:'deepseek_official',modelId:'deepseek-v4-pro',credential:'k'}),'deepseek-flash');
  assert.equal(ModelCatalog.imageModel({baseURL:'https://api.deepseek.com/v1',providerId:'deepseek_official',modelId:'deepseek-flash',credential:'k'}),'deepseek-flash');
  assert.deepEqual(inlineParts('**粗体** *斜体* `x` [链接](https://example.org)').filter(x=>x.kind!=='text').map(x=>x.kind),['bold','italic','code','link']);
  assert.deepEqual(inlineParts('![插画](https://example.org/a.png?sig=1)').map(x=>[x.kind,x.text]),[['link','插画']]);
  assert.deepEqual(renderBlocks('图：\n![](https://example.org/b.png?sig=2)').map(x=>x.kind),['text','image']);
  assert.equal(renderBlocks('|A|B|\n|---|---|\n|2|3|')[0].kind,'table');
  assert.equal(messageBlocks('<svg><title>向量</title></svg>')[0].language,'svg');
  assert.equal(artifactTitle('<svg><title>向量</title></svg>','svg'),'向量');
  assert.ok(messageBlocks('1. 输出一个 `<svg>` 代码块；\n2. 请重跑。').every(b=>b.kind!=='code'));
  const mathMix=renderBlocks('设 $x=1$，矩阵 $\\begin{bmatrix}1 & 1.5 \\\\ 0 & 1\\end{bmatrix}$（即 $x \\mapsto x+1.5y$）。');
  assert.equal(mathMix.length,1);
  assert.ok(!mathMix[0].body.includes('$\\begin') && mathMix[0].body.includes('$$\n\\begin{bmatrix}'));
  assert.ok(mathMix[0].body.includes('（即 $x \\mapsto x+1.5y$）。'));
  assert.equal(ModelCatalog.supportsEffort('https://api.siliconflow.cn/v1','Qwen/Qwen2.5-7B-Instruct'),false);
  const sent=[];
  const net={send:async(input,emit)=>{
    if(input.method==='GET' && input.endpoint==='https://api.deepseek.com/models'){
      emit({id:input.id,kind:'chunk',data:JSON.stringify({object:'list',data:[
        {id:'deepseek-flash',object:'model',owned_by:'deepseek',name:'DeepSeek-V4.1-Flash',context_window:1048576,max_output_tokens:393216,input_modalities:['text','image'],effort:{supported_levels:['low','high','max'],default_level:'high'}},
        {id:'deepseek-v4-pro',object:'model',owned_by:'deepseek',name:'DeepSeek-V4-Pro',context_window:1048576,input_modalities:['text'],effort:{supported_levels:['low','high','max'],default_level:'high'}},
        {id:'deepseek-v5-vision',object:'model',owned_by:'deepseek',name:'DeepSeek-V5-Vision',context_window:1048576,input_modalities:['text','image'],effort:{supported_levels:['low','high','max'],default_level:'high'}}
      ]})});
      emit({id:input.id,kind:'netEnd',status:200});
      return;
    }
    const body=JSON.parse(input.body);sent.push(body);
    const delta=sent.length===1?{reasoning_content:'推导',tool_calls:[{index:0,id:'linear',function:{name:'solve_linear_system',arguments:'{"matrix_a":[[1,0],[0,1]],"vector_b":[2,3]}'}}]}:{content:'完成'};
    emit({id:input.id,kind:'sse',data:'data: '+JSON.stringify({choices:[{delta}]})+'\n\ndata: [DONE]\n\n'});
    emit({id:input.id,kind:'netEnd',status:200});
  },cancel(){}};
  const storage=makeStorage();
  const app=new BackendRegistry(net,storage);
  app.context.client.saveConfig({providerId:'deepseek_official',modelId:'deepseek-v4-pro',baseURL:'https://api.deepseek.com/v1',credential:'fixture'});
  await app.engine.run({requestId:'deepseek-tool',query:'解方程'});
  assert.equal(sent[1].messages.find(m=>m.tool_calls).reasoning_content,'推导');
  await assert.rejects(app.context.client.generateImage('插画'),/硅基流动/);
  assert.equal(sent.length,2);
  const vision=await app.engine.run({requestId:'board-image',query:'读图',images:['data:image/png;base64,AAAA'],modelId:'deepseek-flash',reasoningEffort:'low'});
  assert.equal(vision.content,'完成');
  assert.equal(sent[2].stream,true);
  assert.equal(sent[2].reasoning_effort,'low');
  assert.deepEqual(sent[2].thinking,{type:'enabled'});
  assert.ok(Array.isArray(sent[2].tools) && sent[2].tools.length>0);
  assert.equal(sent[2].messages.at(-1).content[1].type,'image_url');
  const discovered=await app.context.client.fetchModels();
  assert.equal(discovered.length,3);
  assert.deepEqual(ModelCatalog.availableModels('deepseek_official','https://api.deepseek.com/v1'),['deepseek-flash','deepseek-v4-pro','deepseek-v5-vision']);
  assert.equal(ModelCatalog.modelDisplayName('https://api.deepseek.com','deepseek-flash'),'DeepSeek-V4.1-Flash');
  assert.equal(ModelCatalog.supportsVision(app.context.client.config,'deepseek-v4-pro'),false);
  assert.equal(ModelCatalog.supportsVision(app.context.client.config,'deepseek-flash'),true);
  ModelCatalog.clearDiscovered();
  new BackendRegistry(net,storage);
  assert.equal(ModelCatalog.availableModels('deepseek_official','https://api.deepseek.com/v1').length,3);
  ModelCatalog.clearDiscovered();
}
console.log('PASS Phase 3 Studio geometry, parser, canvas/sandbox contracts, tracker, PECHDT, and onTool/onToolArgs separation');

{
  const specimens=[[1,0,0,1],[0,0,0,0],[1,1,0,1],[0,-1,1,0],[0,1,0,0],[2,1,1,.5],[-2,0,0,3]];
  for(const m of specimens){
    const spec=spectrum(m), points=circleImage(m);
    assert.equal(points.length,97);
    assert.ok(Math.hypot(points[0][0]-points[96][0],points[0][1]-points[96][1])<1e-9);
    assert.deepEqual(points[0],[m[0],m[2]]);
    for(const [i,v] of spec.directions.entries()){
      const lambda=spec.values[i];
      assert.ok(Math.hypot(m[0]*v[0]+m[1]*v[1]-lambda*v[0],m[2]*v[0]+m[3]*v[1]-lambda*v[1])<1e-9);
    }
  }
  assert.equal(spectrum(specimens[0]).allDirections,true);
  assert.equal(spectrum(specimens[2]).directions.length,1);
  assert.equal(spectrum(specimens[3]).imaginary,1);
  const occupied=[];
  const labels=Array.from({length:5},()=>placeLabel([270,99],75,320,200,occupied));
  assert.ok(labels.every(p=>p[0]+75<=320 && p[1]<=200));
  assert.equal(new Set(labels.map(p=>p[1])).size,5);
  assert.deepEqual(boardCoordinate([15,25],[10,50],20),[.25,1.25]);
  assert.deepEqual(boardCoordinate([15,25],[10,50],20,true),[.5,1.5]);
  const stroke=[];
  assert.equal(appendInkPoint(stroke,[1,2],10),true);
  assert.equal(appendInkPoint(stroke,[1.01,2],10),false);
  assert.equal(appendInkPoint(stroke,[1.3,2],10),true);
  assert.equal(stroke.length,2);
  const result=experimentFromFields(['2','1','4','2'],'AB_ZERO');
  assert.ok(result.residual<1e-9);
  assert.equal(experimentFromFields(['2','1','4','3'],'AB_ZERO').code,E.INVERTIBLE_MATRIX_NO_KERNEL);
  assert.throws(()=>experimentFromFields(['-','1','4','2'],'AB_ZERO'),/INVALID_MATRIX_ELEMENTS/);
  const rotation=experimentFromFields(['0','-1','1','0'],'SPECTRUM');
  assert.ok(rotation.latex.includes('1i') && rotation.matrixB.length===0);
  assert.ok(experimentFromFields(['1','0','0','1'],'SPECTRUM').detail.includes('每一条'));
  const files=new WorkspaceFiles();
  assert.equal(runPython(files.read('diamond.py'),1000).length,9);
  files.write('study.py','print(3 * 7)');
  assert.deepEqual(runPython(files.read('study.py'),1000),['21']);
  assert.throws(()=>runPython('import numpy',1000));
  console.log('PASS real and complex spectra, unit-circle images, label separation, world-space ink, live experiments and workspace Python');
}

{
  const config=ModelCatalog.getSiliconConfig();
  assert.equal(ModelCatalog.imageModel(config),'deepseek-ai/DeepSeek-OCR');
  assert.equal(ModelCatalog.imageModel({...config, providerId:'custom', modelId:'vision-local'}),'vision-local');
  const tracker=new CognitiveTracker(makeStorage());
  tracker.recordPhysicalEvent('manual_node_mastered',{nodeId:'eigen'});
  tracker.revisit('eigen');
  assert.equal(tracker.getNodeStates().get('eigen'),'learning');
  assert.equal(tracker.profile.evidenceChain[0].type,'manual_review');
  assert.equal(tracker.profile.evidenceChain[1].type,'manual_node_mastered');

  const sfSent=[];
  const sfNet={send:async(input,emit)=>{
    const body=JSON.parse(input.body);sfSent.push(body);
    const call=body.messages.find((m)=>m.role==='tool');
    const content=call ? '已为你生成并展示在左侧画幅。' : 'WJ-9012';
    if(body.stream){
      emit({id:input.id,kind:'sse',data:'data: '+JSON.stringify({choices:[{delta:{content}}]})+'\n\ndata: [DONE]\n\n'});
    }else{
      emit({id:input.id,kind:'chunk',data:JSON.stringify({choices:[{message:{content}}]})});
    }
    emit({id:input.id,kind:'netEnd',status:200});
  },cancel(){}};
  const sfApp=new BackendRegistry(sfNet,makeStorage());
  sfApp.context.client.saveConfig(config);
  const ocrRead=await sfApp.engine.run({requestId:'sf-ocr',query:'请只抄写图片中的英文和数字编号。',images:['data:image/png;base64,AAAA'],modelId:'deepseek-ai/DeepSeek-OCR'});
  assert.equal(ocrRead.content,'WJ-9012');
  assert.equal(sfSent[0].model,'Qwen/Qwen3-VL-8B-Instruct');
  assert.equal(sfSent[0].stream,true);

  const imgBlocks=messageBlocks('![](https://s3.siliconflow.cn/temporary/sample.png?X-Amz-Signature=ab cd)');
  assert.equal(imgBlocks.length,1);
  assert.equal(imgBlocks[0].kind,'image');
  assert.equal(imgBlocks[0].body,'https://s3.siliconflow.cn/temporary/sample.png?X-Amz-Signature=abcd');
}
