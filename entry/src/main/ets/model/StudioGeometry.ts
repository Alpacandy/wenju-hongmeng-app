import {analyze} from './Matrix.ts';
import {sampleCurve} from '../service/RestrictedPython.ts';
import type { ArtifactVersion, Graphic } from './Types.ts';

export function clamp(v: number, low: number, high: number): number { return Math.min(high, Math.max(low,v)); }
function spatial(value: number | undefined, fallback: number, low: number, high: number): number {
  const n=value ?? fallback;
  if (!Number.isFinite(n) || (low>0 && n<=0)) { return fallback; }
  return clamp(Math.abs(n)>15 ? n/50 : n,low,high);
}
export function normalizeShape(raw: Graphic): Graphic {
  const w=spatial(raw.width,3,.5,5.5), h=spatial(raw.height,3,.5,5.5);
  const x=spatial(raw.centerX,0,-6,6), y=spatial(raw.centerY,0,-6,6);
  let vertices=raw.vertices?.map((p:number[])=>p.map((v:number)=>spatial(v,0,-6,6)));
  if(raw.type==='diamond'){vertices=[[x,y+h/2],[x+w/2,y],[x,y-h/2],[x-w/2,y]];}
  if(raw.type==='rectangle'){vertices=[[x-w/2,y-h/2],[x+w/2,y-h/2],[x+w/2,y+h/2],[x-w/2,y+h/2]];}
  if(raw.type==='function_curve'){vertices=sampleCurve(raw.expression ?? 'Math.sin(x)',raw.domain ?? [-4,4]);}
  const polygon=raw.type==='polygon' || raw.type==='polygon3d';
  return {type:raw.type,centerX:polygon && raw.centerX===undefined ? undefined : x,
    centerY:polygon && raw.centerY===undefined ? undefined : y,width:w,height:h,radius:spatial(raw.radius,1.5,.01,5.5),
    vertices:vertices,domain:raw.domain?.slice() ?? [-4,4],expression:raw.expression,url:raw.url,
    label:raw.label,fillColor:raw.fillColor,strokeColor:raw.strokeColor,glowColor:raw.glowColor,
    explicitLabelOrigin:polygon && raw.centerX===0 && raw.centerY===0 ? true : undefined};
}
export function labelAnchor(shape:Graphic):number[] {
  const points=shape.vertices ?? [];
  if(!shape.type.startsWith('polygon') || !points.length){return [shape.centerX ?? 0,shape.centerY ?? 0,0];}
  const center=[0,0,0];
  for(const p of points){for(let i=0;i<3;i++){center[i]+=p[i] ?? 0;}}
  for(let i=0;i<3;i++){center[i]/=points.length;}
  // Earlier archives filled in both missing polygon coordinates with zero.
  const legacyOrigin=shape.centerX===0 && shape.centerY===0 && !shape.explicitLabelOrigin;
  return [legacyOrigin ? center[0] : shape.centerX ?? center[0],
    legacyOrigin ? center[1] : shape.centerY ?? center[1],center[2]];
}
export function kernelHit(m:number[], p:number[]):boolean {
  if (Math.hypot(p[0],p[1]) <= .25) { return false; }
  const facts = analyze(m);
  if (facts.rank !== 1) { return facts.rank === 0; }
  const axis = facts.nullBasis[0];
  return Math.abs(axis[0]*p[1]-axis[1]*p[0]) < .04;
}
export function snap(v:number):number {const nearest=Math.round(v*2)/2;return Math.abs(v-nearest)<.1 ? nearest : v;}
export function attachmentBytes(url:string):number {
  const match=/^data:image\/(?:jpeg|png|webp|gif);base64,([A-Za-z0-9+/]+={0,2})$/.exec(url);
  if(!match || match[1].length%4!==0){return Infinity;}
  return match[1].length*3/4-(match[1].endsWith('==') ? 2 : match[1].endsWith('=') ? 1 : 0);
}
export function safeSummary(text:string):string {
  return text.replace(/data:image\/[^;]+;base64,[A-Za-z0-9+/=]+/gi,'[图片]').replace(/[A-Za-z0-9+/=]{128,}/g,'[二进制数据]').replace(/sk-[\w-]+/g,'[凭据]').slice(0,6000);
}
export interface Preset {id:string; label:string; values:number[];}
export const presets:Preset[]=[
  {id:'identity', label:'单位映射 I',values:[1,0,0,1]}, {id:'shear',label:'剪切变换 Shear',values:[1,1.5,0,1]},
  {id:'rotation90',label:'正交旋转 90°',values:[0,-1,1,0]}, {id:'singular',label:'奇异降维 秩1',values:[2,1,1,.5]},
  {id:'projectionX',label:'正交投影 Proj',values:[1,0,0,0]}, {id:'reflection',label:'镜像反射 Refl',values:[0,1,1,0]}];
export function geometrySvg(shapes:Graphic[], title:string):string {
  const escape=(v:string):string=>v.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;').replace(/>/g,'&gt;');
  let minX=Infinity, maxX=-Infinity, minY=Infinity, maxY=-Infinity;
  const cover=(px:number, py:number):void=>{minX=Math.min(minX,px);maxX=Math.max(maxX,px);minY=Math.min(minY,py);maxY=Math.max(maxY,py);};
  for(const s of shapes){
    const x=(s.centerX ?? 0)*48, y=-(s.centerY ?? 0)*48;
    if(s.type==='circle'){const r=(s.radius ?? 1)*48;cover(x-r,y-r);cover(x+r,y+r);}
    else if(s.vertices?.length){for(const p of s.vertices){if(Number.isFinite(p[0]) && Number.isFinite(p[1])){cover(p[0]*48,-p[1]*48);}}}
    else{cover(x-48,y-48);cover(x+48,y+48);}
  }
  if(!Number.isFinite(minX)){minX=-240;maxX=240;minY=-210;maxY=210;}
  const cx=(minX+maxX)/2, cy=(minY+maxY)/2;
  const half=Math.max(120,(maxX-minX)*0.72+48,(maxY-minY)*0.72+48);
  const vw=Math.round(half*2.25), vh=Math.round(half*2), vx=Math.round(cx-vw/2), vy=Math.round(cy-vh/2);
  const fontSize=Math.max(13,Math.round(half/13));
  const scene:string[]=[];
  for(const s of shapes){
    const x=(s.centerX ?? 0)*48,y=-(s.centerY ?? 0)*48;
    const color=escape(s.strokeColor ?? '#60d7ec'), fill=escape(s.fillColor ?? 'rgba(56,189,248,0.22)');
    if(s.type==='circle'){scene.push('<circle cx="'+x+'" cy="'+y+'" r="'+(s.radius ?? 1)*48+'" stroke="'+color+'" fill="'+fill+'"/>');}
    else if(s.type==='function_curve' && s.vertices?.length){
      let seg:string[]=[];let prevY:number|undefined;
      for(const p of s.vertices){
        if(!Number.isFinite(p[0]) || !Number.isFinite(p[1]) || (prevY!==undefined && Math.abs(p[1]-prevY)>40)){
          if(seg.length>=2){scene.push('<polyline points="'+seg.join(' ')+'" fill="none" stroke="'+color+'"/>');}
          seg=[];prevY=Number.isFinite(p[1]) ? p[1] : undefined;
        }
        if(Number.isFinite(p[0]) && Number.isFinite(p[1])){seg.push(p[0]*48+','+(-p[1]*48));prevY=p[1];}
      }
      if(seg.length>=2){scene.push('<polyline points="'+seg.join(' ')+'" fill="none" stroke="'+color+'"/>');}
    }
    else if(s.vertices?.length){
      const points=s.vertices.filter((p:number[])=>Number.isFinite(p[0]) && Number.isFinite(p[1])).map((p:number[])=>p[0]*48+','+(-p[1]*48)).join(' ');
      if(points){scene.push('<polygon points="'+points+'" fill="'+fill+'" stroke="'+color+'"/>');}
    }
    if(s.label){const p=labelAnchor(s);scene.push('<text x="'+p[0]*48+'" y="'+(-p[1]*48-8)+'" font-size="'+fontSize+'" text-anchor="middle" fill="#eef8ff" stroke="none">'+escape(s.label)+'</text>');}
  }
  const axes='<g stroke="#1b344f" stroke-width="1"><line x1="'+vx+'" y1="0" x2="'+(vx+vw)+'" y2="0"/><line x1="0" y1="'+vy+'" x2="0" y2="'+(vy+vh)+'"/></g>';
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+vx+' '+vy+' '+vw+' '+vh+'" width="100%" height="100%" style="background:#0b192a;display:block"><title>'+escape(title)+'</title><rect x="'+vx+'" y="'+vy+'" width="'+vw+'" height="'+vh+'" fill="#0b192a"/>'+axes+'<g stroke-width="2.4">'+scene.join('')+'</g></svg>';
}
export function transform3(m:number[],x:number,y:number,z:number):number[] {
  return [m[0]*x+m[1]*y+m[2]*z,m[3]*x+m[4]*y+m[5]*z,m[6]*x+m[7]*y+m[8]*z];
}
export function determinant3(m:number[]):number {
  return m[0]*(m[4]*m[8]-m[5]*m[7])-m[1]*(m[3]*m[8]-m[5]*m[6])+m[2]*(m[3]*m[7]-m[4]*m[6]);
}
export const spacePresets:Preset[]=[
  {id:'unit',label:'单位立方体',values:[1,0,0,0,1,0,0,0,1]},
  {id:'shear',label:'空间剪切',values:[1,0,.65,0,1,.4,0,0,1]},
  {id:'mirror',label:'反射与拉伸',values:[1,0,0,0,1,0,0,0,-2]},
  {id:'project',label:'投影到平面',values:[1,0,0,0,1,0,0,0,0]}
];
export interface Artifact { id?:string; sourceId?:string; alignment?:number[];language?:string; code?:string; url:string; title:string; resolution:string; bounds?:number[]; overlayUrl?:string; versions?:ArtifactVersion[]; activeVersion?:number;}
export interface ToolNode {id:string;name:string;state:string;args:string;result:string;code:string;language:string;artifactIndex:number; summary?:string;}

export function circleImage(m:number[], samples:number=96):number[][] {
  const points:number[][]=[];
  for(let i=0;i<=samples;i++){
    const t=2*Math.PI*i/samples, x=Math.cos(t), y=Math.sin(t);
    points.push([m[0]*x+m[1]*y,m[2]*x+m[3]*y]);
  }
  return points;
}

export function placeLabel(preferred:number[], width:number, boardWidth:number, boardHeight:number, occupied:number[][]):number[] {
  const x=clamp(preferred[0],5,Math.max(5,boardWidth-width-5));
  for(let step=0;step<40;step++){
    const offset=Math.ceil(step/2)*19*(step%2===1 ? 1 : -1);
    const y=clamp(preferred[1]+offset,18,boardHeight-6);
    if(!occupied.some((r:number[])=>x<r[0]+r[2]+4 && x+width+4>r[0] && Math.abs(y-r[1])<18)){
      occupied.push([x,y,width]);return [x,y];
    }
  }
  return [];
}

export function boardCoordinate(pixel:number[],origin:number[],unit:number,quantize:boolean=false):number[] {
  const x=(pixel[0]-origin[0])/unit,y=(origin[1]-pixel[1])/unit;
  return quantize ? [Math.round(x*2)/2,Math.round(y*2)/2] : [x,y];
}

export function appendInkPoint(stroke:number[][], next:number[], unit:number):boolean {
  const last=stroke[stroke.length-1];
  if(!next.every(Number.isFinite) || (last && Math.hypot(next[0]-last[0],next[1]-last[1])*unit<2)){return false;}
  stroke.push(next);return true;
}
