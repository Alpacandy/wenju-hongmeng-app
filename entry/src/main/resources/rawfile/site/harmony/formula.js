function showFormula(text) {
  const main=document.querySelector('main');
  main.replaceChildren();
  const codeBlock=/`{3}([^\n`]*)\r?\n([\s\S]*?)`{3}/g;
  let start=0;
  for(const match of text.matchAll(codeBlock)){
    main.append(document.createTextNode(text.slice(start,match.index)));
    const language=match[1].trim().toLowerCase(),source=match[2];
    const code=document.createElement('pre');
    code.textContent=source;main.append(code);
    if(['html','svg','js','javascript'].includes(language)){
      const button=document.createElement('button'),output=document.createElement('div');
      button.textContent='预览代码';
      button.onclick=async()=>{
        output.replaceChildren();
        try{
          if(language==='js'||language==='javascript'){
            const r=await executeIsolated(source,4000);
            output.textContent=[r.stdout,r.result==null?'':JSON.stringify(r.result)].filter(Boolean).join('\n')||'执行完成';
          }else{
            const frame=document.createElement('iframe');output.append(frame);
            await isolatedDocument(frame,{kind:'preview',html:source});
          }
        }catch(err){output.textContent=err.message;}
      };
      main.append(button,output);
    }
    start=match.index+match[0].length;
  }
  main.append(document.createTextNode(text.slice(start)));
  renderMathInElement(main,{throwOnError:false,trust:false,delimiters:[
    {left:'$$',right:'$$',display:true},{left:'\\[',right:'\\]',display:true},
    {left:'\\(',right:'\\)',display:false},{left:'$',right:'$',display:false}
  ]});
}
