import { image } from '@kit.ImageKit';
import { smallSVD } from '../model/SmallMatrix';
import { spectrum } from '../model/Matrix';
import { LabEntry, observe, num, tuple } from '../model/Labs';
import { mappingView, map2, vectorSet, map3, matrix3, paths, labValues, EquationReading, equationReading } from '../model/LabReadings';
import { cubeFaces, solidFrame, sphereRadius, project, sideBySide } from '../model/LabProjection';
import { hummingbird } from './Hummingbird';

const coral='#ffa77c';
const aqua='#6ce4fc';
const mint='#79f4cd';
const gold='#ffda86';
const fog='rgba(190,217,255,0.40)';
const gridInk='rgba(179,210,255,0.105)';
const tau=2*Math.PI;

export class LabPainter {
  c:CanvasRenderingContext2D;
  w:number;
  h:number;
  small:boolean;
  constructor(c:CanvasRenderingContext2D,small:boolean=false) {
    this.c=c;this.w=c.width;this.h=c.height;this.small=small;
  }
  backdrop(purple:boolean=false):void {
    const c=this.c,w=this.w,h=this.h;
    const g=c.createLinearGradient(0,0,w*.4,h);
    g.addColorStop(0,purple?'#181c42':'#0a1a33');g.addColorStop(1,purple?'#25203e':'#102c43');
    c.fillStyle=g;c.fillRect(0,0,w,h);c.lineCap='round';c.lineJoin='round';
  }
  line(a:number[],b:number[],color:string,width:number=1):void {
    const c=this.c;c.beginPath();c.moveTo(a[0],a[1]);c.lineTo(b[0],b[1]);c.strokeStyle=color;c.lineWidth=width;c.stroke();
  }
  path(pts:number[][],ink:string,width:number=1,fill:string='',closed:boolean=true):void {
    if(!pts.length){return;}
    const c=this.c;c.beginPath();c.moveTo(pts[0][0],pts[0][1]);
    for(let i=1;i<pts.length;i++) {c.lineTo(pts[i][0],pts[i][1]);}
    if(closed){c.closePath();}
    if(fill){c.fillStyle=fill;c.fill();}
    if(ink){c.lineWidth=width;c.strokeStyle=ink;c.stroke();}
  }
  dot(p:number[],r:number,color:string,ring:boolean=false):void {
    const c=this.c;c.beginPath();c.arc(p[0],p[1],r,0,tau);c.fillStyle=color;c.fill();
    if(ring){c.strokeStyle='#f6fdff';c.lineWidth=2;c.stroke();}
  }
  arrow(a:number[],b:number[],color:string,width:number=2.5):void {
    const dx=b[0]-a[0],dy=b[1]-a[1],d=Math.hypot(dx,dy);
    if(d<.4){this.dot(a,3,color);return;}
    const h=Math.min(d*.35,this.small?6:11),ux=dx*h/d,uy=dy*h/d;
    this.line(a,[b[0]-.55*ux,b[1]-.55*uy],color,width);
    this.path([b,[b[0]-ux-uy*.42,b[1]-uy+ux*.42],[b[0]-ux+uy*.42,b[1]-uy-ux*.42]],color,1,color);
  }
  caption(text:string,x:number,y:number,color:string='#d9eafe',size:number=13):void {
    if(this.small){return;}
    const c=this.c;
    c.textAlign='center';c.textBaseline='middle';c.font='500 '+(size*1.65)+'px sans-serif';c.fillStyle=color;
    const gap=Math.min(this.w/2,Math.max(20,text.length*size*.48));
    c.fillText(text,Math.max(gap,Math.min(this.w-gap,x)),Math.max(size,Math.min(this.h-size,y)));
  }
  grid(ox:number,oy:number,unit:number):void {
    const w=this.w,h=this.h;
    let gap=Math.max(1,unit);
    while(gap<22){gap*=2;}
    for(let x=ox%gap;x<w;x+=gap){this.line([x,0],[x,h],gridInk);}
    for(let y=oy%gap;y<h;y+=gap){this.line([0,y],[w,y],gridInk);}
    this.line([0,oy],[w,oy],fog,1);this.line([ox,0],[ox,h],fog,1);
  }
  walk(k:number):void {
    const c=this.c,w=this.w,h=this.h;
    const r=Math.min(w*.407,h*.62),x=w/2,y=h*.75,angle=k*Math.PI/180;
    const origin=[x-r,y],turn=[x,y],end=[x+r*Math.cos(angle),y-r*Math.sin(angle)];
    this.grid(x,y,r/3);
    c.beginPath();c.arc(x,y,r,Math.PI,2*Math.PI);c.strokeStyle=fog;c.setLineDash([4,5]);c.lineWidth=1.5;c.stroke();c.setLineDash([]);
    this.path([origin,turn,end],'',1,'rgba(84,226,205,0.07)');
    const off=k<10?12:0;
    this.arrow(origin,turn,coral);this.arrow(turn,end,aqua);
    if(k!==180){this.arrow([origin[0],origin[1]+off],[end[0],end[1]+off],mint,2);}
    c.beginPath();c.arc(x,y,r*.23,-angle,0);c.strokeStyle=gold;c.lineWidth=1.5;c.stroke();
    this.dot(origin,4.2,coral);this.dot(turn,4.2,'#fdf3dd');this.dot(end,this.small?3:6,mint,true);
    this.caption(k===180?'起点与终点':'起点',origin[0],y+27);
    this.caption('转向 '+k+'°',x,y+27,gold);
    if(k>12 && k<166){this.caption('终点',end[0],end[1]-19,mint);}
    if(k>=24 && k<=155){
      this.caption('3 m',x-r/2,y+16,coral);
      this.caption('3 m',(x+end[0])/2+16,(y+end[1])/2-6,aqua);
    }
  }
  basis(k:number):void {
    const w=this.w,h=this.h,c=this.c,x=w/2,y=h/2,u=Math.min(w,h)/12.8;
    const v=observe('basis',k),a=v.value,b=v.secondary;
    this.grid(x,y,u);
    const o=[x,y],p=[x+4*u,y-3*u];
    const q=[x+v.vector[0]*u*a,y-v.vector[0]*u*b],r=[x-v.vector[1]*u*b,y-v.vector[1]*u*a];
    for(let i=-5;i<=5;i++){
      if(!i){continue;}
      const o1=[x+a*i*u,y-b*i*u],o2=[x-b*i*u,y-a*i*u];
      this.line([o1[0]-3*b,o1[1]-3*a],[o1[0]+3*b,o1[1]+3*a],aqua);
      this.line([o2[0]-3*a,o2[1]+3*b],[o2[0]+3*a,o2[1]-3*b],mint);
    }
    const ex=[x+5.4*u*a,y-5.4*u*b],ey=[x-5.4*u*b,y-5.4*u*a];
    this.arrow([2*x-ex[0],2*y-ex[1]],ex,aqua,1.8);
    this.arrow([2*x-ey[0],2*y-ey[1]],ey,mint,1.8);
    this.caption('x′',ex[0]+14*a,ex[1]-14*b,aqua);
    this.caption('y′',ey[0]-14*b,ey[1]-14*a,mint);
    this.path([o,q,p,r],'',1,'rgba(137,221,232,0.12)');
    c.setLineDash([4,4]);this.line(q,p,gold,1.2);this.line(r,p,gold,1.2);c.setLineDash([]);
    this.dot(q,4,aqua);this.dot(r,4,mint);this.line(o,p,gold,1.8);this.dot(o,3,'#ffffff');
    const pts:number[][]=[];
    for(let i=0;i<10;i++){const l=(i%2?5:11)*(this.small ? .55 : 1),t=i*Math.PI/5-Math.PI/2;pts.push([p[0]+Math.cos(t)*l,p[1]+Math.sin(t)*l]);}
    this.path(pts,'#fff1c7',1,gold);
    this.caption('(4, 3)',p[0],p[1]-23,gold);
  }
  cube(e:LabEntry):void {
    const w=this.w,h=this.h,c=this.c,solid=solidFrame(e,w,h),pts=solid.points;
    if(e.id!=='cube') {
      const old=solidFrame(e,w,h,true).points;c.setLineDash([4,5]);
      for(const face of cubeFaces){this.path(face.map((i:number)=>old[i]),'rgba(158,214,249,0.23)',.7);}
      c.setLineDash([]);
    }
    const tints=['rgba(58,179,226,0.37)','rgba(92,214,216,0.15)','rgba(123,95,216,0.32)',
      'rgba(98,118,249,0.41)','rgba(107,236,238,0.38)','rgba(82,152,244,0.12)'];
    const point=e.id==='rank' && e.tick===0;
    const flat=e.id==='rank' && e.tick<=100;
    if(!flat){
      for(const i of solid.faces){
        const front=e.id==='cube' && i===Number(e.values[0]);
        const xy=cubeFaces[i].map((index:number)=>pts[index]);
        this.path(xy,front?'#fff0bf':'rgba(154,222,255,0.76)',front?2:1.1,front?'rgba(255,174,85,0.74)':tints[i]);
      }
    }
    if(e.id!=='cube' && !point){
      const v=[1,2,4],ink=[coral,mint,aqua],names=['x','y','z'];
      for(let i=0;i<3;i++){
        const a=pts[0],b=pts[v[i]];
        if(Math.hypot(a[0]-b[0],a[1]-b[1])<2){continue;}
        this.arrow(a,b,ink[i],flat?4:2.4);
        if(!this.small){this.caption(names[i],b[0]+(b[0]>w/2?12:-12),b[1]+(b[1]>h/2?12:-12),ink[i]);}
      }
    }
    for(const p of pts){this.dot(p,this.small?1.7:point?7:3.5,point?gold:'#e0faff');}
    if(e.id==='linear3d'){
      const v=map3(matrix3(e),labValues(e).slice(9));
      const q=project(v,e,w,h,solid.unit);
      const f=Math.max(1,Math.abs(q[0]-w/2)/(w*.45),Math.abs(q[1]-h/2)/(h*.45));
      const endpoint=[w/2+(q[0]-w/2)/f,h/2+(q[1]-h/2)/f];
      this.arrow([w/2,h/2],endpoint,gold);
      this.caption(f>1?'Av ↗':'Av',endpoint[0],endpoint[1]-20,gold);
    }
  }
  sphere(e:LabEntry):void {
    const c=this.c,w=this.w,h=this.h,r=sphereRadius(e,w,h),x=w/2,y=h/2;
    const g=c.createRadialGradient(x-r*.34,y-r*.41,r*.04,x,y,r);
    g.addColorStop(0,'#4bacc3');g.addColorStop(.65,'#196a86');g.addColorStop(1,'#122943');
    c.beginPath();c.arc(x,y,r,0,tau);c.fillStyle=g;c.fill();
    const segments=this.small?28:72;
    for(let j=-5;j<=16;j++) {
      const meridian=j>5;
      const fixed=meridian?(j-6)*Math.PI/11:j*Math.PI/12;
      const coords:number[][]=[];
      for(let i=0;i<=segments;i++){
        const a=i*tau/segments,lat=meridian?a:fixed,lon=meridian?fixed:a;
        const p=project([Math.cos(lat)*Math.cos(lon),Math.sin(lat),Math.cos(lat)*Math.sin(lon)],e,w,h,r);
        coords.push(p);
        if(i>0 && p[2]>=0){this.line(coords[i-1],p,j===0?'#e5ffe9':'rgba(158,235,245,0.49)',j===0?1.6:.9);}
      }
    }
    c.beginPath();c.arc(x,y,r,0,tau);c.strokeStyle='#a3eaf3';c.lineWidth=1.4;c.stroke();
    const q=project(labValues(e),e,w,h,r);
    if(q[2]<0){c.setLineDash([4,5]);}
    this.line([x,y],q,gold,1.5);c.setLineDash([]);
    this.dot(q,5,q[2]>=0?gold:'#1d4259',true);
    if(q[2]<0){this.caption('背面',q[0],q[1]-21,gold);}
  }
  // Two plots share one scale, so a geometric stretch is not hidden by separate auto-fit.
  splitChart(e:LabEntry):void {
    const c=this.c,w=this.w,h=this.h,landscape=sideBySide(w,h);
    const pw=landscape?w/2:w,ph=landscape?h:h/2;
    const a=labValues(e),svd=e.id==='svd';
    const sv=svd?smallSVD([a.slice(0,2),a.slice(2,4)]):undefined;
    const scene=!svd?mappingView(e):undefined;
    const m=scene?scene.matrix:a;
    const v=scene?scene.input:vectorSet(e)[0];
    const mv=map2(m,v);
    const hint=scene?.step==='spaces';
    const basis=scene?.step==='basis';
    const combine=scene?.step==='linearity';
    const scaleSet:number[][]=[v,mv,[1,1],map2(m,[1,0]),map2(m,[0,1])];
    if(scene && combine){scaleSet.push(scene.p,scene.q,map2(m,scene.p),map2(m,scene.q));}
    let sx=sv?Math.max(1,sv.S[0]):1.3,sy=sx;
    for(const pt of scaleSet){sx=Math.max(sx,Math.abs(pt[0])*1.1);sy=Math.max(sy,Math.abs(pt[1])*1.1);}
    if(!sv){sx=Math.max(sx,Math.abs(m[0])+Math.abs(m[1]));sy=Math.max(sy,Math.abs(m[2])+Math.abs(m[3]));}
    const unit=Math.max(.04,Math.min(pw*.407/sx,Math.max(2,ph-(this.small?6:68))*.44/sy));
    for(let i=0;i<2;i++){
      const ox=pw*.5+(landscape?pw*i:0),oy=ph*.5+(landscape?0:ph*i);
      const map=i===0?[1,0,0,1]:m,origin=[ox,oy];
      c.save();c.beginPath();c.rect(ox-pw/2+4,oy-ph/2+4,pw-8,ph-8);c.clip();
      this.grid(ox,oy,unit);
      const px=(p:number[]):number[]=>[ox+p[0]*unit,oy-p[1]*unit];
      const plot=(p:number[]):number[]=>px(map2(map,p));
      if(sv) {
        const curve:number[][]=[];
        for(let j=0;j<120;j++){const theta=tau*j/120;curve.push(plot([Math.cos(theta),Math.sin(theta)]));}
        this.path(curve,i===0?'#7eb1ee':'#67efda',2.2,i===0?'rgba(86,151,250,0.16)':'rgba(74,232,194,0.15)');
        for(let j=0;j<2;j++){
          const d=sv.Vt[j],start=plot([-d[0],-d[1]]),end=plot(d);
          const shade=j===0?aqua:mint;
          this.line(start,end,shade,1.6);this.dot(end,4,shade,true);
        }
      } else {
        if(!hint) {
          for(let j=-3;j<=3;j++){
            const k=j/3;
            this.line(plot([-1,k]),plot([1,k]),'rgba(84,214,243,0.29)');
            this.line(plot([k,-1]),plot([k,1]),'rgba(84,214,243,0.29)');
          }
          this.path([plot([0,0]),plot([1,0]),plot([1,1]),plot([0,1])],aqua,1.4,'rgba(86,222,220,0.20)');
        }
        if(scene && hint) {
          const direction=i===0?scene.nullDirection:scene.imageDirection;
          if(direction.length){
            const factor=Math.hypot(pw,ph)/Math.hypot(direction[0],direction[1]);
            const dx=direction[0]*factor,dy=-direction[1]*factor;
            this.line([ox-dx,oy-dy],[ox+dx,oy+dy],i===0?gold:mint,2.8);
          }else if((i===0 && scene.rank===2)||(i===1 && scene.rank===0)){
            this.dot(origin,6,i===0?gold:mint,true);
          }else{
            c.fillStyle=i===0?'rgba(255,215,117,0.12)':'rgba(95,243,190,0.13)';
            c.fillRect(ox-pw/2,oy-ph/2,pw,ph);
          }
        }else{
          const p=scene && combine?scene.p:[1,0],q=scene && combine?scene.q:[0,1];
          this.arrow(origin,plot(p),aqua,2.3);this.arrow(origin,plot(q),mint,2.3);
          if(combine){c.setLineDash([4,4]);this.line(plot(p),plot(v),mint);this.line(plot(q),plot(v),aqua);c.setLineDash([]);}
        }
      }
      if(!basis){this.arrow(origin,plot(v),coral,2.6);this.dot(plot(v),4.5,coral,true);}
      const label=i===0?(svd?'单位圆':hint?'输入空间 · 核':'输入空间'):(svd?'变换后的像':hint?'输出空间 · 像':'输出空间');
      this.caption(label,ox,oy-ph/2+23,i===0?'#bce2ff':'#96ffe3',12);
      if(ph>=180){
        const sub=svd?(i===0?'‖v‖ = 1':'‖Av‖ = '+num(Math.hypot(mv[0],mv[1]))):
          basis?(i===0?'e₁    e₂':'Me₁    Me₂'):(i===0?'v = '+tuple(v):'Mv = '+tuple(mv));
        this.caption(sub,ox,oy+ph/2-22,coral,12);
      }
      c.restore();
    }
    if(landscape){this.line([pw,10],[pw,h-10],fog);}
    else{this.line([10,ph],[w-10,ph],fog);}
  }
  cartesian(e:LabEntry):void {
    const w=this.w,h=this.h,c=this.c,x=w/2,y=h/2,o=[x,y],id=e.id;
    let points:number[][]=[];
    if(id==='order'){
      const p=paths(e);points=[p.v,p.firstB,p.ab,p.firstA,p.ba,p.red,p.cyan];
    } else if(id==='shear') {
      const k=e.tick/100;
      points=[[-1,-1],[1,-1],[1,1],[-1,1],[-1-k,-1],[1-k,-1],[1+k,1],[-1+k,1]];
    } else {points=vectorSet(e);}
    let maxX=2.5,maxY=2;
    for(const p of points){maxX=Math.max(maxX,Math.abs(p[0]));maxY=Math.max(maxY,Math.abs(p[1]));}
    const u=Math.min(w*.414/maxX,h*.38/maxY);
    const coords=points.map((p:number[])=>[x+p[0]*u,y-p[1]*u]);
    this.grid(x,y,u);
    if(id==='order'){
      const p=coords;
      c.setLineDash([5,5]);this.path([p[0],p[1],p[2]],coral,1.4,'',false);
      this.path([p[0],p[3],p[4]],aqua,1.4,'',false);c.setLineDash([]);
      this.arrow(o,p[0],fog,1.6);this.caption('v',p[0][0]+12,p[0][1]-15);
      this.arrow(o,p[5],coral,2.7);this.arrow(o,p[6],aqua,2.4);
      this.dot(p[5],6,coral);this.dot(p[6],4,aqua);
      this.caption('B → A',p[2][0],p[2][1]-19,coral);
      this.caption('A → B',p[4][0],p[4][1]+19,aqua);
    } else if(id==='shear'){
      c.setLineDash([4,5]);this.path(coords.slice(0,4),fog,1.5);c.setLineDash([]);
      this.path(coords.slice(4),aqua,1.6,'rgba(73,202,207,0.24)');
      for(let i=4;i<8;i++){this.dot(coords[i],4,mint);}
      c.setLineDash([5,4]);this.line([x,y-u],[x,y+u],gold,1.6);c.setLineDash([]);
      this.caption('高 = 2',x+30,y,gold);
    } else if(id==='linearity'){
      this.path([o,coords[0],coords[2],coords[1]],'rgba(186,212,255,0.62)',1,'rgba(90,166,255,0.11)');
      this.arrow(o,coords[0],fog);this.arrow(o,coords[1],fog);this.arrow(o,coords[2],coral);
      this.path([o,coords[3],coords[5],coords[4]],mint,1,'rgba(86,231,206,0.1)');
      this.arrow(o,coords[3],aqua);this.arrow(coords[3],coords[6],gold);this.arrow(o,coords[5],mint);
      this.caption('组合',coords[2][0],coords[2][1]+18,coral);this.caption('变换后',coords[5][0],coords[5][1]-18,mint);
    } else if(id==='kernel-image'){
      const p=coords[0];
      c.setLineDash([4,4]);this.line([p[0]-w,p[1]-w*.5],[p[0]+w,p[1]+w*.5],gold,1.5);c.setLineDash([]);
      this.line([0,y],[w,y],'rgba(110,239,212,0.7)',2.2);this.arrow(o,coords[1],gold);
      this.dot(coords[1],5,gold);this.dot(coords[2],5,mint,true);
      this.caption('输入',coords[1][0],coords[1][1]-20,gold);this.caption('输出',coords[2][0],coords[2][1]+21,mint);
    } else {
      c.beginPath();c.arc(x,y,u,0,tau);c.strokeStyle=fog;c.lineWidth=1;c.stroke();
      const directions=spectrum(labValues(e)).directions;
      c.setLineDash([4,4]);
      for(const v of directions){
        const dx=v[0]*(w+h),dy=-v[1]*(w+h);
        this.line([x-dx,y-dy],[x+dx,y+dy],fog);
      }
      c.setLineDash([]);
      this.arrow(o,coords[1],aqua,3);this.arrow(o,coords[0],coral,2.6);
      this.dot(coords[0],4,coral);
      this.caption('v',coords[0][0],coords[0][1]+18,coral);this.caption('Av',coords[1][0],coords[1][1]-18,aqua);
    }
  }
  equations(id:string,stats:EquationReading):void {
    const c=this.c,w=this.w,h=this.h,ox=w/2,oy=h/2;
    this.backdrop();
    let extent=3;
    const samples:number[][]=[];
    const rows=stats.a;
    if(id==='fit'){
      rows.forEach((r:number[],i:number)=>{samples.push([r[0],stats.b[i]]);samples.push([r[0],stats.fit[i]]);});
    } else if(id==='system'){
      if(stats.x.length){samples.push(stats.x);}
      for(let i=0;i<rows.length;i++) {
        const a=rows[i][0],b=rows[i][1],q=stats.b[i],d=a*a+b*b;
        if(d>0){samples.push([a*q/d,b*q/d]);}
      }
    } else {samples.push(stats.b);samples.push(stats.fit);}
    for (const pair of samples) {extent=Math.max(extent,Math.abs(pair[0]),Math.abs(pair[1]));}
    const u=Math.min(w*.4,h*.385)/extent;
    this.grid(ox,oy,u);
    const pt=(x:number,y:number):number[]=>[ox+x*u,oy-y*u];
    if(id==='fit'){
      const a=stats.x[0],b=stats.x[1],x=w/2/u;
      this.line(pt(-x,b-a*x),pt(x,b+a*x),mint,2);
      rows.forEach((r:number[],i:number)=>{
        const p=pt(r[0],stats.b[i]),q=pt(r[0],stats.fit[i]);
        c.setLineDash([5,4]);this.line(p,q,coral,2);c.setLineDash([]);
        this.dot(q,3.5,mint);this.dot(p,5,coral,true);this.caption('P'+(i+1),p[0]+14,p[1]-14);
      });
    } else if(id==='system') {
      rows.forEach((row:number[],i:number)=>{
        const a=row[0],b=row[1],norm=Math.hypot(a,b);
        if(norm===0) {return;}
        const pivot=pt(a*stats.b[i]/(norm*norm),b*stats.b[i]/(norm*norm)),len=Math.hypot(w,h);
        const x=b*len/norm,y=a*len/norm;
        if(i===1){c.setLineDash([8,5]);}
        this.line([pivot[0]-x,pivot[1]-y],[pivot[0]+x,pivot[1]+y],i===0?aqua:coral,2.5);c.setLineDash([]);
      });
      if(stats.x.length){this.dot(pt(stats.x[0],stats.x[1]),5.5,gold,true);}
    } else {
      const a=stats.a,p=pt(stats.b[0],stats.b[1]),q=pt(stats.fit[0],stats.fit[1]);
      if(stats.rank===1){
        const j=(a[0][0]!==0||a[1][0]!==0)?0:1,scale=Math.hypot(w,h)/Math.hypot(a[0][j],a[1][j]);
        this.line([ox-scale*a[0][j],oy+scale*a[1][j]],[ox+scale*a[0][j],oy-scale*a[1][j]],fog,2);
      }
      this.arrow([ox,oy],p,coral);this.arrow([ox,oy],q,mint);
      c.setLineDash([4,4]);this.line(q,p,gold,1.8);c.setLineDash([]);
      this.caption('b',p[0]+12,p[1]-16,coral);this.caption('p',q[0]+12,q[1]+15,mint);
    }
  }
  augmentedPreview(e:LabEntry):void {
    const c=this.c,w=this.w,h=this.h,n=e.id==='exact32'?3:4,m=e.values.length/n;
    const unit=Math.min(22,w/(n+1.25),h/(m+.95));
    const x=(w-n*unit)/2,y=(h-m*unit)/2;
    c.textAlign='center';c.textBaseline='middle';c.font='500 '+(unit*1.03)+'px sans-serif';
    for(let i=0;i<m;i++){
      for(let j=0;j<n;j++){
        c.fillStyle=j===n-1?gold:e.values[n*i+j]==='0'?'#7195b5':mint;
        c.fillText(e.values[n*i+j],x+(j+.5)*unit,y+(i+.5)*unit);
      }
    }
    this.line([x+(n-1)*unit,y],[x+(n-1)*unit,y+m*unit],fog,1.3);
    for(const k of [-1,1]){
      const left=w/2+k*unit*(n/2+.12),top=y-.12*unit,bottom=y+(m+.12)*unit;
      this.path([[left-k*4,top],[left,top],[left,bottom],[left-k*4,bottom]],aqua,1.8,'',false);
    }
  }
  paint(e:LabEntry,bitmap?:image.PixelMap):void {
    const c=this.c,w=this.w,h=this.h;
    if(w<12||h<12){return;}
    c.save();this.backdrop(e.id==='mirror'||e.id==='mountain');
    if(e.id==='mirror'){
      this.grid(w/2,h*.52,Math.min(w,h)/9);hummingbird(c,w,h,e.tick/100);
    }else if(e.id==='walk'){this.walk(e.tick);}
    else if(e.id==='basis'){this.basis(e.tick);}
    else if(e.id==='rank'||e.id==='linear3d'||e.id==='cube'){this.cube(e);}
    else if(e.id==='sphere'){this.sphere(e);}
    else if(e.id==='svd'||e.id==='map'){this.splitChart(e);}
    else if(e.id==='mountain'){
      if(bitmap){
        const width=Math.min(w,h*240/128),height=width*128/240;
        c.imageSmoothingEnabled=true;c.drawImage(bitmap,(w-width)*.5,(h-height)*.5,width,height);
      }
    }else if(e.id==='harbor'){
      const coast=h*.77,ship=[w*.38,h*.35],dock=[w*.73,coast];
      c.fillStyle='#136174';c.fillRect(0,coast,w,h-coast);this.line([0,coast],[w,coast],gold,2);
      this.line(ship,dock,mint,2);this.dot(dock,4,mint,true);
      this.path([[ship[0],ship[1]-16],[ship[0],ship[1]],[ship[0]+11,ship[1]]],'',1,'#ffffff');
      this.path([[ship[0]-3,ship[1]-12],[ship[0]-3,ship[1]],[ship[0]-11,ship[1]]],'',1,gold);
      this.line([ship[0]-12,ship[1]+3],[ship[0]+11,ship[1]+3],'#faf8dd',3);
    }else if(e.id.startsWith('exact')){this.augmentedPreview(e);}
    else if(['fit','projection','system'].includes(e.id)){this.equations(e.id,equationReading(e));}
    else{this.cartesian(e);}
    c.restore();
  }
}
