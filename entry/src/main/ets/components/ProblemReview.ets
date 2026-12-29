import { common } from '@kit.AbilityKit';
import { image } from '@kit.ImageKit';
import { util } from '@kit.ArkTS';
import { AppState, appState } from '../store/AppState';
import { pick, readDocument } from '../model/Files';
import { checkedProblem, pastedProblem, photoMime, PhotoTranscription, problemModel } from '../model/ProblemIntake';
import { Theme } from './Theme';

@ComponentV2
export struct ProblemReview {
  @Local app:AppState=appState();
  @Local values:string[]=['','','','','',''];
  @Local source:string='';
  @Local preview?:image.PixelMap;
  @Local ready:boolean=false;
  @Local reading:boolean=false;
  @Local working:boolean=false;
  @Local message:string='';
  @Local error:string='';
  @Local vision:string='';
  private url:string='';
  private owner:string='';
  private revision:number=0;
  private generation:number=0;
  private edits:number=0;
  private job:PhotoTranscription=new PhotoTranscription();

  aboutToAppear():void {
    this.owner=this.app.activeSessionId;
    this.revision=this.app.labRevision;
    try{this.vision=problemModel(this.app.backend.context.client.config);}
    catch(err){this.error=(err as Error).message;}
  }
  aboutToDisappear():void {
    this.generation++;
    this.job.cancel();
    this.url='';
    this.discard();
  }
  discard():void {
    const old=this.preview;
    this.preview=undefined;
    this.ready=false;
    if(old){old.release();}
  }
  current(g:number):boolean {
    return this.generation===g && this.app.problemOpen && this.owner===this.app.activeSessionId &&
      this.app.labRevision===this.revision && this.app.labGallery;
  }
  cancel():void {
    this.generation++;
    this.job.cancel();
    this.working=false;
    this.error='';
    this.message='已停止转写，保留现有输入。';
  }
  async choose():Promise<void> {
    if(this.working || this.reading){return;}
    const g=++this.generation;
    this.message='';this.error='';this.reading=true;
    try{
      const ctx=this.getUIContext().getHostContext() as common.UIAbilityContext;
      const uri=await pick(ctx,'题图|.png,.jpg,.jpeg,.webp');
      if(!uri || !this.current(g)){return;}
      this.discard();this.url='';
      const bytes=await readDocument(uri,4*1024*1024);
      if(!this.current(g)){return;}
      const mime=photoMime(bytes);
      const src=image.createImageSource(bytes.buffer as ArrayBuffer);
      try{
        const size=(await src.getImageInfo()).size;
        if(size.width<1 || size.height<1 || size.width*size.height>16000000){
          throw new Error('请先裁切题图，图片最多支持 1600 万像素。');
        }
        const ratio=Math.min(1,1800/Math.max(size.width,size.height));
        const map=await src.createPixelMap({desiredSize:{width:Math.max(1,Math.round(size.width*ratio)),
          height:Math.max(1,Math.round(size.height*ratio))}});
        if(!this.current(g)){await map.release();return;}
        this.preview=map;
        this.url='data:image/'+mime+';base64,'+new util.Base64Helper().encodeToStringSync(bytes);
        this.message='题图已在本机打开。请核对数字和负号。';
      }finally{await src.release();}
    }catch(err){
      if(this.current(g)){this.error='题图打开失败。'+(err as Error).message;}
    }finally{if(this.generation===g){this.reading=false;}}
  }
  clearImage():void {
    this.generation++;
    this.job.cancel();
    this.working=false;
    this.url='';this.discard();
    this.error='';this.message='已移除题图，保留现有输入。';
  }
  changed():void {this.edits++;this.error='';this.message='';}
  fill():void {
    try{
      const cells=pastedProblem(this.source);
      this.changed();this.values=cells;
      this.message='已填入草稿，请逐格核对矩阵和右端。';
    }catch(err){this.error=(err as Error).message;}
  }
  async transcribe():Promise<void> {
    if(!this.ready || !this.url || this.working || this.reading || !this.vision){return;}
    const g=++this.generation;
    const stamp=this.edits;
    this.working=true;this.error='';this.message='正在转写当前题图…';
    try{
      const result=await this.job.read(this.app.backend.context.client,this.url,this.vision);
      if(!this.current(g)){return;}
      if(this.edits!==stamp){this.message='转写期间你修改了输入，已保留你的内容。';return;}
      this.values=result;this.edits++;
      this.message='模型转写仅作草稿。请对照题图逐格核对，特别留意负号。';
    }catch(err){if(this.current(g)){this.error=(err as Error).message;this.message='';}}
    finally{if(this.generation===g){this.working=false;}}
  }
  commit():void {
    if(this.reading || this.working){return;}
    try{
      const next=checkedProblem(this.values);
      this.app.acceptProblem(next,this.owner,this.revision);
    }catch(err){this.error=(err as Error).message;}
  }
  @Builder
  filePane(){
    Column({space:10}){
      Row({space:8}){
        Text('原题图').fontSize(16).fontColor('#e0f2ff').fontWeight(FontWeight.Bold)
        Blank()
        if(this.preview){
          Button('移除').id('problem-remove').height(31).fontSize(12).fontColor('#d6eaf4')
            .backgroundColor('#1b3b51').onClick(()=>this.clearImage()).enabled(!this.reading && !this.working)
        }
        Button(this.reading?'读取中…':this.preview?'换一张':'选择图片').id('problem-pick')
          .height(32).fontSize(13).fontColor('#07303a').backgroundColor('#95efda').borderRadius(9)
          .enabled(!this.reading && !this.working).onClick(()=>{this.choose();})
      }.width('100%')
      Stack(){
        if(this.preview){
          Image(this.preview).width('100%').height('100%').objectFit(ImageFit.Contain)
            .id(this.ready?'problem-preview':'problem-decoding').draggable(false)
            .onComplete(()=>{this.ready=true;})
            .onError(()=>{this.ready=false;this.error='这张题图无法预览，请更换图片。';})
        }else{
          Column({space:8}){
            Text('对照题图录入数据').fontSize(16).fontColor('#d3eff2')
            Text('支持 PNG、JPEG 和 WebP，最大 4 MiB。').fontSize(12).fontColor('#b3cada')
            Text('没有题图也可以直接填写。').fontSize(12).fontColor('#b3cada')
          }.padding(12)
        }
      }.layoutWeight(1).width('100%').backgroundColor('#132f46').borderRadius(13).clip(true)
      if(this.vision){
        Button(this.working?'停止转写':'发送此图给 '+this.vision+' 转写').id('problem-ocr').height(33).fontSize(12)
          .padding({left:11,right:11}).borderRadius(9).fontColor('#cef4eb').backgroundColor('#1d4c59')
          .enabled(this.ready && !this.reading).onClick(()=>{if(this.working){this.cancel();}else{this.transcribe();}})
        Text('发送原图会消耗托管额度。只发送此图，不附带对话和文件。')
          .fontSize(12).lineHeight(17).fontColor('#b8cddd').width('100%')
      }else{
        Text('题图仅在本机预览。需要转写时，可先在工作台选择支持图片的问矩托管模型。')
          .fontSize(12).lineHeight(17).fontColor('#b8cddd').width('100%')
      }
    }.alignItems(HorizontalAlign.Start).padding(15).width('100%').height('100%').backgroundColor('#0d2236').borderRadius(16)
  }
  @Builder
  entryPane(){
    Column({space:10}){
      Text('核对系数与右端').fontSize(17).fontColor(Theme.ink).fontWeight(FontWeight.Bold)
      Text('每一行对应一个方程。可输入 −20 到 20 的整数、小数或分数。')
        .fontSize(13).fontColor(Theme.muted).lineHeight(19)
      Row({space:7}){
        TextInput({text:this.source,placeholder:'A=[[1,1],[2,-3]] b=[3,8]'}).id('problem-paste')
          .layoutWeight(1).fontSize(13).height(38).borderRadius(9).maxLength(257)
          .onChange((s:string)=>{this.source=s;this.changed();})
        Button('填入草稿').id('problem-fill').height(34).padding({left:10,right:10}).borderRadius(8)
          .backgroundColor('#ddf6ef').fontSize(13).fontColor('#006054').onClick(()=>this.fill())
      }.width('100%')
      Row({space:8}){
        Text('矩阵 A').fontSize(13).fontColor(Theme.muted).layoutWeight(2)
        Text('向量 b').fontSize(13).fontColor('#047863').layoutWeight(1).textAlign(TextAlign.Center)
      }.padding({top:5}).width('100%')
      ForEach([0,1],(i:number)=>{
        Row({space:7}){
          ForEach([0,1,2],(j:number)=>{
            TextInput({text:this.values[3*i+j],placeholder:(j===2?'b':'a')+(i+1)+(j===2?'':String(j+1))})
              .id('problem-cell-'+(3*i+j)).height(41).layoutWeight(1).fontSize(16)
              .textAlign(TextAlign.Center).padding({left:5,right:5}).borderRadius(9).maxLength(44)
              .backgroundColor(j===2?'#e5f5ef':'#f0f4f9')
              .onChange((s:string)=>{this.values[3*i+j]=s;this.changed();})
          })
        }.width('100%')
      })
      Text('确认后更新本会话的最小二乘实验，可撤销。只保存核对后的数值。')
        .fontSize(12).fontColor(Theme.muted).lineHeight(18).padding({top:3})
    }.alignItems(HorizontalAlign.Start).width('100%').padding({left:4,right:4,bottom:8})
  }
  build(){
    Stack(){
      Column().width('100%').height('100%').backgroundColor('#88091c2c').hitTestBehavior(HitTestMode.Block)
      Column({space:this.app.height<550?8:15}){
        Row({space:9}){
          Text('从题图录入并核对').fontSize(20).fontColor(Theme.ink).fontWeight(FontWeight.Bold)
          Blank()
          Button('取消').id('problem-cancel').height(33).fontSize(13).fontColor(Theme.muted)
            .backgroundColor(Theme.paper).keyboardShortcut(FunctionKey.ESC,[],()=>{this.app.problemOpen=false;})
            .onClick(()=>{this.app.problemOpen=false;})
        }.width('100%')
        if(this.app.width>=725){
          Row({space:22}){
            Column(){this.filePane()}.layoutWeight(1.09).height('100%')
            Scroll(){this.entryPane()}.layoutWeight(1).height('100%').align(Alignment.Top).scrollBar(BarState.Auto)
          }.width('100%').layoutWeight(1)
        }else{
          Scroll(){
            Column({space:15}){
              Column(){this.filePane()}.height(265).width('100%')
              this.entryPane()
            }.width('100%')
          }.width('100%').layoutWeight(1).align(Alignment.Top)
        }
        Row({space:8}){
          Text(this.error||this.message).id('problem-message').layoutWeight(1).fontSize(13).lineHeight(18)
            .fontColor(this.error?'#a5361f':'#166952')
          Button('确认数值并开始实验').id('problem-confirm').height(38).fontColor(Color.White)
            .fontSize(14).backgroundColor(Theme.blue).borderRadius(10).enabled(!this.working && !this.reading)
            .onClick(()=>this.commit())
        }.width('100%')
      }.width('94%').height('92%').constraintSize({maxWidth:940,maxHeight:560})
        .padding(this.app.height<550?13:23).backgroundColor(Color.White).borderRadius(22)
    }.width('100%').height('100%')
  }
}
