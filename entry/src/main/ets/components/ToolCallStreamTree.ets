import {AppState,appState} from '../store/AppState';
import {StudioMessage} from '../store/StudioMessage';
import {localizedMessage,toolLabel} from '../model/ToolPresentation';
import {ToolNode} from '../model/StudioGeometry';
import {Theme,Action} from './Theme';
import {common} from '@kit.AbilityKit';
import {StudioFiles} from '../model/StudioFiles';
@ComponentV2
export struct ToolCallStreamTree {
  @Param @Require msg:StudioMessage;
  private app:AppState=appState();
  @Local opened:string='';
  @Local groupCollapsed:boolean=false;
  completedCount():number{return this.msg.nodes.filter((n:ToolNode)=>n.state==='completed').length;}
  build(){
    Column({space:7}){
      if(this.msg.nodes.length>=2){
        Row({space:6}){
          Text(this.groupCollapsed ? '▸' : '▾').fontSize(11).fontColor(Theme.blue)
          Text('工具执行链 · '+this.completedCount()+'/'+this.msg.nodes.length+' 步').fontSize(12).fontWeight(FontWeight.Medium).fontColor(Theme.blue).layoutWeight(1)
        }.width('100%').padding({left:8,right:8,top:5,bottom:5}).backgroundColor('#eef7fc').borderRadius(7)
          .onClick(()=>{this.groupCollapsed=!this.groupCollapsed;})
      }
      if(!this.groupCollapsed){
      ForEach(this.msg.nodes,(n:ToolNode)=>{
        Column({space:6}){
          Row({space:6}){
            if(n.state==='started'){LoadingProgress().width(15).height(15).color(Theme.blue)}
            else{Text(n.state==='completed' ? '✓' : n.state==='simulated' ? '模拟' : '⚠').fontColor(n.state==='completed' ? Theme.emerald : Theme.amber)}
            Text(toolLabel(n.name)).layoutWeight(1).fontSize(13).fontWeight(FontWeight.Medium).fontColor(Theme.ink)
            Text(this.opened===n.id ? '▴' : '▾').fontColor(Theme.muted)
          }.width('100%').onClick(()=>{this.opened=this.opened===n.id ? '' : n.id;})
          Text(n.summary || (n.state==='started' ? '正在执行…' : n.state==='completed' ? '已完成' : '执行失败')).maxLines(2).textOverflow({overflow:TextOverflow.Ellipsis}).fontSize(11).fontColor(Theme.muted)
          if(this.opened===n.id){
            Scroll(){
              Text('参数\n'+n.args+'\n\n返回值\n'+localizedMessage(n.result || '等待返回…')).fontSize(12).fontFamily('monospace').fontColor('#cee7eb')
                .copyOption(CopyOptions.LocalDevice).width('100%').padding(10)
            }.width('100%').constraintSize({maxHeight:220}).align(Alignment.TopStart).backgroundColor(Theme.canvas).borderRadius(7)
          }
          if(n.state==='completed' && n.name==='execute_code_sandbox'){
            Text('代码实验').fontSize(12).fontColor(Theme.blue)
            Text(n.code).fontFamily('monospace').fontSize(12).maxLines(6)
            Flex({wrap:FlexWrap.Wrap}){
              Action({label:'▶ 运行预览',small:true,run:()=>this.app.runner(n.code,n.language)})
              Action({label:'存入工作区',small:true,run:()=>this.app.saveCodeToWorkspace(n.code,n.language)})
              if(n.language==='html' || n.language==='svg' || /\b(?:document|window|HTMLCanvasElement|requestAnimationFrame)\b/.test(n.code)){
                Action({label:'在画幅查看',small:true,run:()=>this.app.projectCode(n.code,n.language)})
              }
            }
          }
          if(n.artifactIndex>=0 && this.app.artifacts[n.artifactIndex]){
            Text(this.app.artifacts[n.artifactIndex].title).fontSize(12).fontColor(Theme.blue)
            Flex({wrap:FlexWrap.Wrap}){
              Action({label:'Artifact 独立展台',small:true,run:()=>this.app.project(n.artifactIndex,'artifact')})
              if(this.app.artifacts[n.artifactIndex].url){Action({label:'叠图映射',small:true,run:()=>this.app.project(n.artifactIndex,'overlay')})
              Action({label:'保存图片',small:true,run:()=>{new StudioFiles(this.app,this.getUIContext().getHostContext() as common.UIAbilityContext).action('image','生成图像',this.app.artifacts[n.artifactIndex].url);}})}
            }
          }
        }.width('100%').alignItems(HorizontalAlign.Start).padding({left:10,top:3,bottom:3}).border({width:{left:2},color:'#b2def1'})
      },(n:ToolNode)=>n.id)
      }
    }.width('100%')
  }
}
