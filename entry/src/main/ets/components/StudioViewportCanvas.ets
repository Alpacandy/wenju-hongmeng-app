import {pointer} from '@kit.InputKit';
import {image} from '@kit.ImageKit';
import {AppState,appState} from '../store/AppState';
import {CanvasFrames} from './CanvasFrames';
import {Theme} from './Theme';
import {analyze,compact,displayNumber,spectrum} from '../model/Matrix';
import {Graphic} from '../model/Types';
import {determinant3,transform3,appendInkPoint,boardCoordinate,circleImage,clamp,placeLabel,attachmentBytes,labelAnchor} from '../model/StudioGeometry';
import {imageBytes} from '../model/Files';

function vector(p:number[],digits:number=1):string {
  return p.map((v:number)=>v!==0 && Number(v.toFixed(digits))===0 ? compact(v) : v.toFixed(digits)).join(', ');
}
@ComponentV2
export struct StudioViewportCanvas {
  @Local app:AppState=appState();
  private c:CanvasRenderingContext2D=new CanvasRenderingContext2D(new RenderingContextSettings(true));
  private ready:boolean=false;
  private handle:number=-1;
  private lastPickedHandle:number=-1;
  private start:number[]=[];
  private occupied:number[][]=[];
  private badgeWidth:number=240;
  private badgeHeight:number=48;
  private controlsHeight:number=54;
  private referenceCapture:boolean=false;
  private stroke:number[][]=[];
  private hoverHandle:number=-1;
  @Local inspection:string='';
  @Local compactTools:boolean=false;
  private orbit:CanvasFrames=new CanvasFrames();
  private alignStart:number[]=[];
  private pinch:number=1;
  private cache:Map<string,image.PixelMap>=new Map();
  private loading:Set<string>=new Set();
  private active:boolean=true;
  @Monitor('app.activeSessionId') switchExperiment():void {
    this.orbit.stop();this.stroke=[];this.handle=-1;this.hoverHandle=-1;this.lastPickedHandle=-1;
    this.start=[];this.alignStart=[];this.inspection='';this.draw();
  }
  aboutToDisappear():void {this.active=false;this.orbit.stop();this.cache.forEach((pm:image.PixelMap)=>pm.release());this.cache.clear();}
  @Monitor('app.alignment','app.spaceMatrix','app.matrix','app.reference','app.probeX','app.showProbe','app.panX','app.panY','app.rotX','app.rotY','app.studioZoom','app.dimensionMode','app.customGraphics','app.stageMode','app.overlayOpacity','app.activeArtifactIndex','app.showBasisInOverlay','app.highlight','app.showSpectrum','app.ink','app.inkMode','app.artifacts')
  changed():void{this.draw();}
  unit():number{return this.app.studioZoom*clamp(Math.min(this.c.width,this.c.height)*.19,62,110);}
  ox():number{return this.c.width*.39+this.app.panX;}
  oy():number{return this.c.height*.61+this.app.panY;}
  pt(x:number,y:number):number[]{return [this.ox()+x*this.unit(),this.oy()-y*this.unit()];}
  line(a:number[],b:number[],color:string,width:number=1):void{
    const c=this.c;c.beginPath();c.strokeStyle=color;c.lineWidth=width;c.moveTo(a[0],a[1]);c.lineTo(b[0],b[1]);c.stroke();
  }
  path(points:number[][]):void {
    const c=this.c;c.beginPath();c.moveTo(points[0][0],points[0][1]);
    for(let i=1;i<points.length;i++){c.lineTo(points[i][0],points[i][1]);}c.closePath();
  }
  label(text:string,p:number[],color:string):void{
    if(!text || this.referenceCapture){return;}
    this.c.font='bold '+this.getUIContext().vp2px(12)+'px sans-serif';
    const width=this.c.measureText(text).width;
    const location=placeLabel(p,width,this.c.width,this.c.height,this.occupied);
    if(!location.length){return;}
    this.c.strokeStyle=Theme.canvas;this.c.lineWidth=3;this.c.strokeText(text,location[0],location[1]);
    this.c.fillStyle=color;this.c.fillText(text,location[0],location[1]);
  }
  reserveHudZones():void{
    const w=this.c.width,h=this.c.height;
    const badgeWidth=this.badgeWidth+18,badgeHeight=this.badgeHeight+18;
    const toolbarHeight=this.controlsHeight+6;
    for(let y=10;y<=badgeHeight;y+=16){this.occupied.push([w-badgeWidth,y,badgeWidth]);}
    for(let y=h-toolbarHeight;y<=h+10;y+=16){this.occupied.push([0,y,w]);}
  }
  arrow(p:number[],color:string,label:string,dy:number=-10,handle:number=-2):void{
    const o=this.pt(0,0),c=this.c;
    if(Math.hypot(p[0]-o[0],p[1]-o[1])<.01 && handle<0){this.label(label,o,color);return;}
    this.line(o,p,color,2.6);const angle=Math.atan2(p[1]-o[1],p[0]-o[0]);
    this.path([p,[p[0]-12*Math.cos(angle-.43),p[1]-12*Math.sin(angle-.43)],[p[0]-12*Math.cos(angle+.43),p[1]-12*Math.sin(angle+.43)]]);
    c.fillStyle=color;c.fill();
    if(handle>=0){
      const active=handle===this.hoverHandle || handle===this.handle;
      c.beginPath();c.arc(p[0],p[1],active ? 8 : 5.5,0,Math.PI*2);
      c.shadowColor=color;c.shadowBlur=active ? 14 : 5;c.fillStyle=Theme.canvas;c.fill();
      c.shadowBlur=0;c.lineWidth=active ? 3 : 2;c.strokeStyle=color;c.stroke();
    }
    this.label(label,[p[0]+8,p[1]+dy],color);
  }
  spaceLine(axis:number[],color:string,name:string,pos:number):void {
    const len=Math.hypot(axis[0],axis[1]);if(!len){return;}
    const x=axis[0]/len,y=axis[1]/len;
    const reach=(this.c.width+this.c.height+Math.abs(this.app.panX)+Math.abs(this.app.panY))/this.unit();
    this.c.shadowColor=color;this.c.shadowBlur=12;
    this.line(this.pt(-reach*x,-reach*y),this.pt(reach*x,reach*y),color,2);this.c.shadowBlur=0;
    const p=this.pt(x*pos,y*pos);
    this.label(name+' = Span{['+vector([x,y],2)+']ᵀ}',[p[0]+6,p[1]-10],color);
  }
  grid():void {
    const c=this.c,m=this.app.matrix,u=this.unit(),ox=this.ox(),oy=this.oy();
    c.setLineDash([2,5]);
    for(let i=Math.ceil(-ox/u);i<=(c.width-ox)/u;i++){const x=ox+i*u;this.line([x,0],[x,c.height],i%5===0 ? '#24ffffff' : '#10ffffff');}
    for(let i=Math.ceil((oy-c.height)/u);i<=oy/u;i++){const y=oy-i*u;this.line([0,y],[c.width,y],i%5===0 ? '#24ffffff' : '#10ffffff');}
    c.setLineDash([]);
    c.font=this.getUIContext().vp2px(10)+'px sans-serif';c.fillStyle='#a0b4c9';
    for(let i=Math.ceil(-ox/u);i<=(c.width-ox)/u;i++){
      const x=ox+i*u;this.line([x,oy-3],[x,oy+3],'#849ab1');
      c.fillText(String(i),x+4,oy+15);
    }
    for(let i=Math.ceil((oy-c.height)/u);i<=oy/u;i++){
      if(i===0){continue;}const y=oy-i*u;this.line([ox-3,y],[ox+3,y],'#849ab1');c.fillText(String(i),ox+6,y-4);
    }
    const reach=14;
    if(Math.abs(m[0]*m[3]-m[1]*m[2])>=.0001){
      for(let i=-reach;i<=reach;i++){
        this.line(this.pt(i*m[0]-reach*m[1],i*m[2]-reach*m[3]),this.pt(i*m[0]+reach*m[1],i*m[2]+reach*m[3]),'#4038bdf8');
        this.line(this.pt(-reach*m[0]+i*m[1],-reach*m[2]+i*m[3]),this.pt(reach*m[0]+i*m[1],reach*m[2]+i*m[3]),'#4038bdf8');
      }
    }
    this.line([0,oy],[c.width,oy],'#6062bddd',1.3);this.line([ox,0],[ox,c.height],'#6062bddd',1.3);
  }
  plane():void{
    const c=this.c,m=this.app.matrix,f=analyze(m);
    if(f.rank===0){this.label('Null(A) = ℝ²    Col(A) = {0}',this.pt(-1,1),Theme.pink);return;}
    if(f.rank===1){
      const col=f.colBasis[0], row=f.nullBasis[0];
      this.spaceLine(col,Theme.cyan,'Col(A)',2.4);this.spaceLine(row,Theme.pink,'Null(A)',2.1);
      this.arrow(this.pt(row[0],row[1]),Theme.pink,'');return;
    }
    const p=[this.pt(0,0),this.pt(m[0],m[2]),this.pt(m[0]+m[1],m[2]+m[3]),this.pt(m[1],m[3])];
    const gradient=c.createLinearGradient(p[0][0],p[0][1],p[2][0],p[2][1]);
    gradient.addColorStop(0,f.det<0 ? '#88ff795e' : '#8737bcd9');gradient.addColorStop(1,f.det<0 ? '#61ffa65b' : '#583c92c8');
    this.path(p);c.fillStyle=gradient;c.fill();c.save();c.clip();
    for(let k=-c.height;k<c.width;k+=12){this.line([k,0],[k+c.height,c.height],'#30ffffff');}
    c.restore();
    const center=this.pt((m[0]+m[1])/2,(m[2]+m[3])/2);
    if (Math.abs(f.det)*this.unit()*this.unit() > 300) {
      this.label('|det(A)| = '+displayNumber(Math.abs(f.det)),[center[0]-38,center[1]+5],'#edf7ff');
    }
  }
  async load(url:string):Promise<void>{
    this.loading.add(url);
    try{
      const bytes=await imageBytes(url),source=image.createImageSource(bytes.buffer as ArrayBuffer);
      try{
        const pm=await source.createPixelMap();
        if(this.active){this.cache.set(url,pm);this.draw();}else{await pm.release();}
      }finally{await source.release();}
    }catch(err){if(this.active){this.app.notice=(err as Error).message;}}
    finally{this.loading.delete(url);}
  }
  picture(url:string,x:number,y:number,w:number,h:number,opacity:number):void{
    if(!url){return;}
    const pm=this.cache.get(url);
    if(!pm){if(!this.loading.has(url)){this.load(url);}return;}
    const p=this.pt(x-w/2,y+h/2);
    let iw=w*this.unit(),ih=h*this.unit(),dx=p[0],dy=p[1];
    if(this.app.stageMode==='overlay'){
      const info=pm.getImageInfoSync(),scale=Math.min(iw/info.size.width,ih/info.size.height);
      dx+=(iw-info.size.width*scale)/2;dy+=(ih-info.size.height*scale)/2;iw=info.size.width*scale;ih=info.size.height*scale;
    }
    this.c.globalAlpha=opacity;this.c.drawImage(pm,dx,dy,iw,ih);this.c.globalAlpha=1;
    if(this.app.stageMode==='overlay'){
      this.c.save();this.c.strokeStyle='#75d8eb';this.c.lineWidth=1.5;this.c.strokeRect(dx,dy,iw,ih);this.c.restore();
    }
  }
  custom(shape:Graphic,space:boolean):void{
    const c=this.c, points=shape.vertices ?? [],x=shape.centerX ?? 0,y=shape.centerY ?? 0;
    const stroke=shape.strokeColor ?? Theme.ice,fill=shape.fillColor ?? '#5538bdf8';
    if(shape.type==='image' && shape.url){this.picture(shape.url,x,y,shape.width ?? 3,shape.height ?? 3,1);return;}
    c.strokeStyle=stroke;c.fillStyle=fill;c.lineWidth=2;
    if(shape.type==='circle'){
      const p=this.pt(x,y);c.beginPath();c.arc(p[0],p[1],(shape.radius ?? 1)*this.unit(),0,2*Math.PI);c.fill();c.stroke();
    }else if(shape.type==='function_curve'){
      let prev:number[]=[];let prevY:number|undefined=undefined;
      for(const v of points){
        if(!Number.isFinite(v[0]) || !Number.isFinite(v[1]) || v[1]===null || (prevY!==undefined && Math.abs(v[1]-prevY)>40)){
          prev=[];prevY=Number.isFinite(v[1]) ? v[1] : undefined;continue;
        }
        const next=space ? this.project(v[0],v[1],v[2] ?? 0) : this.pt(v[0],v[1]);
        if(prev.length){this.line(prev,next,stroke,2);}
        prev=next;prevY=v[1];
      }
    }else if(points.length>=3){
      this.path(points.map((v:number[])=>space ? this.project(v[0],v[1],v[2] ?? 0) : this.pt(v[0],v[1])));c.fill();c.stroke();
    }
  }
  customLabels(space:boolean):void{
    for(const shape of this.app.customGraphics){
      if(!shape.label){continue;}
      const p=labelAnchor(shape);
      this.label(shape.label,space ? this.project(p[0],p[1],p[2]) : this.pt(p[0],p[1]),'#e4edf6');
    }
  }
  project(x:number,y:number,z:number):number[]{
    const a=this.app.rotY,b=this.app.rotX,rx=x*Math.cos(a)+z*Math.sin(a),rz=-x*Math.sin(a)+z*Math.cos(a);
    const ry=y*Math.cos(b)-rz*Math.sin(b),depth=y*Math.sin(b)+rz*Math.cos(b),f=5.5/Math.max(1,5.5+.32*depth);
    return this.pt(rx*f,ry*f);
  }
  space():void{
    const c=this.c,m=this.app.spatialMatrix(),det3=determinant3(m);
    for(let i=-4;i<=4;i++){this.line(this.project(i,0,-4),this.project(i,0,4),'#354b62');this.line(this.project(-4,0,i),this.project(4,0,i),'#354b62');}
    this.line(this.project(-4,0,0),this.project(4,0,0),'#ed7474',1.8);this.line(this.project(0,-4,0),this.project(0,4,0),'#53b98f',1.8);
    this.line(this.project(0,0,-4),this.project(0,0,4),'#708ef5',1.8);
    const refPts:number[][]=[];
    for(let i=0;i<8;i++){refPts.push(this.project(i&1,(i>>1)&1,(i>>2)&1));}
    const edgePairs=[[0,1],[1,3],[3,2],[2,0],[4,5],[5,7],[7,6],[6,4],[0,4],[1,5],[2,6],[3,7]];
    c.save();c.setLineDash([4,4]);
    for(const e of edgePairs){this.line(refPts[e[0]],refPts[e[1]],'#60809c',1);}
    c.setLineDash([]);c.restore();
    const pts:number[][]=[],depths:number[]=[];
    for(let i=0;i<8;i++){
      const x=i&1,y=(i>>1)&1,z=(i>>2)&1;
      const point=transform3(m,x,y,z),u=point[0],v=point[1],w=point[2];
      pts.push(this.project(u,v,w));
      depths.push(v*Math.sin(this.app.rotX)+(-u*Math.sin(this.app.rotY)+w*Math.cos(this.app.rotY))*Math.cos(this.app.rotX));
    }
    const faces=[[0,1,3,2],[4,5,7,6],[0,4,6,2],[1,5,7,3],[0,1,5,4],[2,3,7,6]];
    const singular=Math.abs(det3)<1e-4;
    const tint=singular
      ? ['#9d174d','#be185d','#db2777','#f43f5e','#e11d48','#fb7185']
      : det3<0
      ? ['#c2410c','#ea580c','#dc2626','#f97316','#d97706','#fb923c']
      : ['#2877d6','#61b6ff','#26b6ad','#5ee2cf','#d99526','#ffc266'];
    const strokeHex=singular ? '#fda4af' : det3<0 ? '#fdba74' : '#87bde8';
    const order=[0,1,2,3,4,5].sort((a:number,b:number)=>faces[b].reduce((v:number,i:number)=>v+depths[i],0)-faces[a].reduce((v:number,i:number)=>v+depths[i],0));
    for(const index of order){
      const face=faces[index];this.path(face.map((i:number)=>pts[i]));
      c.save();c.globalAlpha=singular ? .28 : .46;c.fillStyle=tint[index];c.fill();c.restore();
      c.strokeStyle=strokeHex;c.lineWidth=singular ? 1.5 : 1;c.stroke();
    }
    this.label('X',this.project(2.6,0,0),'#ff9797');this.label('Y',this.project(0,2.6,0),'#84e4b7');this.label('Z',this.project(0,0,2.6),'#adc2ff');
    this.app.customGraphics.forEach((g:Graphic)=>this.custom(g,true));
    this.arrow(pts[1],Theme.amber,'e₁ (X)');this.arrow(pts[2],Theme.cyan,'e₂ (Y)');this.arrow(pts[4],'#a855f7','e₃ (Z)');
    this.customLabels(true);
    const badge=singular ? 'det₃ ≈ 0 · 空间降维坍缩（虚框为原单位立方体）' : det3<0 ? 'det₃ < 0 · 镜像手性反转（虚框为原单位立方体）' : '虚线框：原单位立方体 [0,1]³';
    c.font=this.getUIContext().vp2px(11)+'px sans-serif';
    const bw=c.measureText(badge).width+16;
    c.fillStyle=singular ? '#4c142c' : det3<0 ? '#4a2010' : '#13283d';c.fillRect(12,12,bw,24);
    c.fillStyle=singular ? '#fda4af' : det3<0 ? '#fdba74' : '#a9cce3';c.fillText(badge,20,28);
  }
  draw():void{
    const c=this.c;if(!this.ready || c.width<=0 || c.height<=0){return;}
    this.occupied=[];
    const artifact=this.app.artifacts[this.app.activeArtifactIndex];
    const overlay=this.app.stageMode==='overlay';
    const hasOverlayImage=overlay && !!(artifact?.overlayUrl || artifact?.url);
    c.fillStyle=hasOverlayImage ? '#536b7e' : Theme.canvas;c.fillRect(0,0,c.width,c.height);
    this.reserveHudZones();
    const m=this.app.matrix,p=this.app.probeX;
    if(this.app.dimensionMode==='3D'){this.space();return;}
    this.grid();
    if(overlay && (artifact?.overlayUrl || artifact?.url)){
      const b=artifact.bounds ?? [0,0,4,4];
      const a=this.app.alignment;
      this.picture(artifact.overlayUrl ?? artifact.url,b[0]+a[0],b[1]+a[1],b[2]*a[2],b[3]*a[2],this.app.overlayOpacity);
    }
    if(!overlay || !artifact?.overlayUrl){
      this.app.customGraphics.forEach((g:Graphic)=>this.custom(g,false));
      for(const stroke of this.app.ink){this.curve(stroke,'#ffda81',2.5);}
    }
    this.curve(this.stroke,'#ffda81',2.5);
    if(this.app.stageMode==='overlay' && !this.app.showBasisInOverlay){return;}
    this.plane();
    if(this.app.showSpectrum){this.drawSpectrum();}
    if(this.app.reference.length===4){const r=this.app.reference;this.arrow(this.pt(r[0],r[2]),'#93c5fd','B₁');this.arrow(this.pt(r[1],r[3]),'#fda4af','B₂');}
    this.arrow(this.pt(m[0],m[2]),Theme.amber,'e₁',-10,0);this.arrow(this.pt(m[1],m[3]),Theme.cyan,'e₂',-10,1);
    if(this.app.showProbe){
      const v=[m[0]*p[0]+m[1]*p[1],m[2]*p[0]+m[3]*p[1]],q=this.pt(p[0],p[1]),r=this.pt(v[0],v[1]);
      c.setLineDash([3,4]);this.arrow(q,'#c084fc','x('+vector(p)+')',-10,2);this.line(q,r,'#ac75d2');c.setLineDash([]);
      this.arrow(r,Theme.emerald,'A·x('+vector(v)+')',17);
    }
    if(!overlay || !artifact?.overlayUrl){this.customLabels(false);}
  }
  zoom(value:number,x:number,y:number):void{
    const old=this.unit(),mx=(x-this.ox())/old,my=(y-this.oy())/old;
    const base=old/this.app.studioZoom;
    this.app.studioZoom=clamp(value,28/base,400/base);
    this.app.panX+=mx*(old-this.unit());this.app.panY+=my*(old-this.unit());
  }
  private pickHandle(px:number,py:number):number{
    const m=this.app.matrix;
    const handles=[this.pt(m[0],m[2]),this.pt(m[1],m[3]),this.pt(this.app.probeX[0],this.app.probeX[1])];
    const hits:number[]=[];
    for(let i=0;i<handles.length;i++){
      if((i<2 || this.app.showProbe) && Math.hypot(handles[i][0]-px,handles[i][1]-py)<22){hits.push(i);}
    }
    if(!hits.length){return -1;}
    if(hits.length===1){this.lastPickedHandle=hits[0];return hits[0];}
    let chosen=hits[0];
    if(hits.includes(this.lastPickedHandle)){
      const nextIdx=(hits.indexOf(this.lastPickedHandle)+1)%hits.length;
      chosen=hits[nextIdx];
    }
    this.lastPickedHandle=chosen;
    return chosen;
  }
  dragStart(e:GestureEvent):void{
    const p=e.fingerList[0];if(!p){return;}
    this.orbit.stop();this.alignStart=[];
    if(this.app.stageMode==='overlay' && this.app.activeArtifactIndex>=0){this.alignStart=this.app.alignment.slice();return;}
    this.app.interruptTransform();
    if(this.app.inkMode && this.app.dimensionMode==='2D'){
      this.stroke=[boardCoordinate([p.localX,p.localY],[this.ox(),this.oy()],this.unit())];return;
    }
    const m=this.app.matrix;
    this.start=[this.app.panX,this.app.panY,this.app.rotX,this.app.rotY].concat(m,this.app.probeX);
    this.handle=this.app.stageMode==='overlay' && !this.app.showBasisInOverlay ? -1 : this.pickHandle(p.localX,p.localY);
  }
  drag(e:GestureEvent):void{
    if(this.alignStart.length){const a=this.alignStart;this.app.alignment=[a[0]+e.offsetX/this.unit(),a[1]-e.offsetY/this.unit(),a[2]];return;}
    if(this.stroke.length){
      const p=e.fingerList[0];if(!p){return;}
      const next=boardCoordinate([p.localX,p.localY],[this.ox(),this.oy()],this.unit());
      if(appendInkPoint(this.stroke,next,this.unit())){this.draw();}
      return;
    }
    if(!this.start.length){return;}
    if(this.app.dimensionMode==='3D'){this.app.rotX=clamp(this.start[2]+e.offsetY*.008,-1.5,1.5);this.app.rotY=this.start[3]+e.offsetX*.008;return;}
    const h=this.handle,s=this.start,u=this.unit();
    if(h<0){this.app.panX=s[0]+e.offsetX;this.app.panY=s[1]+e.offsetY;}
    else{
      const x=(h===2 ? s[8] : s[4+h])+e.offsetX/u,y=(h===2 ? s[9] : s[6+h])-e.offsetY/u;
      const point=boardCoordinate(this.pt(x,y),[this.ox(),this.oy()],u,this.app.gridSnap);
      if(h===2){this.app.probeX=point;}else{const m=s.slice(4,8);m[h]=point[0];m[h+2]=point[1];this.app.matrix=m;}
    }
  }
  releaseOrbit(e:GestureEvent):void{
    this.finish();
    if(this.app.dimensionMode!=='3D'){return;}
    let vx=clamp(e.velocityX*.007,-5,5),vy=clamp(e.velocityY*.007,-5,5);
    this.orbit.start((dt:number)=>{
      if(this.app.dimensionMode!=='3D' || Math.hypot(vx,vy)<.02){this.orbit.stop();return;}
      this.app.rotY+=vx*dt;this.app.rotX=clamp(this.app.rotX+vy*dt,-1.5,1.5);
      const decay=Math.exp(-7*dt);vx*=decay;vy*=decay;
    });
  }
  finish():void{
    if(this.alignStart.length){this.app.saveAlignment();this.alignStart=[];return;}
    if(this.stroke.length){this.app.pushInkStroke(this.stroke);this.stroke=[];}
    this.start=[];
    if(this.handle>=0 && this.app.dimensionMode==='2D'){this.app.endDrag(this.handle===2);}this.handle=-1;}
  curve(points:number[][],color:string,width:number):void {
    if(!points.length){return;}const c=this.c,p=this.pt(points[0][0],points[0][1]);
    c.beginPath();c.moveTo(p[0],p[1]);
    for(const v of points){const q=this.pt(v[0],v[1]);c.lineTo(q[0],q[1]);}
    c.lineCap='round';c.lineJoin='round';c.lineWidth=width;c.strokeStyle=color;c.stroke();
  }
  drawSpectrum(showLegend:boolean=true):void {
    const m=this.app.matrix,s=spectrum(m);
    this.curve(circleImage(m),'#7ce4cb',2.4);
    this.c.setLineDash([7,5]);
    for(const u of s.directions){this.line(this.pt(-20*u[0],-20*u[1]),this.pt(20*u[0],20*u[1]),'#ccb7fa',1.6);}
    this.c.setLineDash([]);
    const values=s.values.map(compact).join(', ');
    const legend=s.imaginary ? values+' ± '+compact(s.imaginary)+'i' : values;
    if(showLegend){
      const text='λ = '+legend+(s.allDirections ? '   所有方向' : s.imaginary ? '   无实特征方向' : '');
      this.c.font='bold '+this.getUIContext().vp2px(12)+'px sans-serif';
      const y=this.badgeHeight+23;
      this.c.fillStyle='#19394a';this.c.fillRect(12,y,this.c.measureText(text).width+18,25);
      this.c.fillStyle='#a2f3e5';this.c.fillText(text,21,y+17);
    }
  }
  inspect(x:number,y:number):void {
    if(this.app.dimensionMode!=='2D'){return;}
    const m=this.app.matrix,probe=this.app.probeX;
    const handles=[this.pt(m[0],m[2]),this.pt(m[1],m[3]),this.pt(probe[0],probe[1])];
    const hit=handles.findIndex((p:number[],i:number)=>(i<2 || this.app.showProbe) && Math.hypot(x-p[0],y-p[1])<18);
    this.inspection=(hit>=0 ? ['e₁','e₂','x'][hit]+'  ·  ' : '')+vector(hit>=0 ? (hit===2 ? probe : [m[hit],m[hit+2]]) : boardCoordinate([x,y],[this.ox(),this.oy()],this.unit(),this.app.gridSnap),2);
    if(hit!==this.hoverHandle){this.hoverHandle=hit;this.draw();}
    this.getUIContext().getCursorController().setCursor(this.app.inkMode ? pointer.PointerStyle.CROSS :
      hit>=0 ? pointer.PointerStyle.HAND_POINTING : pointer.PointerStyle.HAND_OPEN);
  }
  async capture(send:boolean):Promise<void> {
    try{
      if(send && this.app.busy){throw new Error('请等待当前推演结束。');}
      const url=this.c.toDataURL('image/jpeg',.88);
      if(!Number.isFinite(attachmentBytes(url))){throw new Error('无法读取画板图像。');}
      if(send){
        if(attachmentBytes(url)>4*1024*1024){throw new Error('快照超过 4 MiB。');}
        await this.app.submit(this.app.draft.trim() || '请根据这张画板快照解释矩阵与标注之间的几何关系。',[url]);
      }else{
        const center=boardCoordinate([this.c.width/2,this.c.height/2],[this.ox(),this.oy()],this.unit());
        const bounds=this.app.dimensionMode==='2D' ? center.concat([this.c.width/this.unit(),this.c.height/this.unit()]) : undefined;
        let overlayUrl:string|undefined=undefined;
        if(bounds && this.app.stageMode==='canvas'){
          this.referenceCapture=true;
          try{
            this.c.fillStyle=Theme.canvas;this.c.fillRect(0,0,this.c.width,this.c.height);
            this.plane();
            this.app.customGraphics.forEach((g:Graphic)=>this.custom(g,false));
            for(const stroke of this.app.ink){this.curve(stroke,'#ffda81',2.5);}
            overlayUrl=this.c.toDataURL('image/jpeg',.88);
          }finally{this.referenceCapture=false;this.draw();}
        }
        this.app.addArtifact(url,'画板快照 · '+new Date().toLocaleTimeString(),'',bounds,overlayUrl);
        this.app.notice='画板快照已保存到画幅。';
      }
    }catch(err){this.app.notice=(err as Error).message;}
  }
  det():number{return this.app.dimensionMode==='3D' ? determinant3(this.app.spatialMatrix()) : analyze(this.app.matrix).det;}
  hudRow(r:number):string{
    const spatial=this.app.dimensionMode==='3D',m=spatial ? this.app.spatialMatrix() : this.app.matrix,n=spatial ? 3 : 2;
    return m.slice(r*n,(r+1)*n).map((v:number)=>Number(v.toFixed(1))===v ? v.toFixed(1) : compact(v)).join('  ');
  }
  selected(id:string):boolean{
    if(id==='snap'){return this.app.gridSnap;}
    if(id==='probe'){return this.app.showProbe;}
    if(id==='spectrum'){return this.app.showSpectrum;}
    return id==='ink' && this.app.inkMode;
  }
  @Builder
  control(label:string,id:string,action:()=>void){
    Button(id==='scale' ? Math.round(this.app.studioZoom*100)+'%' : label,{type:ButtonType.Normal}).id('board-'+id).height(29).padding({left:8,right:8}).borderRadius(7)
      .fontSize(12).fontColor(this.selected(id) ? '#071e29' : '#e5eff8').backgroundColor(this.selected(id) ? '#91e8dc' : '#203447').onClick(action)
  }
  @Builder
  zoomButton(label:string,id:string,key:string,action:()=>void){
    Button(label,{type:ButtonType.Normal}).id('board-'+id).height(29).padding({left:8,right:8}).borderRadius(7)
      .fontSize(12).fontColor('#e5eff8').backgroundColor('#203447').keyboardShortcut(key,[ModifierKey.CTRL],action)
      .accessibilityDescription('Ctrl + '+key).onClick(action)
  }
  @Builder
  moreTools(){
    Menu(){
      if(this.app.dimensionMode==='2D' && (this.app.canUndoInk || this.app.canRedoInk)){
        MenuItem({content:'撤销上一笔'}).enabled(this.app.canUndoInk).onClick(()=>{this.app.undoInk();})
        MenuItem({content:'重做笔迹'}).enabled(this.app.canRedoInk).onClick(()=>{this.app.redoInk();})
        MenuItem({content:'清除笔迹'}).enabled(this.app.canUndoInk).onClick(()=>{this.app.clearInk();})
      }
      MenuItem({content:'存快照'}).onClick(()=>this.capture(false))
      MenuItem({content:'发送给视觉助教'}).onClick(()=>this.capture(true))
    }
  }
  build(){
    Stack({alignContent:Alignment.TopEnd}){
      Canvas(this.c).width('100%').height('100%').backgroundColor(Theme.canvas).id('studio-canvas')
        .focusable(true).focusOnTouch(true)
        .onMouse((e:MouseEvent)=>this.inspect(e.x,e.y)).onHover((inside:boolean)=>{if(!inside){this.inspection='';this.hoverHandle=-1;this.getUIContext().getCursorController().restoreDefault();this.draw();}})
        .onReady(()=>{this.ready=true;this.draw();}).onSizeChange((_old:SizeOptions,size:SizeOptions)=>{this.compactTools=Number(size.width)<600;this.draw();})
        .gesture(GestureGroup(GestureMode.Exclusive,
          PinchGesture().onActionStart(()=>{this.pinch=this.app.studioZoom;}).onActionUpdate((e:GestureEvent)=>this.zoom(this.pinch*e.scale,e.pinchCenterX,e.pinchCenterY)),
          PanGesture({distance:1}).onActionStart((e:GestureEvent)=>this.dragStart(e)).onActionUpdate((e:GestureEvent)=>this.drag(e)).onActionEnd((e:GestureEvent)=>this.releaseOrbit(e)).onActionCancel(()=>this.finish())
        )).onAxisEvent((e:AxisEvent)=>this.zoom(this.app.studioZoom*(e.getVerticalAxisValue()>0 ? .9 : 1.1),e.x,e.y))
      Row({space:4}){
        Text('A = (').fontColor('#d1dfed').fontSize(18)
        Column(){
          ForEach(this.app.dimensionMode==='3D' ? [0,1,2] : [0,1],(r:number)=>{
            Text(this.hudRow(r)).fontFamily('monospace').fontColor(Color.White).fontSize(12)
          },(r:number)=>String(r))
        }
        Text(')').fontColor('#afc1d4')
        Column(){
          Text('det(A) = '+displayNumber(this.det())).id('board-det').fontWeight(FontWeight.Bold)
            .fontColor(this.det()<0 ? '#ffa785' : '#68d9ed').fontSize(14)
          Text((this.app.dimensionMode==='3D' ? '体积 ' : '面积 ')+displayNumber(Math.abs(this.det()))).fontSize(11).fontColor('#c2d5e4')
        }.alignItems(HorizontalAlign.Start)
        Button('@').id('board-cite').height(22).width(22).padding(0).fontSize(11).borderRadius(11)
          .backgroundColor('#1d3952').fontColor('#a5f3fc').accessibilityText('引用矩阵到输入框')
          .onClick(()=>{this.app.citeToDraft(this.app.dimensionMode==='3D' ? '@3D矩阵' : '@2D矩阵');})
      }.padding({left:13,right:10,top:7,bottom:7}).margin(12).borderRadius(28).backgroundColor('#f1112032')
        .onSizeChange((_oldSize:SizeOptions,size:SizeOptions)=>{this.badgeWidth=Number(size.width);this.badgeHeight=Number(size.height);this.draw();})
        .border({width:1,color:'#364557'}).onClick(()=>{this.app.drawerOpen=true;})
      Column({space:5}){
        if(this.app.dimensionMode==='2D' && this.app.inkMode && this.app.stageMode==='canvas'){
          Row({space:4}){
            this.control('撤销一笔','undo-ink',()=>{this.app.undoInk();})
            this.control('重做一笔','redo-ink',()=>{this.app.redoInk();})
            this.control('清空笔迹','clear-ink',()=>{this.app.clearInk();})
          }.enabled(this.app.canUndoInk || this.app.canRedoInk).opacity(this.app.canUndoInk || this.app.canRedoInk ? 1 : .55)
        }
        if(this.inspection && this.app.dimensionMode==='2D'){Text(this.inspection).fontFamily('monospace').fontSize(12).fontColor('#d3e9f6').padding(4).backgroundColor(Theme.canvas)}
        Scroll(){
          Row({space:4}){
            this.zoomButton('−','minus','-',()=>this.zoom(this.app.studioZoom/1.2,this.ox(),this.oy()))
            this.control('100%','scale',()=>this.zoom(1,this.ox(),this.oy()))
            this.zoomButton('+','plus','=',()=>this.zoom(this.app.studioZoom*1.2,this.ox(),this.oy()))
            this.zoomButton(this.app.dimensionMode==='3D' ? '复位视角' : '复位','reset','0',()=>{this.orbit.stop();this.app.resetView();})
            if(this.app.dimensionMode==='2D'){
              this.control('吸附 ½','snap',()=>{this.app.gridSnap=!this.app.gridSnap;})
              this.control('探针','probe',()=>{this.app.showProbe=!this.app.showProbe;})
              this.control('特征谱','spectrum',()=>{this.app.showSpectrum=!this.app.showSpectrum;})
              this.control('画笔','ink',()=>{this.app.inkMode=!this.app.inkMode;})
            }
            if(this.compactTools){
              Button('更多 ▾',{type:ButtonType.Normal}).id('board-more').height(29).fontSize(12).padding({left:8,right:8})
                .borderRadius(7).fontColor('#e5eff8').backgroundColor('#203447').bindMenu(this.moreTools,{showInSubWindow:false})
            }else{
              this.control('存快照','capture',()=>{this.capture(false);})
              this.control('发送给视觉助教','send',()=>{this.capture(true);})
            }
          }.padding(5).backgroundColor('#eb101e2c').borderRadius(11).border({width:1,color:'#354a60'})
        }.scrollable(ScrollDirection.Horizontal).scrollBar(BarState.Off).constraintSize({maxWidth:'100%'})
      }.alignItems(HorizontalAlign.Start).position({left:0,bottom:0}).padding(9).constraintSize({maxWidth:'100%'})
        .onSizeChange((_oldSize:SizeOptions,size:SizeOptions)=>{this.controlsHeight=Number(size.height);this.draw();})
    }.width('100%').height('100%').clip(true)
  }
}
