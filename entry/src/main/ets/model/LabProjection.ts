import type { LabEntry } from './Labs.ts';
import { map3, matrix3 } from './LabReadings.ts';

export const cubeFaces:number[][]=[
  [4,5,7,6],[0,1,3,2],[0,2,6,4],[1,3,7,5],[2,3,7,6],[0,1,5,4]
];

export function rotate(v:number[],yaw:number,pitch:number):number[] {
  const c=Math.cos(yaw),s=Math.sin(yaw),p=Math.cos(pitch),q=Math.sin(pitch);
  const x=c*v[0]+s*v[2],z=-s*v[0]+c*v[2];
  return [x,p*v[1]-q*z,q*v[1]+p*z];
}
export function fromScreen(v:number[],yaw:number,pitch:number):number[] {
  const c=Math.cos(yaw),s=Math.sin(yaw),p=Math.cos(pitch),q=Math.sin(pitch);
  const z=-q*v[1]+p*v[2];
  return [c*v[0]-s*z,p*v[1]+q*v[2],s*v[0]+c*z];
}
export function project(v:number[],e:LabEntry,w:number,h:number,scale:number):number[] {
  const point=rotate(v,e.yaw,e.pitch);
  return [w/2+scale*point[0],h/2-scale*point[1],point[2]];
}
export function sphereRadius(e:LabEntry,w:number,h:number):number {
  return Math.min(w,h)*.31*e.tick/100;
}
export function spherePick(x:number,y:number,w:number,h:number,e:LabEntry):number[] {
  const r=sphereRadius(e,w,h);
  if(r<=0) {return [];}
  const a=(x-w/2)/r,b=(h/2-y)/r,d=1-a*a-b*b;
  if(d<0) {return [];}
  return fromScreen([a,b,Math.sqrt(d)],e.yaw,e.pitch);
}
export interface SolidFrame { points:number[][]; faces:number[]; unit:number; }
export function solidFrame(e:LabEntry,w:number,h:number,original:boolean=false):SolidFrame {
  const a=matrix3(e);
  const originalPoints:number[][]=[], transformed:number[][]=[];
  let maxX=1.86,maxY=1.86;
  for(let i=0;i<8;i++) {
    const p=[i%2===0?-1:1,Math.floor(i/2)%2===0?-1:1,i<4?-1:1];
    originalPoints.push(p);
    const q=map3(a,p);transformed.push(q);
    const screen=rotate(q,e.yaw,e.pitch);
    maxX=Math.max(maxX,Math.abs(screen[0]));
    maxY=Math.max(maxY,Math.abs(screen[1]));
  }
  const unit=Math.min(w/(2*maxX),h/(2*maxY))*(e.id==='cube'?e.tick/150:.86);
  const points=(original?originalPoints:transformed).map((v:number[])=>project(v,e,w,h,unit));
  const depth=cubeFaces.map((face:number[])=>face.reduce((s:number,i:number)=>s+points[i][2],0));
  const faces=[0,1,2,3,4,5].sort((a:number,b:number)=>depth[a]-depth[b]);
  return {points:points,faces:faces,unit:unit};
}
export function pickFace(x:number,y:number,solid:SolidFrame):number {
  for(let i=solid.faces.length-1;i>=0;i--) {
    const index=solid.faces[i],face=cubeFaces[index];
    let inside=false;
    for(let j=0;j<4;j++) {
      const a=solid.points[face[j]],b=solid.points[face[(j+1)%4]];
      if((a[1]>y)!==(b[1]>y) && x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0]) {inside=!inside;}
    }
    if(inside) {return index;}
  }
  return -1;
}
export function sideBySide(w:number,h:number):boolean {return w>=h*.88;}
export function angularTick(x:number,y:number,w:number,h:number,id:string,previous:number):number {
  let ox=w/2,oy=id==='walk'?h*.75:h*.5;
  if(id==='svd'){
    // Only the input vector can be dragged. A singular output has no unique preimage.
    const horizontal=sideBySide(w,h);
    if(horizontal?x>w/2:y>h/2){return previous;}
    if(horizontal){ox=w/4;}else{oy=h/4;}
  }
  const a=x-ox,b=oy-y;
  if(Math.hypot(a,b)<1){return previous;}
  return Math.round(Math.atan2(Math.max(0,b),a)*180/Math.PI);
}
