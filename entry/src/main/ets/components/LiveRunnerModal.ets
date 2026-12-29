import {common} from '@kit.AbilityKit';
import {AppState,appState} from '../store/AppState';
import {Action,Tag} from './Theme';
import {CopyAction} from './CopyAction';
import {ArtifactPreview} from './ArtifactPreview';
import {StudioFiles} from '../model/StudioFiles';
@ComponentV2
export struct LiveRunnerModal {
  private app:AppState=appState();
  @Local revision:number=0;
  @Local zoomMode:number=0;
  @Local expanded:boolean=false;
  @Local ready:boolean=false;
  @Local description:string='';
  private zoomLevels:number[]=[0,1,1.5,2];
  files():StudioFiles{return new StudioFiles(this.app,this.getUIContext().getHostContext() as common.UIAbilityContext);}
  zoomLabel():string{
    if(this.zoomMode===0){return '缩放 · 适应';}
    return '缩放 · '+Math.round(this.zoomMode*100)+'%';
  }
  cycleZoom():void{
    const idx=this.zoomLevels.indexOf(this.zoomMode);
    this.zoomMode=this.zoomLevels[(idx+1)%this.zoomLevels.length];
  }
  saveCode():void{
    const ext=this.app.liveRunnerLang==='javascript' ? 'js' : this.app.liveRunnerLang==='python' ? 'py' : this.app.liveRunnerLang.replace(/[^a-z0-9]/g,'') || 'txt';
    this.files().action('text','实验作品.'+ext,this.app.liveRunnerCode);
  }
  focusClose():void{
    try{this.getUIContext().getFocusController().requestFocus('runner-close');}catch(_err){}
  }
  build(){
    Stack(){
      Column().width('100%').height('100%').backgroundColor('#770d1726').onClick(()=>{this.app.liveRunnerOpen=false;})
      Column({space:10}){
        Row({space:8}){
          Text('代码运行预览').fontWeight(FontWeight.Bold)
          Tag({label:this.app.liveRunnerLang})
          if(this.ready){Text('✓ 预览已渲染').id('runner-preview-ready').accessibilityDescription(this.description).fontSize(12).fontColor('#16815e')}
          Blank()
          Action({label:this.zoomLabel(),actionId:'runner-zoom',run:()=>{this.cycleZoom();}})
          CopyAction({value:this.app.liveRunnerCode,actionId:'runner-copy'})
          Action({label:'保存文件',actionId:'runner-save',run:()=>{this.saveCode();}})
          Action({label:this.expanded ? '还原窗口' : '全屏',run:()=>{this.expanded=!this.expanded;this.focusClose();}})
          Action({label:'刷新运行',run:()=>{this.revision++;}})
          Button('关闭').id('runner-close').focusable(true).defaultFocus(true).keyboardShortcut(FunctionKey.ESC,[],()=>{this.app.liveRunnerOpen=false;})
            .onClick(()=>{this.app.liveRunnerOpen=false;}).height(34)
        }.width('100%')
        Stack(){ArtifactPreview({magnified:this.zoomMode>=1.5,zoomScale:this.zoomMode,language:this.app.liveRunnerLang,source:this.app.liveRunnerCode,revision:this.revision,
          status:(ok:boolean,detail:string)=>{this.ready=ok;this.description=detail;}})}.layoutWeight(1).width('100%')
      }.width(this.expanded ? '100%' : '92%').height(this.expanded ? '100%' : '88%').padding(16).backgroundColor(Color.White).borderRadius(18)
    }.width('100%').height('100%').focusable(true).onAppear(()=>{this.focusClose();})
      .onKeyEvent((e:KeyEvent)=>{if(e.type===KeyType.Down && e.keyCode===2070){this.app.liveRunnerOpen=false;return true;}return false;})
  }
}
