import {CopyAction} from './CopyAction';
import {StudioMessage} from '../store/StudioMessage';
import {localizedMessage} from '../model/ToolPresentation';
import {Theme,Action,Tag} from './Theme';
@ComponentV2
export struct ReasoningBlock {
  @Param @Require msg:StudioMessage;
  @Local expanded:boolean=false;
  private userToggled:boolean=false;
  @Monitor('msg.running') finished():void{
    if(!this.msg.running && !this.userToggled){this.expanded=false;}
  }
  latestHint():string{
    if(!this.msg.reasoning){return '';}
    const lines=this.msg.reasoning.split('\n').map((s:string)=>s.trim()).filter((s:string)=>s.length>0);
    if(!lines.length){return '';}
    const last=localizedMessage(lines[lines.length-1]);
    return last.length>42 ? last.slice(0,42)+'…' : last;
  }
  build(){
    Column({space:6}){
      Row({space:6}){
        Text('●').fontColor(Theme.cyan).opacity(this.msg.running ? .55+.4*Math.sin(this.msg.elapsed*5) : .8).fontSize(10)
        Text(this.expanded ? '▾  推理过程' : '▸  推理过程').fontWeight(FontWeight.Medium).fontSize(13)
        Text(this.msg.elapsed.toFixed(1)+' s   ≈ '+Math.ceil(this.msg.reasoning.length/2)+' tokens').fontColor(Theme.muted).fontSize(11)
        if(!this.expanded && this.msg.running && this.latestHint()){
          Text(this.latestHint()).layoutWeight(1).maxLines(1).textOverflow({overflow:TextOverflow.Ellipsis}).fontSize(11).fontColor('#5b748c')
        }else{
          Blank()
        }
        if(this.msg.reasoning){CopyAction({value:this.msg.reasoning})}
      }.width('100%').onClick(()=>{this.userToggled=true;this.expanded=!this.expanded;})
      if(this.expanded){
        ForEach(['物理环境感知','精确符号判定','秩-零度定理检验','定理推演'],(label:string)=>{
          if(this.msg.reasoning.includes(label)){Tag({label:'['+label+']'})}
        })
        Text(localizedMessage(this.msg.reasoning) || '等待模型返回推理内容…').fontSize(13).lineHeight(20).fontColor(Theme.muted)
      }
    }.width('100%').alignItems(HorizontalAlign.Start).padding(10).backgroundColor(Theme.paper).borderRadius(9)
  }
}
