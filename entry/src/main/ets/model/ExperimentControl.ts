import type { LabEntry } from './Labs.ts';
import { cleanLabs, copyLab, labTag, specFor, validTick } from './Labs.ts';
import { labValues, equationReading, labReading, mappingView, mapModes, matrix3, paths, vectorSet, map3 } from './LabReadings.ts';
import { exactToken } from './ExactLab.ts';
import { product, spectrum } from './Matrix.ts';
import { smallSVD } from './SmallMatrix.ts';
import type { ToolArgs, ToolOutcome } from './Types.ts';
import { success } from './Types.ts';

export function nativeLab(experiment:string,args:ToolArgs):string {
  if(experiment==='linear-map'){return 'map';}
  if(experiment==='linear-map-3d'){return 'linear3d';}
  if(experiment==='composition'){return 'order';}
  if(experiment==='projection-lsq'){return 'projection';}
  if(experiment==='rref-steps'){
    if(args.A?.length===9){return 'exact3';}
    if(args.A?.length===6){return args.b?.length===2?'exact23':'exact32';}
    return 'system';
  }
  return specFor(experiment).id;
}
export function sameEntry(a:LabEntry,b:LabEntry):boolean {
  return a.id===b.id && a.tick===b.tick && a.pitch===b.pitch && a.yaw===b.yaw && a.values.join(',')===b.values.join(',');
}
export function frameTick(e:LabEntry,progress:number):number {
  const stops=specFor(e.id).stops;
  if(e.id==='harbor'){return Math.round(-40+progress*80);}
  if(stops.length<2){return e.tick;}
  const pos=progress*(stops.length-1),i=Math.min(stops.length-2,Math.floor(pos));
  const t=(1-Math.cos(Math.min(1,(pos-i)*1.26)*Math.PI))/2;
  return Math.round(stops[i]*(1-t)+stops[i+1]*t);
}
export function stepTick(e:LabEntry,next:boolean):number {
  const stops=specFor(e.id).stops;
  if(stops.length<2){throw new Error('此实验没有可播放的档位。');}
  let index=0;
  for(let i=1;i<stops.length;i++){
    if(Math.abs(stops[i]-e.tick)<Math.abs(stops[index]-e.tick)){index=i;}
  }
  if(stops[index]===e.tick){index+=next?1:-1;}
  else{
    const direction=stops[stops.length-1]>stops[0]?1:-1;
    if((e.tick-stops[index])*direction*(next?1:-1)>0){index+=next?1:-1;}
  }
  return stops[Math.min(stops.length-1,Math.max(0,index))];
}
function assign(values:string[],offset:number,v:number[]|undefined,n:number,stride:number=0):void {
  if(v===undefined){return;}
  if(v.length!==n){throw new Error('输入长度与当前实验不相符。');}
  for(let i=0;i<n;i++){
    const index=offset+i+(stride?Math.floor(i/stride):0);
    values[index]=exactToken(String(v[i])).text();
  }
}
export function applyParameters(source:LabEntry,args:ToolArgs):LabEntry {
  const e=copyLab(source),id=e.id,spec=specFor(id),v=e.values;
  if(args.t!==undefined && args.tick!==undefined){throw new Error('请只选择进度或刻度中的一项。');}
  if(args.t!==undefined){
    if(!spec.control || !Number.isFinite(args.t) || args.t<0 || args.t>1){throw new Error('进度须在 0 至 1 之间，并且实验须支持滑杆。');}
    e.tick=Math.round(spec.min+args.t*(spec.max-spec.min));
  }
  if(args.tick!==undefined){
    if(!spec.control || !validTick(spec,args.tick)){throw new Error('刻度超过实验可调范围。');}
    e.tick=args.tick;
  }
  if(args.B!==undefined && id!=='order'){throw new Error('只有复合变换接受第二个矩阵 B。');}
  if((args.u!==undefined || args.alpha!==undefined || args.beta!==undefined || args.step!==undefined) && id!=='map'){
    throw new Error('请使用 linear-map 实验设置分镜、u、α 或 β。');
  }
  if(args.v!==undefined && !['map','order','linear3d','kernel-image'].includes(id)){
    throw new Error('本实验不接受向量 v，请按当前实验的刻度或增广矩阵调整。');
  }
  if(args.b!==undefined && (spec.control || id==='fit')){throw new Error('右端 b 仅适用于方程和正交投影。');}
  if(id==='map') {
    assign(v,0,args.A,4);assign(v,4,args.v,2);assign(v,6,args.u,2);
    if(args.alpha!==undefined){v[8]=exactToken(String(args.alpha)).text();}
    if(args.beta!==undefined){v[9]=exactToken(String(args.beta)).text();}
    if(args.step!==undefined){v[10]=String(mapModes.indexOf(args.step));}
  } else if(id==='order'){
    assign(v,0,args.A,4);assign(v,4,args.B,4);assign(v,8,args.v,2);
  } else if(id==='linear3d'){
    assign(v,0,args.A,9);assign(v,9,args.v,3);
  } else if(id==='svd'||id==='eigen'){assign(v,0,args.A,4);}
  else if(!spec.control && id!=='fit'){
    const columns=id==='exact3'||id==='exact23'?3:2;
    const rows=v.length/(columns+1);
    assign(v,0,args.A,rows*columns,columns);
    if(args.b!==undefined){
      if(args.b.length!==rows){throw new Error('方程右端与行数不一致。');}
      for(let j=0;j<rows;j++){v[(j+1)*(columns+1)-1]=exactToken(String(args.b[j])).text();}
    }
  }else {
    if(args.A!==undefined){throw new Error('当前实验不接受自定义矩阵 A。');}
    if(id==='kernel-image'){assign(v,0,args.v,2);}
  }
  return cleanLabs({active:id,entries:[e],open:true}).entries[0];
}
interface SceneReceipt {
  artifactId:string;versionId:string;sceneRevision:number;experiment:string;title:string;observation:string;
  tick:number;minimum:number;maximum:number;values:string[];playing:boolean;result:Object;
}
interface Sequence { AB:number[];BA:number[];Av:number[];Bv:number[];ABv:number[];BAv:number[];commutes:boolean; }
interface SpaceTransform {matrix:number[];v:number[];Av:number[];}
interface DirectionData {eigenvalues:number[];imaginary:number;directions:number[][];v:number[];Av:number[];allDirections:boolean;}
export function readExperiment(e:LabEntry,revision:number,playing:boolean):ToolOutcome {
  const spec=specFor(e.id);
  const info=labReading(e);
  let detail=spec.title+' · '+info.value;
  let result:Object=info;
  if(!spec.control){
    const stats=equationReading(e);detail=spec.title+' · '+stats.answer;result=stats;
  } else if(e.id==='map'){result=mappingView(e);}
  else if(e.id==='svd'){const a=labValues(e);result=smallSVD([a.slice(0,2),a.slice(2,4)]);}
  else if(e.id==='eigen'){
    const a=labValues(e),s=spectrum(a),v=vectorSet(e);
    const value:DirectionData={eigenvalues:s.values,imaginary:s.imaginary,directions:s.directions,allDirections:s.allDirections,v:v[0],Av:v[1]};
    result=value;
  }else if(e.id==='order'){
    const a=labValues(e),A=a.slice(0,4),B=a.slice(4,8);
    const ab=product(A,B),ba=product(B,A),p=paths(e);
    const value:Sequence={AB:ab,BA:ba,Av:p.firstA,Bv:p.firstB,ABv:p.ab,BAv:p.ba,
      commutes:ab.every((x:number,i:number)=>Math.abs(x-ba[i])<=1e-9)};
    result=value;
  }else if(e.id==='linear3d'){
    const a=matrix3(e),v=labValues(e).slice(9);
    const value:SpaceTransform={matrix:a,v:v,Av:map3(a,v)}; result=value;
  }
  const value:SceneReceipt={artifactId:'lab-'+e.id,versionId:'r'+revision,sceneRevision:revision,experiment:e.id,
    title:spec.title,observation:labTag(e),tick:e.tick,minimum:spec.min,maximum:spec.max,values:e.values.slice(),playing:playing,result:result};
  return success(value,detail);
}

// Each uninterrupted drag or playback occupies one history entry. History is
// deliberately local to the open session. Durable state is saved by AppState.
export class LabHistory {
  private before:Map<string,LabEntry[]>=new Map();
  private after:Map<string,LabEntry[]>=new Map();
  private moving:string='';
  private push(store:Map<string,LabEntry[]>,e:LabEntry):void {
    const list=store.get(e.id)??[];
    if(!list.length || !sameEntry(e,list[list.length-1])){list.push(copyLab(e));}
    if(list.length>48){list.shift();}
    store.set(e.id,list);
  }
  record(old:LabEntry,next:LabEntry,done:boolean):void {
    if(!sameEntry(old,next)){
      if(this.moving!==old.id){this.push(this.before,old);}
      this.after.delete(old.id);
      this.moving=done?'':old.id;
    }
    if(done){this.finish();}
  }
  finish():void {this.moving='';}
  available(id:string,redo:boolean):boolean {return ((redo?this.after:this.before).get(id)?.length??0)>0;}
  travel(current:LabEntry,redo:boolean):LabEntry {
    this.finish();
    const previous=(redo?this.after:this.before).get(current.id)?.pop();
    if(!previous){throw new Error(redo?'没有可重做的操作。':'没有可撤销的操作。');}
    this.push(redo?this.before:this.after,current);
    return previous;
  }
}
