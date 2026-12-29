import {webview} from '@kit.ArkWeb';
import {AppState,appState} from '../store/AppState';
import {runPython} from '../service/RestrictedPython';
import {Theme} from './Theme';

interface PreviewStatus {state:string;text:string;}
@ComponentV2
export struct ArtifactPreview {
  @Param source:string='';
  @Param language:string='';
  @Param revision:number=0;
  @Param magnified:boolean=false;
  @Param zoomScale:number=0;
  @Param prefix:string='runner';
  @Event status:(ready:boolean,text:string)=>void=()=>{};
  private app:AppState=appState();
  private pageLoaded:boolean=false;
  @Monitor('source','language','revision') changed():void{this.run();}
  private controller:webview.WebviewController=new webview.WebviewController();
  @Local stdout:string='';
  @Local failed:boolean=false;
  @Local previewText:string='';
  @Local previewError:string='';
  private previewGeneration:number=0;
  private previewPort?:webview.WebMessagePort;
  private deadline:number=-1;
  closePort():void {
    clearTimeout(this.deadline);
    if(this.previewPort){
      try{this.previewPort.close();}catch(err){this.app.notice=(err as Error).message;}
      this.previewPort=undefined;
    }
  }
  @Monitor('magnified','zoomScale')
  applyZoom():void{
    const scale=this.zoomScale>0 ? this.zoomScale : this.magnified ? 1.5 : 1;
    if(!this.python() && this.pageLoaded && this.previewPort){
      try{this.previewPort.postMessageEvent(JSON.stringify({zoom:scale}));}
      catch(err){this.app.notice='缩放失败 · '+(err as Error).message;}
    }
  }
  python():boolean{return ['py','python'].includes(this.language);}

  aboutToAppear():void{if(this.python()){this.run();}}
  aboutToDisappear():void{this.previewGeneration++;this.closePort();}
  run():void{
    if(this.python()){
      this.previewGeneration++;this.closePort();this.previewError='';this.failed=false;
      try{this.stdout=runPython(this.source,1000).join('\n') || '运行完成，无标准输出。';}
      catch(err){this.failed=true;this.stdout='执行失败 · '+(err as Error).message;}
      this.status(!this.failed,this.stdout);return;
    }
    if(!this.pageLoaded){return;}
    this.closePort();this.status(false,'');
    this.previewText='';this.previewError='';
    const generation=++this.previewGeneration;
    try{
      const ports=this.controller.createWebMessagePorts();
      this.previewPort=ports[0];
      ports[0].onMessageEvent((message:webview.WebMessage)=>{
        if(generation!==this.previewGeneration){return;}
        clearTimeout(this.deadline);
        try{
          if(typeof message!=='string'){throw new Error('预览返回了无效消息');}
          const result=JSON.parse(message) as PreviewStatus;
          if(result.state!=='ready'){throw new Error(result.text || '预览执行失败');}
          this.previewText=result.text;this.status(true,result.text);this.applyZoom();
        }catch(err){this.previewError='预览失败 · '+(err as Error).message;this.status(false,this.previewError);}
      });
      this.controller.postMessage('wenju-preview',[ports[1]],'*');
      ports[0].postMessageEvent(JSON.stringify({language:this.language,code:this.source}));
      this.deadline=setTimeout(()=>{
        if(generation===this.previewGeneration){this.closePort();this.previewError='预览页面未响应，请刷新后重试。';this.status(false,this.previewError);}
      },12000);
    }catch(err){this.closePort();this.previewError='预览初始化失败 · '+(err as Error).message;this.status(false,this.previewError);}
  }
  build(){
    Stack(){
        if(this.python()){
          Scroll(){Text(this.stdout).id(this.prefix+'-stdout-python').fontFamily('monospace').fontSize(this.zoomScale>=2 ? 24 : this.magnified ? 22 : 15).fontColor(this.failed ? '#ffad9f' : '#d6efe7')
            .width('100%').padding(16).copyOption(CopyOptions.LocalDevice)}
            .align(Alignment.TopStart).backgroundColor(Theme.canvas).borderRadius(10).height('100%').width('100%')
        }else{
          Web({src:'resource://rawfile/site/harmony/isolated.html',controller:this.controller,renderMode:RenderMode.SYNC_RENDER}).id(this.prefix+'-web-preview')
            .accessibilityDescription(this.previewText).backgroundColor(Theme.canvas)
            .fileAccess(false).domStorageAccess(false).blockNetwork(true).javaScriptAccess(true)
            .onDisAppear(()=>{this.pageLoaded=false;}).onPageEnd(()=>{this.pageLoaded=true;this.run();}).height('100%').width('100%').borderRadius(10).clip(true)
        }
      if(this.previewError){Text(this.previewError).id(this.prefix+'-preview-error').copyOption(CopyOptions.LocalDevice).padding(12).borderRadius(8).margin(10).align(Alignment.BottomStart).backgroundColor('#fff0ed').fontColor('#9b3226')}
    }.width('100%').height('100%')
  }
}
