const isolatedPage = document.currentScript.src ? new URL('isolated.html',document.currentScript.src).href :
  new URL('harmony/isolated.html',document.baseURI).href;
function isolatedDocument(frame, message) {
  return new Promise((resolve, reject) => {
    const channel = new MessageChannel();
    const close = () => { clearTimeout(timer); channel.port1.close(); };
    const timer = setTimeout(() => { close(); reject(new Error('代码视窗未响应')); },(message.timeout || 4000) + 2500);
    frame.onload = () => {
      frame.onload = null;
      frame.contentWindow.postMessage(message,'*',[channel.port2]);
      if (message.kind === 'preview') { close(); resolve(); }
    };
    channel.port1.onmessage = e => { close(); resolve(e.data); };
    frame.removeAttribute('srcdoc');
    frame.setAttribute('sandbox','allow-scripts');
    frame.src = isolatedPage;
  });
}

async function executeIsolated(code, timeoutMs) {
  const frame = document.createElement('iframe');
  frame.hidden = true;
  document.body.append(frame);
  try {
    const output = await isolatedDocument(frame,{kind:'execute',code,timeout:Math.max(100,Math.min(timeoutMs,15000))});
    if (output.error) throw new Error(output.error);
    return output;
  } finally { frame.remove(); }
}

// Parse only arithmetic; never evaluate model-supplied text in the host document.
function compileCurve(source) {
  const parts = String(source).match(/(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?|(?:Math\.)?[a-zA-Z]+|\*\*|[()+*/^,-]|\S/g) || [];
  if (parts.length > 150) throw Error('函数表达式过长');
  let i=0;
  const allowed = ['sin','cos','tan','asin','acos','atan','abs','sqrt','exp','log','pow','min','max','floor','ceil','round'];
  function atom() {
    const t=parts[i++];
    if (t === '-') { const v=expr(3); return x=>-v(x); }
    if (t === '+') return expr(3);
    if (t === '(') { const v=expr(0); if(parts[i++]!==')') throw Error('括号不匹配'); return v; }
    if (t === 'x') return x=>x;
    if (t === 'Math.PI') return ()=>Math.PI;
    if (t === 'Math.E') return ()=>Math.E;
    if (t && Number.isFinite(Number(t))) return ()=>Number(t);
    const fn = (t||'').replace(/^Math\./,'');
    if (!allowed.includes(fn) || parts[i++]!=='(') throw Error('无效的函数表达式');
    const args=[expr(0)];
    while(parts[i]===','){i++; args.push(expr(0));}
    if(parts[i++]!==')') throw Error('括号不匹配');
    return x=>Math[fn](...args.map(a=>a(x)));
  }
  const ops = new Map([['+',1],['-',1],['*',2],['/',2],['^',3],['**',3]]);
  function expr(min) {
    let result=atom();
    while (ops.has(parts[i]) && ops.get(parts[i])>=min) {
      const op=parts[i++], p=ops.get(op), left=result, right=expr(p+(p===3?0:1));
      result=x=>op==='+'?left(x)+right(x):op==='-'?left(x)-right(x):op==='*'?left(x)*right(x):op==='/'?left(x)/right(x):left(x)**right(x);
    }
    return result;
  }
  const result=expr(0);
  if(i!==parts.length) throw Error('表达式有未识别的字符');
  return result;
}
