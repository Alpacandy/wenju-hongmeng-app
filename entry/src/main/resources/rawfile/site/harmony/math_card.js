'use strict';
function inline(el,source){
  const parts=source.split(/(\x60[^\x60]+\x60|\*\*[^*]+\*\*|__[^_]+__|\*[^*]+\*|_[^_]+_|\$[^$]+\$)/g);
  for(const part of parts){
    const size=/^(\*\*|__)/.test(part)?2:1;
    const tag=size===2?'strong':part.startsWith('*')||part.startsWith('_')?'em':part.charCodeAt(0)===96?'code':'';
    if(!tag){el.append(document.createTextNode(part));continue;}
    const span=document.createElement(tag);span.textContent=part.slice(size,-size);el.append(span);
  }
}
function renderCard(latex, bgHex, textHex, fontSizePx, displayMode, mixed) {
  const root = document.querySelector('main');
  document.body.style.backgroundColor = bgHex;
  document.body.style.color = textHex;
  document.body.style.fontSize = fontSizePx + 'px';
  root.className = mixed ? 'mixed' : '';
  if (mixed) {
    document.body.style.display = 'block';
    document.body.style.padding = '2px 2px';
    root.replaceChildren();
    const parts = String(latex || '').split(/(\$\$[\s\S]*?\$\$)/g);
    for (const part of parts) {
      const trimmed = part.trim();
      if (!trimmed) { continue; }
      if (trimmed.startsWith('$$') && trimmed.endsWith('$$')) {
        const box = document.createElement('div');
        box.className = 'm-math';
        const inner = trimmed.slice(2, -2).trim();
        try { katex.render(inner, box, { displayMode: true, throwOnError: false, trust: false }); }
        catch (_) { box.textContent = inner; }
        root.appendChild(box);
      } else {
        for (const line of trimmed.split(/\n+/)) {
          const s = line.trim();
          if (!s) { continue; }
          const el = document.createElement(/^#{1,6}\s/.test(s) ? 'h3' : 'div');
          if (el.tagName === 'DIV') { el.className = 'm-line'; }
          inline(el, el.tagName === 'H3' ? s.replace(/^#+\s+/, '') : s);
          try {
            renderMathInElement(el, {
              delimiters: [{ left: '$', right: '$', display: false }],
              throwOnError: false,
              trust: false
            });
          } catch (_) {}
          root.appendChild(el);
        }
      }
    }
    return Math.ceil(Math.max(root.getBoundingClientRect().height, root.scrollHeight) + 14);
  }
  document.body.style.display = 'grid';
  document.body.style.padding = '4px 8px';
  try { katex.render(latex, root, { displayMode, throwOnError: true, trust: false }); }
  catch (_) { root.textContent = latex; }
  return Math.ceil(Math.max(root.getBoundingClientRect().height, root.scrollHeight) + 14);
}
function measureCardHeight() {
  const root = document.querySelector('main');
  return root ? Math.ceil(Math.max(root.getBoundingClientRect().height, root.scrollHeight) + 14) : 0;
}
