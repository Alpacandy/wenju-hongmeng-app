import {common} from '@kit.AbilityKit';
import {CopyAction} from './CopyAction';
import {AppState,appState} from '../store/AppState';
import {Artifact} from '../model/StudioGeometry';
import {StudioFiles} from '../model/StudioFiles';
import {artifactTitle,InlinePart,inlineParts,MessageBlock,renderBlocks,runnable,visibleAnswer} from '../model/MessageBlocks';
import {Theme,Action,Tag} from './Theme';
import {localizedMessage} from '../model/ToolPresentation';
import {FormulaWeb} from './FormulaWeb';

@ComponentV2
struct CodeCard {
  @Param @Require block:MessageBlock;
  @Param streaming:boolean=false;
  @Local expanded:boolean=false;
  private app:AppState=appState();
  save():void{
    const ext=this.block.language==='javascript' ? 'js' : this.block.language==='python' ? 'py' : this.block.language.replace(/[^a-z0-9]/g,'') || 'txt';
    new StudioFiles(this.app,this.getUIContext().getHostContext() as common.UIAbilityContext).action('text','实验代码.'+ext,this.block.body);
  }
  build(){
    Column({space:8}){
      Row({space:8}){
        Text(artifactTitle(this.block.body,this.block.language)).layoutWeight(1).maxLines(2).fontWeight(FontWeight.Bold).fontColor(Theme.ink).fontSize(15)
        Tag({label:this.block.language || '文本'})
      }.width('100%')
      if(!this.streaming){
        Flex({wrap:FlexWrap.Wrap}){
          if(runnable(this.block.language)){
            Action({label:'在画幅查看',actionId:'card-project',small:true,fill:Theme.blue,ink:'#ffffff',run:()=>this.app.projectCode(this.block.body,this.block.language)})
            Action({label:'▶ 运行预览',small:true,run:()=>this.app.runner(this.block.body,this.block.language)})
            Action({label:'存入工作区',small:true,run:()=>this.app.saveCodeToWorkspace(this.block.body,this.block.language,artifactTitle(this.block.body,this.block.language))})
            Action({label:this.expanded ? '收起源码' : '查看源码',actionId:'card-source',small:true,run:()=>{this.expanded=!this.expanded;}})
          }
          CopyAction({value:this.block.body})
          Action({label:'下载',small:true,run:()=>this.save()})
        }.width('100%')
      }else{Text('正在生成作品…').fontSize(12).fontColor(Theme.muted)}
      if(this.expanded || !runnable(this.block.language)){
        Scroll(){
          Text(this.block.body).width('100%').padding(10).fontSize(13).fontFamily('monospace').fontColor('#e1eef9').copyOption(CopyOptions.LocalDevice)
        }.width('100%').constraintSize({maxHeight:240}).align(Alignment.TopStart).borderRadius(8).backgroundColor(Theme.canvas)
      }
    }.id('artifact-chat-card').alignItems(HorizontalAlign.Start).padding(12).width('100%').borderRadius(12)
      .backgroundColor('#f4f9fc').border({width:1,color:'#cde4ef'})
  }
}
@ComponentV2
struct ChatImageCard {
  @Param url:string='';
  @Param caption:string='生成图像';
  @Local valid:boolean=true;
  private app:AppState=appState();
  matchedIndex():number {
    return this.app.artifacts.findIndex((a:Artifact)=>a.url===this.url);
  }
  fallbackArtifact():number {
    for(let i=this.app.artifacts.length-1;i>=0;i--){
      if(this.app.artifacts[i].url){return i;}
    }
    return -1;
  }
  build(){
    Column({space:6}){
      if(this.valid){
        Image(this.url).width('100%').constraintSize({maxHeight:220}).objectFit(ImageFit.Contain).borderRadius(8)
          .backgroundColor('#eaf2f8').onError(()=>{this.valid=false;}).onClick(()=>{this.app.previewImageUrl=this.url;})
      }
      Row({space:6}){
        Text(this.caption).fontSize(12).fontColor(Theme.muted).layoutWeight(1).maxLines(1).textOverflow({overflow:TextOverflow.Ellipsis})
        if(this.valid){
          Action({label:'在画幅查看',small:true,run:()=>{
            const idx=this.matchedIndex();
            if(idx>=0){this.app.project(idx,'artifact');}else{this.app.addArtifact(this.url,this.caption,'');}
          }})
          Action({label:'查看大图',small:true,run:()=>{this.app.previewImageUrl=this.url;}})
        }else if(this.fallbackArtifact()>=0){
          Action({label:'在画幅查看',small:true,run:()=>{this.app.project(this.fallbackArtifact(),'artifact');}})
        }
      }.width('100%')
    }.padding(10).width('100%').borderRadius(10).backgroundColor('#f4f9fc').border({width:1,color:'#cde4ef'})
  }
}
@ComponentV2
export struct MessageRenderer {
  @Param text:string='';
  @Param streaming:boolean=false;
  private app:AppState=appState();
  open(url:string):void{
    const ctx=this.getUIContext().getHostContext() as common.UIAbilityContext;
    ctx.openLink(url).catch(()=>{this.app.notice='无法打开链接。';});
  }
  @Computed get blocks():MessageBlock[]{
    const text=visibleAnswer(this.text);
    if(!this.streaming){return renderBlocks(text);}
    const start=text.search(/\x60\x60\x60|<(?:!doctype\s+html|html|svg)\b/i);
    if(start<0){return [{kind:'text',body:localizedMessage(text),language:''}];}
    const visible:MessageBlock[]=[];
    if(start>0){visible.push({kind:'text',body:localizedMessage(text.slice(0,start)),language:''});}
    visible.push({kind:'pending',body:'正在生成作品…',language:''});return visible;
  }
  @Builder
  prose(body:string,heading:boolean=false){
    Text(){
      ForEach(inlineParts(body),(p:InlinePart)=>{
        if(p.kind==='link'){
          Span(p.text).fontColor(Theme.blue).decoration({type:TextDecorationType.Underline}).onClick(()=>this.open(p.url))
        }else{
          Span(p.text).fontWeight(heading || p.kind==='bold' ? FontWeight.Bold : FontWeight.Normal)
            .fontStyle(p.kind==='italic' ? FontStyle.Italic : FontStyle.Normal)
            .fontFamily(p.kind==='code' ? 'monospace' : 'sans-serif').fontColor(p.kind==='code' ? '#046779' : Theme.ink)
        }
      },(p:InlinePart,i:number)=>i+'|'+p.text)
    }.fontSize(heading ? 17 : 14).lineHeight(23).width('100%').copyOption(CopyOptions.LocalDevice)
  }
  cleanTableCell(cell:string):string{
    return cell.trim().replace(/\$([^$]+)\$/g,(_m:string,inner:string):string=>{
      return inner
        .replace(/\\times\b/g,'×').replace(/\\cdot\b/g,'·').replace(/\\lambda\b/g,'λ')
        .replace(/\\alpha\b/g,'α').replace(/\\beta\b/g,'β').replace(/\\theta\b/g,'θ')
        .replace(/\\subseteq\b/g,'⊆').replace(/\\subset\b/g,'⊂').replace(/\\in\b/g,'∈')
        .replace(/\\le\b/g,'≤').replace(/\\ge\b/g,'≥').replace(/\\ne\b/g,'≠')
        .replace(/\\mathbb\{R\}/g,'ℝ').replace(/\^\{?T\}?/g,'ᵀ').replace(/\^2\b/g,'²')
        .replace(/\\operatorname\{([^}]+)\}/g,'$1').replace(/\\mathrm\{([^}]+)\}/g,'$1')
        .trim();
    });
  }
  @Builder
  table(body:string){
    Scroll(){
      Column(){
        ForEach(body.split('\n').filter((r:string)=>!/^\|[\s:|\-]+\|$/.test(r)),(r:string,i:number)=>{
          Row(){
            ForEach(r.slice(1,-1).split('|'),(cell:string)=>{
              Column(){this.prose(this.cleanTableCell(cell),i===0)}.width(132).padding(6).alignItems(HorizontalAlign.Start)
            },(cell:string,j:number)=>j+'|'+cell)
          }.backgroundColor(i===0 ? '#e6f2fa' : '#f8fbfd').border({width:{bottom:1},color:Theme.line})
        },(r:string,i:number)=>i+'|'+r)
      }
    }.scrollable(ScrollDirection.Horizontal).width('100%').align(Alignment.Start)
  }
  build(){
    Column({space:7}){
      ForEach(this.blocks,(b:MessageBlock)=>{
        if(b.kind==='rich' || b.kind==='math' || b.kind==='mixed' || b.kind==='heading_math'){
          FormulaWeb({latex:b.kind==='heading_math' ? '## '+b.body : b.body,mixed:true,displayMode:false,autoHeight:true,textHex:Theme.ink,fontSizePx:b.kind==='heading_math' ? 16 : 14,
            cardHeight:Math.max(44,Math.min(500,Math.ceil(b.body.length/30)*24+32))})
        }else if(b.kind==='quote_math'){
          Column(){
            FormulaWeb({latex:b.body,mixed:true,displayMode:false,autoHeight:true,bgHex:'#f3f8fb',textHex:Theme.ink,fontSizePx:14,cardHeight:64})
          }.width('100%').padding(6).border({width:{left:3},color:'#86bdd5'}).backgroundColor('#f3f8fb')
        }else if(b.kind==='code'){CodeCard({block:b,streaming:this.streaming})}
        else if(b.kind==='image'){ChatImageCard({url:b.body,caption:b.language})}
        else if(b.kind==='pending'){Text(b.body).fontSize(13).fontColor(Theme.blue).padding(10)}
        else if(b.kind==='table'){this.table(b.body)}
        else if(b.kind==='quote'){
          Column(){this.prose(b.body)}.width('100%').padding(8).border({width:{left:3},color:'#86bdd5'}).backgroundColor('#f3f8fb')
        }else{this.prose(b.body,b.kind==='heading')}
      },(b:MessageBlock,i:number)=>i+'|'+b.kind)
    }.width('100%').alignItems(HorizontalAlign.Start)
  }
}
