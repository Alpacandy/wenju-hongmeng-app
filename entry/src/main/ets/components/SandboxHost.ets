import { webview } from '@kit.ArkWeb';
import { AppState, appState } from '../store/AppState';
import { SandboxPort } from '../model/Types';

interface WorkerReply {stdout?:string;result?:Object | null;error?:string;}
class NativeSandbox implements SandboxPort {
  controller?:webview.WebviewController;
  ready:boolean=false;
  serial:number=0;
  activate:()=>void;
  constructor(activate:()=>void){this.activate=activate;}
  async runJavaScript(code:string,timeoutMs:number):Promise<string[]> {
    if(!this.controller){this.controller=new webview.WebviewController();}
    this.activate();
    const end=Date.now()+timeoutMs;
    while(!this.ready && Date.now()<end){await new Promise<void>((r)=>{setTimeout(r,15);});}
    if(!this.ready){throw new Error('沙箱尚未就绪');}
    const id=String(++this.serial);
    await this.controller.runJavaScript('nativeExecute('+JSON.stringify(id)+','+JSON.stringify(code)+','+Math.max(1,end-Date.now()-35)+')');
    while(Date.now()<end){
      const json=await this.controller.runJavaScript('nativeResult('+JSON.stringify(id)+')');
      if(json && json!=='null' && json!=='""'){
        let decoded:Object | null=JSON.parse(json) as Object | null;
        if(typeof decoded==='string'){decoded=decoded ? JSON.parse(decoded) as Object : null;}
        if(decoded && typeof decoded==='object'){
          const reply=decoded as WorkerReply;
          if(reply.error){throw new Error(reply.error);}
          const out:string[]=reply.stdout ? reply.stdout.split('\n') : [];
          if(reply.result!==undefined && reply.result!==null){
            const repr=typeof reply.result==='string' ? reply.result : JSON.stringify(reply.result);
            if(repr && (!out.length || out[out.length-1]!==repr)){out.push(repr);}
          }
          return out;
        }
      }
      await new Promise<void>((r)=>{setTimeout(r,12);});
    }
    throw new Error('代码执行超时');
  }
}
@ComponentV2
export struct SandboxHost {
  private app:AppState=appState();
  @Local needed:boolean=false;
  private port:NativeSandbox=new NativeSandbox(()=>{this.needed=true;});
  aboutToAppear():void {this.app.backend.context.sandbox=this.port;}
  aboutToDisappear():void {this.port.ready=false;this.app.backend.context.sandbox=undefined;}
  build(){
    if(this.needed){Web({src:'resource://rawfile/site/harmony/isolated.html',controller:this.port.controller!})
      .fileAccess(false).blockNetwork(true).domStorageAccess(false).javaScriptAccess(true)
      .onPageEnd(()=>{this.port.ready=true;}).width(1).height(1).opacity(0).hitTestBehavior(HitTestMode.None)}
  }
}
