import {localizedMessage} from './ToolPresentation.ts';
export interface MessageBlock {kind:string;body:string;language:string;}
// Protocol fragments are not tool results. Older saved replies can contain literal DeepSeek markup.
export function visibleAnswer(text:string):string {
  return text.replace(/<\s*[|｜]+\s*DSML\s*[|｜]+\s*(?:tool_calls|function_calls|calls)\b[^>]*>[\s\S]*?(?:<\/\s*[|｜]+\s*DSML\s*[|｜]+\s*(?:tool_calls|function_calls|calls)\s*>|$)/gi,'').replace(/<\/?\s*[|｜]+\s*DSML\s*[|｜]+[\s\S]*$/i,'').trimEnd();
}
function splitBlocks(text:string):string[]{
  const out:string[]=[];
  let prose='';
  const flush=()=>{if(prose){out.push(prose);prose='';}};
  const pattern=/(\x60\x60\x60[^\n]*\n[\s\S]*?(?:\x60\x60\x60|(?![\s\S]))|\x60[^\x60\n]+\x60|^[ \t]*(?:<!doctype\s+html\b[^>]*>\s*)?<html\b[^>]*>[\s\S]*?(?:<\/html\s*>|(?![\s\S]))|(?:<!doctype\s+html\b[^>]*>\s*)?<html\b[^>]*>[\s\S]*?<\/html\s*>|^[ \t]*<svg\b[^>]*>(?=[\s\S]*?(?:<\/svg\s*>|<(?:path|circle|rect|ellipse|polygon|polyline|line|g|defs|title|text|style)\b))[\s\S]*?(?:<\/svg\s*>|(?![\s\S]))|<svg\b[^>]*>[\s\S]*?<\/svg\s*>)/gim;
  let last=0, m:RegExpExecArray|null;
  while((m=pattern.exec(text))!==null){
    if(m.index>last){prose+=text.slice(last,m.index);}
    const tok=m[0];
    if(tok.startsWith('\x60') && !tok.startsWith('\x60\x60\x60')){prose+=tok;}
    else{flush();out.push(tok);}
    last=pattern.lastIndex;
  }
  if(last<text.length){prose+=text.slice(last);}
  flush();
  return out;
}
interface MathPiece {math:boolean;body:string;}
function splitMath(part:string):MathPiece[]{
  const out:MathPiece[]=[];
  let prose='', i=0;
  const flush=()=>{const v=prose.trim();if(v){out.push({math:false,body:v});}prose='';};
  const envRe=/^\\begin\{(p?matrix|bmatrix|vmatrix|matrix|smallmatrix|align\*?|equation\*?|cases)\}/;
  while(i<part.length){
    if(part[i]==='\x60'){
      const end=part.indexOf('\x60',i+1);
      if(end>i){prose+=part.slice(i,end+1);i=end+1;continue;}
    }
    if(part.startsWith('$$',i)){
      const end=part.indexOf('$$',i+2);
      if(end>=0){flush();out.push({math:true,body:part.slice(i+2,end).trim()});i=end+2;continue;}
    }
    if(part.startsWith('\\[',i)){
      const end=part.indexOf('\\]',i+2);
      if(end>=0){flush();out.push({math:true,body:part.slice(i+2,end).trim()});i=end+2;continue;}
    }
    if(part[i]==='$' && (i===0 || part[i-1]!=='\\')){
      let j=i+1, end=-1;
      while(j<part.length){
        if(part[j]==='\\' && j+1<part.length){j+=2;continue;}
        if(part.startsWith('$$',j)){break;}
        if(part[j]==='$'){end=j;break;}
        j++;
      }
      if(end>i+1){
        const inner=part.slice(i+1,end);
        if(/\\begin\{|\n/.test(inner)){
          flush();out.push({math:true,body:inner.trim()});i=end+1;continue;
        }
        prose+=part.slice(i,end+1);i=end+1;continue;
      }
    }
    if(part[i]==='\\'){
      const em=envRe.exec(part.slice(i));
      if(em){
        const close='\\end{'+em[1]+'}';
        const end=part.indexOf(close,i+em[0].length);
        if(end>=0){flush();out.push({math:true,body:part.slice(i,end+close.length)});i=end+close.length;continue;}
      }
    }
    prose+=part[i];i++;
  }
  flush();
  return out;
}
export function messageBlocks(text:string):MessageBlock[]{
  const blocks:MessageBlock[]=[];
  const parts=splitBlocks(text);
  for(const raw of parts){
    const part=raw.trimStart();
    if(!part.trim()){continue;}
    if(/^<(?:svg\b|html\b|!doctype\s+html)/i.test(part)){blocks.push({kind:'code',language:/^<svg\b/i.test(part) ? 'svg' : 'html',body:part.trim()});continue;}
    if(part.startsWith('\x60\x60\x60')){
      const nl=part.indexOf('\n');
      const body=nl>=0 ? part.slice(nl+1).replace(/\x60\x60\x60$/,'').trimEnd() : '';
      let lang=nl>=0 ? part.slice(3,nl).trim().toLowerCase().split(/\s+/)[0] : '';
      if(!lang || lang==='xml' || lang==='html5'){
        if(/^\s*<svg\b/i.test(body)){lang='svg';}else if(/^\s*<(?:!doctype|html|div|canvas|style|h1|section)\b/i.test(body)){lang='html';}
      }
      blocks.push({kind:'code',language:lang,body:body});
      continue;
    }
    const normalized=part.replace(/\\\(([\s\S]*?)\\\)/g,(_match:string,inner:string):string=>{
      const clean=inner.trim();
      return /\\begin\{|\\\\/.test(clean) ? '$$'+clean+'$$' : '$'+clean.replace(/\s*\n+\s*/g,' ')+'$';
    });
    for(const token of splitMath(normalized)){
      if(token.math){blocks.push({kind:'math',body:token.body,language:''});continue;}
      for(const line of token.body.split(/\n+/)){
        let body=line.trim();
        if(!body){continue;}
        const svgData=/^!\[([^\]]*)\]\((data:image\/svg\+xml[^)\n]+)\)$/.exec(body);
        if(svgData){
          const rawUri=svgData[2], comma=rawUri.indexOf(',');
          if(comma>=0 && !/;base64/i.test(rawUri.slice(0,comma))){
            let decoded='';
            try{decoded=decodeURIComponent(rawUri.slice(comma+1));}catch{decoded='';}
            if(/<svg\b/i.test(decoded)){blocks.push({kind:'code',language:'svg',body:decoded.trim()});continue;}
          }
        }
        const img=/^!\[([^\]]*)\]\((https?:\/\/[^)\n]+)\)$/.exec(body);
        if(img){const cleanUrl=img[2].replace(/\s+/g,'');if(cleanUrl){blocks.push({kind:'image',body:cleanUrl,language:img[1].trim() || '生成图像'});continue;}}
        let kind='text';
        if(/^#{1,6}\s/.test(body)){kind='heading';body=body.replace(/^#+\s+/,'');}
        else if(/^[-*]\s/.test(body)){body='• '+body.slice(2);}
        else if(/^>\s?/.test(body)){kind='quote';body=body.replace(/^>\s?/,'');}
        else if(/^\|.*\|$/.test(body)){kind='table';}
        if(kind==='heading' && /\$[^$]+\$/.test(body)){kind='heading_math';}
        else if(kind==='quote' && /\$[^$]+\$/.test(body)){kind='quote_math';}
        else if(kind!=='table' && /\$[^$]+\$/.test(body)){kind='mixed';}
        blocks.push({kind:kind,body:body,language:''});
      }
    }
  }
  return blocks;
}

export function runnable(lang:string):boolean {return ['html','svg','js','javascript','py','python','canvas'].includes(lang);}
export function artifactTitle(code:string,lang:string):string {
  const match=/<title(?:\s[^>]*)?>([^<]+)<\/title>/i.exec(code);
  return match ? match[1].trim().slice(0,80) : (lang==='svg' ? '矢量插画' : lang==='html' ? '交互页面' : lang.toUpperCase()+' 实验');
}
export interface InlinePart {kind:string; text:string; url:string;}
export function inlineParts(line:string):InlinePart[] {
  const parts:InlinePart[]=[], pattern=/(\x60[^\x60]+\x60|\*\*[^*]+\*\*|__[^_]+__|\*[^*]+\*|_[^_\s][^_]*_|!?\[[^\]]*\]\(https?:\/\/[^)\n]+\))/g;
  let start=0,match:RegExpExecArray|null;
  while((match=pattern.exec(line))!==null){
    if(match.index>start){parts.push({kind:'text',text:line.slice(start,match.index),url:''});}
    const token=match[0],link=/^(!?)\[([^\]]*)\]\(([^)]+)\)$/.exec(token);
    if(link){parts.push({kind:'link',text:(link[1] ? (link[2].trim() || '查看生成图像') : link[2]),url:link[3].replace(/\s+/g,'')});}
    else{
      const bold=token.startsWith('**') || token.startsWith('__'),edge=bold ? 2 : 1;
      parts.push({kind:bold ? 'bold' : token.charCodeAt(0)===96 ? 'code' : 'italic',text:token.slice(edge,-edge),url:''});
    }
    start=pattern.lastIndex;
  }
  if(start<line.length){parts.push({kind:'text',text:line.slice(start),url:''});}
  return parts;
}
export function renderBlocks(text:string):MessageBlock[]{
  const raw=messageBlocks(text), out:MessageBlock[]=[];
  let run:MessageBlock[]=[];
  const flush=()=>{
    if(!run.length){return;}
    const hasMath=run.some((b:MessageBlock)=>b.kind==='math' || b.kind==='mixed' || b.kind==='heading_math' || b.kind==='quote_math');
    if(!hasMath){out.push(...run);}
    else{
      const body=run.map((b:MessageBlock)=>(b.kind==='heading' || b.kind==='heading_math') ? '## '+b.body : (b.kind==='quote' || b.kind==='quote_math') ? '> '+b.body : b.kind==='math' ? '$$\n'+b.body+'\n$$' : b.body).join('\n\n');
      out.push({kind:'rich',body:body,language:''});
    }
    run=[];
  };
  for(const b of raw){
    if(b.kind!=='code' && b.kind!=='image'){b.body=localizedMessage(b.body);}
    if(b.kind==='table'){flush();const previous=out[out.length-1];if(previous?.kind==='table'){previous.body+='\n'+b.body;}else{out.push(b);}}
    else if(b.kind==='code' || b.kind==='image'){flush();out.push(b);}
    else{run.push(b);}
  }
  flush();
  return out;
}
