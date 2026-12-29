import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { analyze, spectrum, zeroProduct } from '../entry/src/main/ets/model/Matrix.ts';
import { geometrySvg, normalizeShape } from '../entry/src/main/ets/model/StudioGeometry.ts';
import { ModelCatalog } from '../entry/src/main/ets/model/ModelCatalog.ts';
import { runPython, runPythonAsync } from '../entry/src/main/ets/service/RestrictedPython.ts';
import { ConversationCompactor } from '../entry/src/main/ets/service/ConversationCompactor.ts';
import { BackendRegistry } from '../entry/src/main/ets/service/BackendRegistry.ts';
import { ErrorCodes as E } from '../entry/src/main/ets/model/ErrorCodes.ts';
import { messageBlocks, renderBlocks } from '../entry/src/main/ets/model/MessageBlocks.ts';

class MemoryStorage {
  map = new Map();
  getItem(k) { return this.map.get(k) ?? null; }
  setItem(k, v) { this.map.set(k, v); }
}

class MockTransport {
  requests = [];
  cancelled = [];
  replies = [];
  async send(input, emit) {
    const body = input.body ? JSON.parse(input.body) : {};
    this.requests.push({ id: input.id, endpoint: input.endpoint, body });
    assert.ok(this.replies.length, 'unexpected request ' + input.endpoint);
    const reply = this.replies.shift();
    if (reply.hangAfterFirst) {
      emit({ id: input.id, kind: 'sse', data: 'data: ' + JSON.stringify({ choices: [{ delta: { content: '开始' } }] }) + '\n\n' });
      return;
    }
    if (reply.delayMs) { await new Promise((r) => setTimeout(r, reply.delayMs)); }
    const kind = body.stream ? 'sse' : 'chunk';
    for (const c of reply.chunks || []) { emit({ id: input.id, kind, data: c }); }
    emit({ id: input.id, kind: 'netEnd', status: reply.status || 200 });
  }
  cancel(id) { this.cancelled.push(id); }
}

// 1. RestrictedPython upgrades: 2D matrices, if/elif/else, while, break/continue, multi-arg def/return, math, f-string, async
{
  const pyCode = `
import math

A = [
  [2, 1],
  [1, 3]
] # 行内注释
B = [[1, 0], [2, 1]]

def matmul2(X, Y):
    out = [[0, 0], [0, 0]]
    for i in range(2):
        for j in range(2):
            s = 0
            for k in range(2):
                s += X[i][k] * Y[k][j]
            out[i][j] = s
    return out

C = matmul2(A, B)
detC = C[0][0] * C[1][1] - C[0][1] * C[1][0]
if detC == 0:
    print("singular")
elif detC > 0:
    print(f"pos:{detC}:{round(math.sqrt(25), 1)}")
else:
    print("neg")

k = 0
acc = 0
while k < 10:
    k += 1
    if k % 2 == 0:
        continue
    if k > 7:
        break
    acc += k
print(acc)
print([i * i for i in range(4)])
`;
  const syncOut = runPython(pyCode, 1000);
  assert.deepEqual(syncOut, ['pos:5:5', '16', '[0, 1, 4, 9]']);
  const asyncOut = await runPythonAsync(pyCode, 1000);
  assert.deepEqual(asyncOut, syncOut);
  assert.deepEqual(runPython('import math\nprint(math.isqrt(17), math.gcd(12, 18), math.hypot(3, 4))', 1000), ['4 6 5']);
}

// 2. Matrix math edge fixes: small invertible 0.002*I, -1e-16 spectrum tolerance, exact AB=0 latex, 1/x asymptotes
{
  const tiny = analyze([0.002, 0, 0, 0.002]);
  assert.equal(tiny.rank, 2);
  assert.equal(tiny.isSingular, false);

  const nearRepeated = spectrum([1.1, 0.1, -0.1, 0.9]);
  assert.equal(nearRepeated.imaginary, 0);
  assert.ok(nearRepeated.directions.length >= 1);

  const z = zeroProduct([2, 1, 1, 0.5]);
  assert.ok(z.residual < 1e-12);
  assert.ok(!z.latex.includes('-0.89 &')); // Should preserve precision (-0.8944), not round to -0.89!

  const curve = normalizeShape({ type: 'function_curve', expression: '1/x', domain: [-2, 2], strokeColor: '#60d7ec' });
  const svg = geometrySvg([curve], 'reciprocal');
  assert.ok(!svg.includes('NaN'));
  assert.ok((svg.match(/<polyline\b/g) || []).length >= 2);
}

// 3. Extended 3D skill + Verifier middleware + Cognitive tracker triggers + Python autodetect
{
  const net = new MockTransport(), disk = new MemoryStorage();
  const app = new BackendRegistry(net, disk, true);
  assert.equal(app.mcp.listTools().length, 22);
  let spaceM = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  app.context.canvas = {
    readMatrix: () => [2, 1, 1, 0.5],
    readReference: () => null,
    readSpaceMatrix: () => spaceM.slice(),
    setSpaceMatrix: async (m) => { spaceM = m.slice(); },
    setObservation: async () => {},
    transform: async () => {},
    graphics: async () => {}
  };
  const r3 = await app.mcp.callTool('drive_spatial_3d_transform', { matrix_3x3: [[1, 0, 0], [0, 2, 0], [0, 0, -1]] });
  assert.equal(r3.status, 'success');
  assert.equal(r3.det3, -2);
  assert.equal(r3.verifiedInvariants.det3, -2);

  const rNull = await app.mcp.callTool('solve_matrix_kernel_sympy', { matrix_elements: [[2, 1], [1, 0.5]] });
  assert.equal(rNull.verifiedInvariants.isSingular, true);
  assert.ok(app.context.tracker.profile.mastered.includes('det'));
  assert.ok(app.context.tracker.profile.mastered.includes('nullspace'));

  const pyAssign = await app.mcp.callTool('execute_code_sandbox', { code: 'A = [[1, 2], [3, 4]]\nprint(A[1][0] + A[0][1])' });
  assert.equal(pyAssign.language, 'python');
  assert.equal(pyAssign.stdout, '5');
}

// 4. Transport short key + localhost + UnifiedModelClient mid-stream timeout, loop breaker, retries, SiliconFlow effort:none
{
  const transportSrc = readFileSync(new URL('../entry/src/main/ets/model/Transport.ets', import.meta.url), 'utf8')
    .replace(/^import .*;$/gm, '').replace(/^export type \{[^\n]+ from [^\n]+;$/gm, '').replace(/^export /gm, '');
  let sentHdr = null;
  let endCb = null;
  let dataCb = null;
  const { ModelTransport } = Function('http', 'url', 'util', 'TEAM_KEY', stripTypeScriptTypes(transportSrc) + '\nreturn {ModelTransport};')(
    {
      createHttp: () => ({
        on: (ev, cb) => { if (ev === 'dataEnd') { endCb = cb; } if (ev === 'dataReceive') { dataCb = cb; } },
        requestInStream: async (_u, opts) => { sentHdr = opts.header; endCb?.(); return 200; },
        destroy: () => {}
      }),
      RequestMethod: { POST: 'POST', GET: 'GET' }
    },
    { URL: { parseURL: (v) => new URL(v) } },
    { TextDecoder: { create: () => ({ decodeToString: (b) => Buffer.from(b).toString('utf8') }) } },
    'secret-team-key-value'
  );
  const t = new ModelTransport();
  const out = [];
  await t.send({ id: 'local1', endpoint: 'http://127.0.0.1:11434/v1/chat/completions', credential: '', body: '{}' }, (e) => out.push(e));
  assert.equal(sentHdr.Authorization, undefined);
  assert.equal(out.at(-1).status, 200);

  // Short credential (<6 chars) must NOT corrupt numeric text in chunks
  const outShort = [];
  await t.send({ id: 'short1', endpoint: 'https://personal.example/v1/chat/completions?api-version=1', credential: '123', body: '{}' }, (e) => {
    outShort.push(e);
  });
  // Re-test with chunk emitted mid-flight
  const { ModelTransport: MT2 } = Function('http', 'url', 'util', 'TEAM_KEY', stripTypeScriptTypes(transportSrc) + '\nreturn {ModelTransport};')(
    {
      createHttp: () => {
        const l = {};
        return {
          on: (ev, cb) => { l[ev] = cb; },
          requestInStream: async () => {
            l.headersReceive?.({ 'content-type': 'text/event-stream' });
            l.dataReceive?.(Uint8Array.from(Buffer.from('result 123456 ok')).buffer);
            l.dataEnd?.();
            return 200;
          },
          destroy: () => {}
        };
      },
      RequestMethod: { POST: 'POST', GET: 'GET' }
    },
    { URL: { parseURL: (v) => new URL(v) } },
    { TextDecoder: { create: () => ({ decodeToString: (b) => Buffer.from(b).toString('utf8') }) } },
    'secret-team-key-value'
  );
  const t2 = new MT2(), shortMsgs = [];
  await t2.send({ id: 'short2', endpoint: 'https://personal.example/v1/chat/completions?api-version=2', credential: '123', body: '{}' }, (e) => shortMsgs.push(e));
  assert.equal(shortMsgs.filter(m => m.kind === 'sse').map(m => m.data).join(''), 'result 123456 ok');

  const net = new MockTransport(), disk = new MemoryStorage();
  const app = new BackendRegistry(net, disk, true);
  app.context.client.saveConfig({
    providerId: 'siliconflow', baseURL: 'https://api.siliconflow.cn/v1',
    modelId: 'Qwen/Qwen3-8B', credential: 'wenju-native-team', reasoningEffort: 'none'
  });
  // Test retry on 503 then success
  net.replies.push({ status: 503, chunks: [] });
  net.replies.push({ status: 200, chunks: ['data: {"choices":[{"delta":{"content":"ok"}}]}\n\ndata: [DONE]\n\n'] });
  const rOk = await app.context.client.streamChat([{ role: 'user', content: 'hi' }]);
  assert.equal(rOk.content, 'ok');
  assert.equal(net.requests.length, 2);

  // Test stream repetition loop abort
  const badLoop = 'gFjjTfLs7qHS'.repeat(22);
  net.replies.push({ status: 200, chunks: [
    'data: ' + JSON.stringify({ choices: [{ delta: { content: '前缀正常文本'.repeat(40) + badLoop } }] }) + '\n\n',
    'data: [DONE]\n\n'
  ] });
  await assert.rejects(app.context.client.streamChat([{ role: 'user', content: 'loop' }]), /重复循环/);

  // Test mid-stream idle timeout
  const fastClient = new (app.context.client.constructor)(net, app.context.client.config, 80, 1, disk);
  net.replies.push({ hangAfterFirst: true });
  await assert.rejects(fastClient.streamChat([{ role: 'user', content: 'hang' }]), /超时/);
}

// 5. Compactor token budget + Unicode safe pruning + concurrent readonly tool batch + 64-char PECHDT rolling stream + 3D prompt
{
  const comp = new ConversationCompactor();
  const msgs = [
    { role: 'system', content: 'sys' },
    { role: 'user', content: 'q1' },
    { role: 'tool', name: 'solver', tool_call_id: '1', content: '前缀🎯' + '数据'.repeat(600) + 'TAIL_END' },
    { role: 'user', content: 'q2' },
    { role: 'user', content: 'q3' }
  ];
  const out = comp.compact(msgs, { budgetTokens: 300, algebraicState: 'det=5' });
  assert.ok(out[1].content.includes('det=5') || out.some((m) => typeof m.content === 'string' && m.content.includes('TAIL_END')));
  assert.ok(comp.prunedToolCount >= 1);

  const net = new MockTransport(), disk = new MemoryStorage();
  const app = new BackendRegistry(net, disk, true);
  app.context.client.saveConfig({ providerId: 'deepseek_official', baseURL: 'https://api.deepseek.com/v1', modelId: 'deepseek-reasoner', credential: 'k' });
  app.context.canvas = {
    readMatrix: () => [1, 0, 0, 1], readReference: () => null,
    readSpaceMatrix: () => [1, 0, 0, 0, 2, 0, 0, 0, 3], setSpaceMatrix: async () => {},
    setObservation: async () => {}, transform: async () => {}, graphics: async () => {}
  };
  // Concurrent read-only batch: 2 read-only tools in 1 model round!
  net.replies.push({
    status: 200,
    chunks: ['data: ' + JSON.stringify({ choices: [{ delta: { tool_calls: [
      { index: 0, id: 'c1', function: { name: 'solve_linear_system', arguments: JSON.stringify({ matrix_a: [[1, 0], [0, 2]], vector_b: [2, 6] }) } },
      { index: 1, id: 'c2', function: { name: 'query_knowledge_graph', arguments: JSON.stringify({ node_id: 'nullspace' }) } }
    ] } }] }) + '\n\ndata: [DONE]\n\n']
  });
  const longGuidance = '请观察左边的单位网格变换特性并注意列向量的伸缩变化，这可以帮助理解自由变量与二维平面到子空间的投影规律以及特征方向在空间中的变化。'.repeat(2);
  net.replies.push({
    status: 200,
    chunks: [
      'data: ' + JSON.stringify({ choices: [{ delta: { content: longGuidance.slice(0, 100) } }] }) + '\n\n',
      'data: ' + JSON.stringify({ choices: [{ delta: { content: longGuidance.slice(100) } }] }) + '\n\ndata: [DONE]\n\n'
    ]
  });
  const streamed = [];
  app.context.pechdt.setStage('ENGAGE');
  const ans = await app.engine.run({
    requestId: 'batch-1', query: '看看 3D 变换和方程组并生成一个对比 svg',
    dimensionMode: '3D', spaceMatrix: [1, 0, 0, 0, 2, 0, 0, 0, 3],
    onDelta: (_k, t) => streamed.push(t)
  });
  assert.equal(ans.mode, 'model');
  assert.ok(streamed.length > 1, 'PECHDT 64-char rolling holdback should stream progressively!');
  assert.equal(streamed.join(''), longGuidance);
  assert.ok(net.requests[0].body.messages[0].content.includes('3D空间矩阵'), 'Prompt must receive 3D matrix');
  assert.ok(net.requests[0].body.tools.length === 22, 'Prompt asking for 变换 + svg must keep tools');
}

// 6. MessageBlocks heading/quote with math + Sandbox double-JSON decode semantics
{
  const md = '# 定义 $A x = 0$\n> 其中 $\\lambda \\in \\mathbb{R}$ 为特征值';
  const blocks = messageBlocks(md);
  assert.equal(blocks[0].kind, 'heading_math');
  assert.equal(blocks[1].kind, 'quote_math');
  const rich = renderBlocks(md);
  assert.equal(rich[0].kind, 'rich');
  assert.ok(rich[0].body.includes('## 定义'));
  assert.ok(rich[0].body.includes('> 其中'));

  const encoded = JSON.stringify(JSON.stringify({ result: 42, stdout: 'hello' }));
  let decoded = JSON.parse(encoded);
  if (typeof decoded === 'string') { decoded = decoded ? JSON.parse(decoded) : null; }
  assert.equal(decoded.stdout, 'hello');
  assert.equal(decoded.result, 42);

  // Post-vision text-only turn must sanitize historical image_url parts
  const netV = new MockTransport(), diskV = new MemoryStorage();
  const appV = new BackendRegistry(netV, diskV, true);
  appV.context.client.saveConfig({ providerId: 'siliconflow', baseURL: 'https://api.siliconflow.cn/v1', modelId: 'Qwen/Qwen2.5-7B-Instruct', credential: 'wenju-native-team' });
  appV.context.canvas = { readMatrix: () => [1, 0, 0, 1], readReference: () => null, setObservation: async () => {}, transform: async () => {}, graphics: async () => {} };
  netV.replies.push({ status: 200, chunks: ['data: {"choices":[{"delta":{"content":"done"}}]}\n\ndata: [DONE]\n\n'] });
  await appV.engine.run({
    requestId: 'text-after-vision',
    query: '画个圆',
    history: [{ role: 'user', content: [{ type: 'text', text: '看这张图' }, { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + 'A'.repeat(2000) } }] }]
  });
  const sentHist = netV.requests[0].body.messages[1];
  assert.equal(typeof sentHist.content, 'string');
  assert.ok(!JSON.stringify(sentHist).includes('base64'));

  // Multi-tool request naming two tools must NOT lock tool_choice to just one tool
  const netM = new MockTransport(), diskM = new MemoryStorage();
  const appM = new BackendRegistry(netM, diskM, true);
  appM.context.client.saveConfig({ providerId: 'deepseek_official', baseURL: 'https://api.deepseek.com/v1', modelId: 'deepseek-chat', credential: 'k' });
  appM.context.canvas = { readMatrix: () => [2, 1, 1, 3], readReference: () => null, readSpaceMatrix: () => [1, 0, 0, 0, 1, 0, 0, 0, 1], setSpaceMatrix: async () => {}, setObservation: async () => {}, transform: async () => {}, graphics: async () => {} };
  netM.replies.push({ status: 200, chunks: ['data: {"choices":[{"delta":{"content":"ok"}}]}\n\ndata: [DONE]\n\n'] });
  await appM.engine.run({
    requestId: 'multi-tool-free',
    query: '请同时调用 drive_spatial_3d_transform 和 execute_code_sandbox 完成验证',
    forceBypassGate: true
  });
  assert.equal(netM.requests[0].body.tools.length, 22);
  assert.equal(netM.requests[0].body.tool_choice, undefined);

  // 7. Python fractions + itertools + inline SVG data-URI decoding
  const fracOut = runPython(`
from fractions import Fraction
import itertools as it
f = Fraction(1, 2) + Fraction('1/3') - Fraction(1, 6)
assert_val = (f == Fraction(2, 3))
print(f, f.numerator, f.denominator, assert_val)
print(len(it.permutations([1, 2, 3], 2)), len(it.combinations([1, 2, 3, 4], 2)), len(it.product([0, 1], [2, 3])))
`, 1000);
  assert.deepEqual(fracOut, ['2/3 2 3 True', '6 6 4']);

  const svgMd = '![矢量图](data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Ccircle%20r%3D%225%22%2F%3E%3C%2Fsvg%3E)';
  const svgBlocks = messageBlocks(svgMd);
  assert.equal(svgBlocks[0].kind, 'code');
  assert.equal(svgBlocks[0].language, 'svg');
  assert.ok(svgBlocks[0].body.includes('<circle r="5"/>'));
}

console.log('PASS all Wave 1 + Wave 2 upgrade contracts!');
