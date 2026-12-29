import {ToolNode} from '../model/StudioGeometry';
import {visibleAnswer} from '../model/MessageBlocks';
import { SavedTurn } from './SessionRepository';
@ObservedV2
export class StudioMessage {
  id:string;
  frameIndex?:number;
  role:string;
  query:string;
  images:string[];
  @Trace text:string='';
  @Trace reasoning:string='';
  @Trace banner:string='';
  @Trace mode:string='';
  @Trace running:boolean=false;
  @Trace elapsed:number=0;
  @Trace nodes:ToolNode[]=[];
  @Trace approval:string='';
  @Trace parameters:string='';
  save():SavedTurn {
    return {id:this.id,frameIndex:this.frameIndex,role:this.role,content:this.text,query:this.query,images:this.images,reasoning:this.reasoning,
      mode:this.mode,banner:this.banner,elapsed:this.elapsed,nodes:this.nodes};
  }
  static restore(row:SavedTurn,index:number,query:string):StudioMessage {
    const m=new StudioMessage(row.id ?? 'history-'+index,row.role,row.query ?? query,row.images ?? []);
    m.frameIndex=row.frameIndex;
    m.text=row.role==='assistant' ? visibleAnswer(row.content) : row.content;
    m.reasoning=row.reasoning ?? '';m.mode=row.mode ?? '';m.banner=row.banner ?? '';
    if(row.role==='assistant' && row.content.trim() && !m.text){m.mode='unavailable';m.banner='模型仅返回了未执行的工具指令，请重试。';}
    m.elapsed=row.elapsed ?? 0;m.nodes=row.nodes ?? [];return m;
  }
  constructor(id:string,role:string,query:string,images:string[]) {
    this.id=id;this.role=role;this.query=query;this.images=images.slice();
    if(role==='user'){this.text=query;}
  }
}
