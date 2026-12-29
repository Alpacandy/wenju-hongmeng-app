import {image} from '@kit.ImageKit';
import {window} from '@kit.ArkUI';
import {util} from '@kit.ArkTS';
import {Artifact,determinant3} from '../model/StudioGeometry';
import {compact} from '../model/Matrix';
import {StageImage} from './StageImage';
import {ArtifactPreview} from './ArtifactPreview';
import {common} from '@kit.AbilityKit';
import {AppState,appState} from '../store/AppState';
import {StudioFiles} from '../model/StudioFiles';
import {StudioViewportCanvas} from './StudioViewportCanvas';
import {LabGallery} from './LabGallery';
import {MatrixChecks} from './MatrixChecks';
import {canCheck} from '../model/BoardCheck';
import {VisualLab} from './VisualLab';
import {EquationLab} from './EquationLab';
import {labEntry,specFor} from '../model/Labs';
import {HarborLab} from './HarborLab';
import {TimeTravelScrubber} from './TimeTravelScrubber';
import {Theme} from './Theme';
@ComponentV2
export struct ArtifactStageDeck {
  @Local app:AppState=appState();
  @Local revision:number=0;
  @Local rendered:boolean=false;
  @Local description:string='';
  @Local shortLab:boolean=false;
  private tabs:Scroller=new Scroller();
  private tabTimer:number=-1;
  @Monitor('app.activeSessionId','app.labRevision','app.matrix','app.spaceMatrix','app.dimensionMode','app.stageMode')
  currentBoardChanged():void {this.app.checkingMatrix=false;}
  @Monitor('app.activeArtifactIndex','app.stageMode') revealTab():void{
    clearTimeout(this.tabTimer);
    if(this.app.stageMode==='artifact' && this.app.activeArtifactIndex>=0){
      this.tabTimer=setTimeout(():void=>{this.tabs.scrollToIndex(this.app.activeArtifactIndex,false,ScrollAlign.CENTER);},40);
    }
  }
  aboutToDisappear():void{clearTimeout(this.tabTimer);}
  @Computed get item():Artifact{return this.app.artifacts[this.app.activeArtifactIndex];}
  files():StudioFiles{return new StudioFiles(this.app,this.getUIContext().getHostContext() as common.UIAbilityContext);}
  async snapshot(pin:boolean):Promise<void>{
    const item=this.item;
    try{
      const ui=this.getUIContext(), name=ui.getWindowName();
      if(!name){throw new Error('无法取得画幅所在窗口。');}
      const rect=ui.getComponentUtils().getRectangleById('artifact-surface');
      // ArkWeb is composited separately. Capture the visible window and retain only the stage.
      const bitmap=await window.findWindow(name).snapshot();
      try{
        await bitmap.crop({x:Math.round(rect.windowOffset.x),y:Math.round(rect.windowOffset.y),
          size:{width:Math.round(rect.size.width),height:Math.round(rect.size.height)}});
        const packer=image.createImagePacker();
        try{
          const buffer=await packer.packing(bitmap,{format:'image/png',quality:100});
          if(this.item!==item || this.app.stageMode!=='artifact'){return;}
          const data='data:image/png;base64,'+new util.Base64Helper().encodeToStringSync(new Uint8Array(buffer));
          if(!item.id){item.id=util.generateRandomUUID();}
          const i=this.app.addArtifact(data,item.title+' · 快照','',undefined,undefined,item.id);
          if(pin){this.app.project(i,'overlay');}
        }finally{await packer.release();}
      }finally{await bitmap.release();}
    }catch(err){this.app.notice='快照失败 · '+(err as Error).message;}
  }
  exportItem():void {
    if(this.item.code){this.files().action('text',this.item.title.replace(/[\\/:*?"<>|]/g,'_')+'.'+this.item.language,this.item.code);}
    else{this.files().action('image','实验图像',this.item.url);}
  }
  @Builder
  gallery(){
    Column({space:6}){
      List({space:6,scroller:this.tabs}){
          ForEach(this.app.artifacts,(a:Artifact,i:number)=>{
            ListItem(){
              Row({space:2}){
                Button(a.title).id('artifact-tab-'+i).fontSize(12).height(28).constraintSize({maxWidth:162})
                  .backgroundColor(Color.Transparent).fontColor('#eef8ff').padding({left:9,right:4})
                  .hoverEffect(HoverEffect.Highlight).onClick(()=>{this.app.project(i,'artifact');})
                Button('×').id('artifact-close-'+i).accessibilityText('关闭 '+a.title).fontSize(13).width(24).height(26).padding(0)
                  .backgroundColor(Color.Transparent).fontColor('#b9d4ea').onClick(()=>{this.app.removeArtifact(i);})
              }.height(28).borderRadius(9).backgroundColor(i===this.app.activeArtifactIndex ? '#25597a' : '#172c40').padding({right:3})
            }
          },(a:Artifact,i:number)=>i+'|'+a.title)
      }.listDirection(Axis.Horizontal).scrollBar(BarState.Off).width('100%').height(32).onAppear(()=>this.revealTab())
      Stack(){
        if(this.item.code){
          ArtifactPreview({prefix:'stage',language:this.item.language ?? 'html',source:this.item.code,revision:this.revision,
            status:(ok:boolean,detail:string)=>{
              this.rendered=ok;this.description=detail;this.app.reportPreview(this.item,ok,!ok && detail.length>0);
            }})
        }else{StageImage({url:this.item.url})}
      }.id('artifact-surface').layoutWeight(1).width('100%').borderRadius(10).clip(true)
      Row({space:6}){
        Text((this.item.language ?? '图片').toUpperCase()).fontSize(11).fontColor('#8cdfec')
        Text(this.item.title).layoutWeight(1).maxLines(1).textOverflow({overflow:TextOverflow.Ellipsis}).fontSize(14).fontColor(Color.White)
        if((this.item.versions?.length ?? 0)>1){
          Row({space:4}){
            Button('<').height(22).width(22).padding(0).fontSize(11).backgroundColor('#19334d').fontColor('#d7edff')
              .onClick(()=>{this.app.stepArtifactVersion(-1);})
            Text('v'+((this.item.activeVersion ?? 0)+1)+'/'+(this.item.versions?.length ?? 1)).fontSize(11).fontColor('#91dfc7').fontFamily('monospace')
            Button('>').height(22).width(22).padding(0).fontSize(11).backgroundColor('#19334d').fontColor('#d7edff')
              .onClick(()=>{this.app.stepArtifactVersion(1);})
          }
        }
        if(this.item.code && this.rendered){Text('已渲染').id('stage-ready').accessibilityDescription(this.description).fontSize(11).fontColor('#91dfc7')}
        else if(this.item.code && this.description && /error|错误|异常|fail/i.test(this.description)){
          Button('引用报错').height(22).fontSize(10).padding({left:7,right:7}).backgroundColor('#5c1d24').fontColor('#fecdd3')
            .onClick(()=>{this.app.citeToDraft('[画幅渲染异常 · '+this.item.title+'] '+this.description);})
        }
      }.width('100%')
      Flex({wrap:FlexWrap.Wrap}){
        if(this.item.code){this.chip('刷新','',()=>{this.revision++;})}
        this.chip('展开','',()=>{if(this.item.code){this.app.runner(this.item.code,this.item.language ?? 'html');}else{this.app.previewImageUrl=this.item.url;}})
        this.chip('快照','',()=>{this.snapshot(false);})
        this.chip('固定到画板','',()=>{if(this.item.code){this.snapshot(true);}else{this.app.project(this.app.activeArtifactIndex,'overlay');}})
        if(this.item.code){this.chip('存入工作区','',()=>{this.app.saveCodeToWorkspace(this.item.code ?? '',this.item.language ?? 'html',this.item.title);})}
        if(this.item.code){this.chip('下载','',()=>this.exportItem())}
        else{this.chip('导出图像','',()=>this.exportItem())}
        this.chip('导入图片','',()=>this.importImage('artifact'))
        this.chip('移除','',()=>this.app.removeArtifact(this.app.activeArtifactIndex))
      }.width('100%')
    }.height('100%').width('100%')
  }
  scaleOverlay(multiplier:number):void{
    const a=this.app.alignment;
    this.app.alignment=[a[0],a[1],Math.max(.1,Math.min(8,a[2]*multiplier))];this.app.saveAlignment();
  }
  importImage(mode:string):void{new StudioFiles(this.app,this.getUIContext().getHostContext() as common.UIAbilityContext).action(mode);}
  @Builder
  chip(label:string,mode:string,action:()=>void,id:string=''){
    Button(mode==='artifact' && label.startsWith('视觉画幅') ? '视觉画幅 Artifact · '+this.app.artifacts.length :
      mode==='basis' ? (this.app.showBasisInOverlay ? '隐藏基底' : '显示基底') : label).id(id).height(27).fontSize(11).padding({left:9,right:9})
      .fontColor(this.app.stageMode===mode ? '#ecf9ff' : '#c4d6e7').borderRadius(7).margin(1).hoverEffect(HoverEffect.Highlight).backgroundColor(this.app.stageMode===mode ? '#245072' : '#142539').onClick(action)
  }
  build(){
    Stack(){
    Column(){
      if(this.app.labGallery){
        LabGallery()
      }else if(this.app.labBook.open){
        Row({space:8}){
          this.chip('‹ 返回画板','',()=>this.app.closeLab(true),this.app.labBook.active==='harbor'?'harbor-close':'lab-close')
          this.chip('全部实验  ▾','',()=>this.app.openGallery(),'lab-switch')
          Button('↶').id('lab-undo').accessibilityText('撤销实验调整').height(27).width(30).padding(0).borderRadius(7)
            .fontSize(17).backgroundColor('#1b384f').fontColor('#cfe7fc').enabled(this.app.labUndoable && !this.app.labEditing)
            .onClick(()=>this.app.travelLab(false))
          Button('↷').id('lab-redo').accessibilityText('重做实验调整').height(27).width(30).padding(0).borderRadius(7)
            .fontSize(17).backgroundColor('#1b384f').fontColor('#cfe7fc').enabled(this.app.labRedoable && !this.app.labEditing)
            .onClick(()=>this.app.travelLab(true))
          if(canCheck(this.app.labBook.active)){
            Button('验算').id('lab-check').height(27).fontSize(12).fontColor('#9af0df').borderRadius(7)
              .backgroundColor('#16404c').padding({left:10,right:10}).enabled(!this.app.labEditing)
              .onClick(()=>this.app.checkMatrix())
          }
          Blank()
          Text(specFor(this.app.labBook.active).concept+'  /  '+specFor(this.app.labBook.active).title).fontColor('#b0d6e8').flexShrink(1)
            .fontSize(12).maxLines(1).textOverflow({overflow:TextOverflow.Ellipsis})
        }.width('100%').padding({left:14,right:18}).height(42).backgroundColor('#102034')
        Stack(){
          if(this.app.labBook.active==='harbor'){HarborLab({shortPanel:this.shortLab})}
          // Keep the outgoing component bound to its own entry until ArkUI disposes it.
          else if(specFor(this.app.labBook.active).control){VisualLab({e:labEntry(this.app.labBook),shortPanel:this.shortLab})}
          else{EquationLab({e:labEntry(this.app.labBook),shortPanel:this.shortLab})}
        }.layoutWeight(1).width('100%')
          .onSizeChange((old:SizeOptions,now:SizeOptions)=>{this.shortLab=Number(now.height)<410;})
      }else{
      Scroll(){
        Row({space:4}){
          Button('内置实验  ▾').id('labs-open').height(28).fontSize(12).fontColor('#082835').backgroundColor('#8aefdc')
            .borderRadius(8).padding({left:12,right:12}).fontWeight(FontWeight.Bold).onClick(()=>this.app.openGallery())
          this.chip('空间坐标画板','canvas',()=>{this.app.stageMode='canvas';})
          if(this.app.stageMode==='canvas'){
            this.chip('矩阵验算','',()=>this.app.checkMatrix(),'canvas-check')
          }
          this.chip('视觉画幅 Artifact · '+this.app.artifacts.length,'artifact',()=>{this.app.stageMode='artifact';})
          this.chip('几何叠图对齐','overlay',()=>{if(this.app.stageMode==='artifact' && this.item?.code){this.snapshot(true);}else{this.app.project(this.app.activeArtifactIndex,'overlay');}})
          this.chip('最短航线','',()=>this.app.showHarbor(),'harbor-open')
          this.chip('↺ 恢复原画板','restore',()=>this.app.restoreBoard())
        }.padding({left:12,right:12})
      }.width('100%').height(42).backgroundColor('#102034').scrollable(ScrollDirection.Horizontal).scrollBar(BarState.Off).align(Alignment.Start)
      if(this.app.stageMode==='overlay'){
        Row({space:8}){
          this.chip('导入图片','',()=>this.importImage('overlay'))
          this.chip('显示基底','basis',()=>{this.app.showBasisInOverlay=!this.app.showBasisInOverlay;})
          this.chip('−','',()=>this.scaleOverlay(.8))
          Button('对齐复位 · '+Math.round(this.app.alignment[2]*100)+'%').id('overlay-reset')
            .height(27).fontSize(11).padding({left:9,right:9}).borderRadius(7)
            .fontColor('#c4d6e7').backgroundColor('#142539').hoverEffect(HoverEffect.Highlight)
            .onClick(()=>{this.app.alignment=[0,0,1];this.app.saveAlignment();})
          this.chip('+','',()=>this.scaleOverlay(1.25),'overlay-scale-up')
          Text('透明度 '+Math.round(100*this.app.overlayOpacity)+'%').fontColor('#c2d4e6').fontSize(12)
          Slider({value:this.app.overlayOpacity,min:.1,max:1,step:.01}).layoutWeight(1).onChange((v:number)=>{this.app.overlayOpacity=v;})
        }.width('100%').padding({left:12,right:12}).height(32)
      }
      if(this.app.stageMode==='artifact'){
        Column({space:10}){
          if(this.app.activeArtifactIndex>=0){
            this.gallery()
          }else{
            Text('视觉画幅').fontColor('#d4e9f8').fontSize(20)
            Text('请助教创作插画或交互页面，也可以导入实验图片。').fontColor('#92a9c1').fontSize(14)
            this.chip('＋ 导入图片','artifact',()=>this.importImage('artifact'))
          }
        }.width('100%').layoutWeight(1).justifyContent(FlexAlign.Center).padding(16)
      }else{
        Stack(){
          StudioViewportCanvas()
          if(this.app.stageMode==='overlay' && (this.app.activeArtifactIndex<0 || (!this.item?.overlayUrl && !this.item?.url))){
            Column({space:10}){
              Text('尚未挂载叠图素材').fontColor('#edf7ff').fontSize(17).fontWeight(FontWeight.Bold)
              Text('导入实验图像或先在画板保存快照，即可与当前矩阵基底网格叠图对齐。').fontColor('#acc2d6').fontSize(13).textAlign(TextAlign.Center).constraintSize({maxWidth:320})
              Row({space:8}){
                this.chip('＋ 导入图片','',()=>this.importImage('overlay'))
                if(this.app.artifacts.length>0){
                  this.chip('前往视觉画幅选择','',()=>{this.app.stageMode='artifact';})
                }else{
                  this.chip('回到空间画板','',()=>{this.app.stageMode='canvas';})
                }
              }
            }.padding(18).borderRadius(14).backgroundColor('#eb102034').border({width:1,color:'#355270'})
          }
        }.width('100%').layoutWeight(1)
      }
      if(this.app.dimensionMode==='2D'){TimeTravelScrubber()}
      else{
        Row({space:10}){
          Text('三维线性变换').fontColor('#c4d4e6').fontSize(12)
          Text('det₃ = '+compact(determinant3(this.app.spatialMatrix()))).fontFamily('monospace').fontColor(determinant3(this.app.spatialMatrix())<0 ? '#ffa785' : Theme.ice).fontSize(12)
          Button('@ 引用3D').height(22).fontSize(10).padding({left:7,right:7}).borderRadius(6).backgroundColor('#1b334b').fontColor('#c7e6ff')
            .onClick(()=>{this.app.citeToDraft('@3D矩阵');})
          Blank()
          Text('拖动旋转视角 · 滚轮缩放 · 工具箱可编辑 3×3 矩阵').fontColor('#9ab2c9').fontSize(11)
        }.padding({left:17,right:17,top:8,bottom:8}).backgroundColor('#101f31').width('100%')
      }
      }
    }.width('100%').height('100%').backgroundColor(Theme.canvas).borderRadius(26).clip(true)
      .visibility(this.app.checkingMatrix?Visibility.Hidden:Visibility.Visible)
      if(this.app.checkingMatrix){MatrixChecks()}
    }.width('100%').height('100%').borderRadius(26).clip(true)
  }
}
