import { AppState,appState } from '../store/AppState';
import { LabSpec, LabEntry, copyLab, newEntry, specFor, formatTick } from '../model/Labs';
import { labReading, Reading } from '../model/LabReadings';
import { angularTick, pickFace, spherePick, solidFrame } from '../model/LabProjection';
import { clamp } from '../model/StudioGeometry';
import { LabFields } from './LabFields';
import { LabSurface } from './LabSurface';

@ComponentV2
export struct VisualLab {
  @Local app:AppState=appState();
  @Param shortPanel:boolean=false;
  @Local editing:boolean=false;
  @Local errorLabel:string='';
  private start:LabEntry=newEntry('rank');
  private w:number=1;
  private h:number=1;
  private dragSession:string='';
  @Param @Require e:LabEntry;
  @Computed get spec():LabSpec {return specFor(this.e.id);}
  @Computed get info():Reading {return labReading(this.e);}
  @Monitor('app.activeSessionId','app.labFocus') changed():void {this.stop();this.editing=false;}
  aboutToDisappear():void {this.stop();}
  stop(pause:boolean=false):void {this.app.finishMotion(pause);}
  move(t:number,save:boolean=true):void {
    this.stop();
    const item=copyLab(this.e);
    item.tick=clamp(Math.round(t),this.spec.min,this.spec.max);this.app.editLab(item,save);
  }
  play():void {this.app.toggleMotion();}
  reset():void {
    this.stop();this.app.editLab(newEntry(this.e.id));
  }
  rotatable():boolean {return ['rank','cube','sphere','linear3d'].includes(this.e.id);}
  click(x:number,y:number):void {
    this.stop();
    const item=copyLab(this.e);
    if(item.id==='cube'){
      const i=pickFace(x,y,solidFrame(item,this.w,this.h));
      if(i>=0){item.values=[String(i)];this.app.editLab(item);}
    }else if(item.id==='sphere'){
      const point=spherePick(x,y,this.w,this.h,item);
      if(point.length){item.values=point.map((v:number)=>v.toFixed(8));this.app.editLab(item);}
    }else if(['walk','basis','eigen','svd'].includes(item.id)){
      this.move(angularTick(x,y,this.w,this.h,item.id,item.tick));
    }
  }
  drag(event:GestureEvent):void {
    if(this.dragSession!==this.app.activeSessionId || this.start.id!==this.e.id){return;}
    if(this.rotatable()){
      const item=copyLab(this.start);
      item.yaw=(item.yaw+event.offsetX*.012)%(Math.PI*2);
      item.pitch=clamp(item.pitch+event.offsetY*.01,-1.35,1.35);this.app.editLab(item,false);
    }else if(['walk','basis','eigen','svd'].includes(this.e.id)){
      const f=event.fingerList[0];
      if(f){this.move(angularTick(f.localX,f.localY,this.w,this.h,this.e.id,this.e.tick),false);}
    }else{
      const scale=this.e.id==='mirror'?240:this.e.id==='mountain'?160:this.spec.max-this.spec.min;
      this.move(this.start.tick+event.offsetX*scale/this.w,false);
    }
  }
  why():void{
    this.stop(true);this.app.saveNow();
    this.getUIContext().showAlertDialog({title:this.spec.concept,message:this.spec.reason,confirm:{value:'回到实验',action:()=>{}}});
  }
  @Builder
  chip(label:string,id:string,run:()=>void){
    Button(label).id(id).height(this.shortPanel?27:30).borderRadius(8).fontSize(12)
      .padding({left:this.shortPanel?7:10,right:this.shortPanel?7:10}).margin(this.shortPanel?2:0)
      .fontColor('#e2f3fa').backgroundColor('#1b384f').onClick(run)
  }
  @Builder
  diagram(){
    Stack(){
      LabSurface({entry:this.e,onErrorValue:(value:string)=>{this.errorLabel=value;}})
    }.width('100%').layoutWeight(1).borderRadius(15).clip(true).id('lab-map')
      .onSizeChange((old:SizeOptions,now:SizeOptions)=>{this.w=Math.max(1,Number(now.width));this.h=Math.max(1,Number(now.height));})
      .onClick((ev:ClickEvent)=>this.click(ev.x,ev.y))
      .gesture(PanGesture({distance:2}).onActionStart(()=>{
        this.stop();this.start=copyLab(this.e);this.dragSession=this.app.activeSessionId;
      }).onActionUpdate((ev:GestureEvent)=>this.drag(ev))
        .onActionEnd(()=>{this.app.saveNow();}).onActionCancel(()=>{this.app.saveNow();}))
  }
  @Builder
  steps(){
    if(this.e.id==='map'){
      Row({space:this.shortPanel?3:6}){
        ForEach(['基向量','变换','核与像','线性组合'],(label:string,i:number)=>{
          Button(label).id('map-step-'+i).fontSize(this.shortPanel?11:12).height(this.shortPanel?25:29).borderRadius(8)
            .padding({left:this.shortPanel?5:10,right:this.shortPanel?5:10})
            .backgroundColor(this.e.values[10]===String(i)?'#79e7e0':'#1b384f')
            .fontColor(this.e.values[10]===String(i)?'#072536':'#d9f5ff').onClick(()=>{
              this.stop();const v=copyLab(this.e);v.values[10]=String(i);this.app.editLab(v);
            })
        })
      }.width('100%')
    }
  }
  @Builder
  slider(){
    Row({space:this.shortPanel?2:10}){
      Text(this.spec.control+'  '+formatTick(this.e)).fontSize(this.shortPanel?11:13).fontColor('#d3e8f6').id('lab-parameter')
      Slider({value:this.e.tick,min:this.spec.min,max:this.spec.max,step:1}).layoutWeight(1).id('lab-slider').height(this.shortPanel?28:40)
        .selectedColor(this.spec.color).blockColor(this.spec.color).trackColor('#2d475e')
        .onChange((v:number,m:SliderChangeMode)=>{this.move(v,m===SliderChangeMode.End||m===SliderChangeMode.Click);})
    }.width('100%')
  }
  @Builder
  presets(){
    Button(this.app.labPlaying?'暂停':this.app.labProgress>0?'继续':'演示').id('lab-play').height(this.shortPanel?27:30).borderRadius(8).margin(this.shortPanel?2:0)
      .fontSize(12).padding({left:this.shortPanel?7:10,right:this.shortPanel?7:10}).fontColor('#e2f3fa').backgroundColor('#1b384f')
      .onClick(()=>this.play())
    ForEach(this.spec.labels,(label:string,i:number)=>{
      Button(label).id('lab-stop-'+i).height(this.shortPanel?27:30).borderRadius(8).margin(this.shortPanel?2:0).fontSize(12).padding({left:this.shortPanel?7:10,right:this.shortPanel?7:10})
        .fontColor(this.spec.stops[i]===this.e.tick?'#062b39':'#e2f3fa')
        .backgroundColor(this.spec.stops[i]===this.e.tick?this.spec.color:'#1b384f')
        .onClick(()=>this.move(this.spec.stops[i]))
    },(label:string)=>this.e.id+label)
    this.chip('复位','lab-reset',()=>this.reset())
    this.chip('为什么','lab-why',()=>this.why())
  }
  @Builder
  actions(){
    if(this.e.values.length>0 && !['cube','sphere'].includes(this.e.id)){
      this.chip('编辑参数','lab-edit',()=>{this.stop();this.editing=true;})
    }
    Button('引用到提问').id('lab-cite').height(this.shortPanel?29:34).borderRadius(9).fontWeight(FontWeight.Bold).fontSize(this.shortPanel?12:13).padding({left:this.shortPanel?10:16,right:this.shortPanel?10:16})
      .fontColor('#092638').backgroundColor(this.spec.color)
      .onClick(()=>{this.stop();this.app.citeExperiment(this.info.ask);})
  }
  @Builder
  readingValue(){
    Text(this.info.value).id('lab-reading').fontColor(this.spec.color)
      .fontSize(this.shortPanel?(this.info.value.length>12?13:17):(this.info.value.length>12?16:21))
      .fontWeight(FontWeight.Bold).maxLines(2).constraintSize({maxWidth:this.shortPanel?'78%':'100%'})
  }
  @Builder
  readingNote(){
    Text(this.e.id==='mountain'?this.errorLabel:this.info.note).width('100%').fontColor('#b8d6ea')
      .fontSize(12).lineHeight(this.shortPanel?16:17).id('lab-note').maxLines(this.shortPanel?2:3)
      .textOverflow({overflow:TextOverflow.Ellipsis})
  }
  @Builder
  landscape(){
    Row({space:12}){
      Column({space:5}){
        if(this.e.id==='map'){this.steps()}else{
          Text(this.spec.question).fontColor('#f1fbff').fontSize(14).fontWeight(FontWeight.Bold)
            .maxLines(1).textOverflow({overflow:TextOverflow.Ellipsis}).width('100%')
        }
        this.diagram()
        this.readingNote()
      }.height('100%').layoutWeight(1)
      Column({space:4}){
        Row({space:4}){
          Text(this.info.title).fontColor('#b3cadb').fontSize(11).flexShrink(1).maxLines(1)
          Blank()
          this.readingValue()
        }.width('100%')
        this.slider()
        Scroll(){
          Flex({wrap:FlexWrap.Wrap,alignItems:ItemAlign.Center}){this.presets()}.width('100%')
        }.width('100%').layoutWeight(1).scrollBar(BarState.Auto).align(Alignment.Top)
        Row({space:4}){this.actions()}.width('100%').justifyContent(FlexAlign.End)
      }.height('100%').width(this.app.width<620?184:204)
    }.width('100%').height('100%').padding({left:13,right:13,top:9,bottom:10}).backgroundColor('#0a1c2e')
  }
  @Builder
  content(){
    Column({space:10}){
      Row({space:8}){
        Column({space:5}){
          Text(this.spec.question).fontColor('#f1fbff').fontWeight(FontWeight.Bold).fontSize(17)
          Text(this.spec.hint).fontColor('#adcade').fontSize(12).lineHeight(17)
        }.alignItems(HorizontalAlign.Start).layoutWeight(1)
        Column({space:4}){
          Text(this.info.title).fontColor('#b3cadb').fontSize(11)
          this.readingValue()
        }.alignItems(HorizontalAlign.End).constraintSize({maxWidth:'43%'})
      }.width('100%')
      this.steps()
      this.diagram()
      this.slider()
      Scroll(){
        Row({space:6}){
          this.presets()
        }
      }.width('100%').height(33).scrollable(ScrollDirection.Horizontal).scrollBar(BarState.Off).align(Alignment.Start)
      Row({space:8}){
        Column(){this.readingNote()}.layoutWeight(1)
        this.actions()
      }.width('100%')
    }.width('100%').height('100%').padding({left:17,right:17,top:14,bottom:16}).backgroundColor('#0a1c2e')
  }
  build(){
    if(this.editing){LabFields({closed:()=>{this.editing=false;}})}
    else if(this.shortPanel){this.landscape()}
    else{this.content()}
  }
}
