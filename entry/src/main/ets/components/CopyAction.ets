import {pasteboard} from '@kit.BasicServicesKit';
import {appState} from '../store/AppState';
import {Action} from './Theme';

@ComponentV2
export struct CopyAction {
  @Param value:string='';
  @Param actionId:string='';
  @Local copied:boolean=false;
  private timer:number=-1;
  aboutToDisappear():void{clearTimeout(this.timer);}
  async copy():Promise<void>{
    try{
      const board=pasteboard.getSystemPasteboard();
      await board.setData(pasteboard.createData(pasteboard.MIMETYPE_TEXT_PLAIN,this.value));
      clearTimeout(this.timer);this.copied=true;appState().notice='✓ 已复制';
      this.timer=setTimeout(()=>{this.copied=false;},15000);
    }catch(err){appState().notice='复制失败 · '+(err as Error).message;}
  }
  build(){Action({label:this.copied ? '✓ 已复制' : '复制',small:true,actionId:this.actionId,run:()=>{this.copy();}})}
}
