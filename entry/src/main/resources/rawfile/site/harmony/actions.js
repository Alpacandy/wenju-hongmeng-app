document.addEventListener('click', e => {
  const target=e.target.closest('[data-action],[data-project],[data-retry],[data-preview]');
  if(!target)return;
  if(target.dataset.action==='focus')window.focusCanvasArtifact();
  if(target.dataset.action==='clear')window.clearCanvasArtifact();
  if(target.dataset.project)window.projectImageToCanvas(target.dataset.url||target.src,target.dataset.title||target.alt,{mode:target.dataset.project==='overlay'?'overlay':'artifact'});
  if(target.dataset.retry)window.submitQueryToAgent(target.dataset.retry);
  if(target.dataset.preview){
    e.preventDefault();
    if(!/^(https:\/\/|data:image\/(?:png|jpeg|gif|webp);base64,)/i.test(target.dataset.preview))return;
    const d=document.createElement('dialog'),img=new Image(),close=document.createElement('button');
    d.style.cssText='border:0;border-radius:12px;padding:16px;max-width:90vw;background:#fff';
    img.src=target.dataset.preview;img.style.cssText='display:block;max-width:80vw;max-height:75vh';
    close.textContent='关闭';close.onclick=()=>d.close();d.append(img,close);document.body.append(d);
    d.onclose=()=>d.remove();d.showModal();
  }
});
