import {common} from '@kit.AbilityKit';
import {AppState,appState} from '../store/AppState';
import {SessionEntry} from '../store/SessionRepository';
import {quotedLab,specFor,LabSpec} from '../model/Labs';
import {labReading,Reading} from '../model/LabReadings';
import {StudioMessage} from '../store/StudioMessage';
import {Theme,Action,Tag} from '../components/Theme';
import {ArtifactStageDeck} from '../components/ArtifactStageDeck';
import {ReasoningBlock} from '../components/ReasoningBlock';
import {ToolCallStreamTree} from '../components/ToolCallStreamTree';
import {MessageRenderer} from '../components/MessageRenderer';
import {PromptInputDock} from '../components/PromptInputDock';
import {CopyAction} from '../components/CopyAction';
import {toolLabel} from '../model/ToolPresentation';
import {StudioFiles} from '../model/StudioFiles';

const starters:string[]=['探究矩阵乘积 A · B = 0 的几何充要条件','剪切变换如何改变网格，又保持面积？','矩阵降秩时，哪些向量会落到原点？'];
@ComponentV2
export struct StudioView {
  @Local app:AppState=appState();
  private scroller:Scroller=new Scroller();
  private follow:boolean=true;
  private scrollTimer:number=-1;
  private latest:string='';
  private settleUntil:number=0;
  @Local visibleCount:number=30;
  @Local compactChat:boolean=false;
  @Computed get lesson():LabSpec{return specFor(this.app.labBook.active);}
  @Computed get insight():Reading{return labReading(this.app.experiment);}
  @Monitor('app.labFocus') labReady():void {this.compactChat=false;}
  @Monitor('app.labCited') quoteReady():void {if(this.app.width<860){this.compactChat=true;}}
  @Monitor('app.stageMode','app.activeArtifactIndex') stageChanged():void {
    if(this.app.stageMode==='artifact' && this.app.activeArtifactIndex>=0){this.compactChat=false;}
  }
  @Monitor('app.chatMessages') messagesChanged():void{
    const last=this.app.chatMessages[this.app.chatMessages.length-1];
    if(!last){this.latest='';return;}
    if(this.latest===last.id){return;}
    this.latest=last.id;this.follow=true;this.settleUntil=Date.now()+6000;
    if(this.app.width<860 && this.app.busy){this.compactChat=true;}
    this.scrollLatest();
  }
  @Monitor('app.busy') finishScroll():void{
    if(!this.app.busy && this.follow){
      this.settleUntil=Date.now()+5000;
      this.scrollLatest();
    }
  }
  scrollLatest():void{
    clearTimeout(this.scrollTimer);
    this.scrollTimer=setTimeout(()=>{
      if(this.follow && this.app.chatMessages.length){this.scroller.scrollEdge(Edge.Bottom);}
    },40);
  }
  aboutToAppear():void{
    this.follow=true;
    this.settleUntil=Date.now()+12000;
    this.app.consumeQuestion();
    this.scrollLatest();
  }
  aboutToDisappear():void{clearTimeout(this.scrollTimer);this.app.drawerOpen=false;}
  files():StudioFiles{return new StudioFiles(this.app,this.getUIContext().getHostContext() as common.UIAbilityContext);}
  @Builder
  records(){
    Menu(){
      MenuItem({content:'导出问矩实验包…'}).onClick(()=>{
        this.getUIContext().showAlertDialog({
          title:'导出当前实验？',
          message:'文件包含已发送的对话、附图、作品、画布和回放。草稿、密钥配置与助教运行日志不会导出。分享前请检查个人信息。',
          primaryButton:{value:'取消',action:()=>{}},
          secondaryButton:{value:'继续导出',action:()=>{this.files().action('saveExperiment');}}
        });
      })
      MenuItem({content:'导入问矩实验包…'}).onClick(()=>{this.files().action('openExperiment');})
      MenuItem({content:'导出实验轨迹 3.0.0 JSON'}).onClick(()=>{this.files().action('text','实验轨迹.json',this.app.backend.trajectory.exportJSON());})
      MenuItem({content:'导入实验轨迹 JSON'}).onClick(()=>{this.files().action('import');})
      MenuItem({content:'导出会话审计 JSONL'}).onClick(()=>{this.files().action('text','会话审计.jsonl',this.app.backend.trajectory.exportToJSONL());})
      MenuItem({content:'查看与导出工作区文件'}).onClick(()=>{this.app.workspaceOpen=true;})
    }
  }
  @Builder
  pechdtMenu(){
    Menu(){
      MenuItem({content:'当前阶段 · '+this.app.pechdtStage}).enabled(false)
      MenuItem({content:'开启探究引导'+(this.app.pechdtStage==='DECONSTRUCT' ? ' (PECHDT 默认)' : ' · 当前')})
        .onClick(()=>{this.app.setPechdtStage('IDLE');this.app.notice='已开启 PECHDT 探究阶段引导。';})
      MenuItem({content:'自由直答模式'+(this.app.pechdtStage==='DECONSTRUCT' ? ' · 当前' : ' (跳过推导门禁)')})
        .onClick(()=>{this.app.setPechdtStage('DECONSTRUCT');this.app.notice='已切换为自由直答模式，可直接索要完整推导。';})
    }
  }
  activeSessionTitle():string {
    const s=this.app.sessions.find((item:SessionEntry)=>item.id===this.app.activeSessionId);
    return (s?.title ?? '主探究实验').slice(0,10);
  }
  @Builder
  sessionMenu(){
    Menu(){
      MenuItem({content:'＋ 新建空白实验会话'}).onClick(()=>{this.app.newSession();})
      MenuItem({content:'⑂ 从当前对话末条分叉'}).enabled(this.app.chatMessages.length>0).onClick(()=>{
        if(this.app.chatMessages.length){this.app.forkSessionFromMessage(this.app.chatMessages[this.app.chatMessages.length-1].id);}
      })
      MenuItem({content:'查找与管理全部实验 · '+this.app.sessions.length}).onClick(()=>{this.app.sessionManagerOpen=true;})
      ForEach(this.app.sessions.slice(0,6),(s:SessionEntry)=>{
        MenuItem({content:(s.id===this.app.activeSessionId ? '✓ ' : '')+s.title+' ('+s.turnCount+' 条)'})
          .onClick(()=>{this.app.switchSession(s.id);})
      },(s:SessionEntry)=>s.id)

    }
  }
  confirmClear():void{
    this.getUIContext().showAlertDialog({
      title:'清空当前对话？',
      message:'将清除全部对话消息与推理轨迹，不会删除工作区已保存文件。',
      primaryButton:{value:'取消',action:()=>{}},
      secondaryButton:{value:'确认清空',fontColor:'#b91c1c',action:()=>{this.app.clearChat();}}
    });
  }
  @Builder
  header(){
    Row({space:4}){
      if(this.app.width<860){
        Row({space:2}){
          ForEach(['画板','助教'],(label:string,i:number)=>{
            Button(label).id('compact-pane-'+i).height(29).padding({left:10,right:10}).fontSize(13)
              .fontColor(this.compactChat===(i===1) ? '#ffffff' : Theme.ink)
              .backgroundColor(this.compactChat===(i===1) ? Theme.blue : Theme.paper)
              .onClick(()=>{this.compactChat=i===1;})
          })
        }
      }else{
        Text('●').fontColor(Theme.blue).fontSize(11)
        Text('代数探究助教').fontSize(14).fontWeight(FontWeight.Bold).fontColor(Theme.ink)
      }
      Button(this.app.width>1100 ? 'PECHDT · '+(this.app.pechdtStage==='DECONSTRUCT' ? '直接探究' : this.app.pechdtLabel)+' ▾' : 'PECHDT ▾')
        .id('pechdt-toggle').height(25).fontSize(11).padding({left:8,right:8})
        .backgroundColor(this.app.pechdtStage==='DECONSTRUCT' ? '#ecfdf5' : '#ebf5fe')
        .fontColor(this.app.pechdtStage==='DECONSTRUCT' ? '#047857' : Theme.blue)
        .bindMenu(this.pechdtMenu,{showInSubWindow:false})
      Button(this.app.width<610?'会话 ▾':'会话 · '+this.activeSessionTitle()+' ▾').id('session-switcher').height(25).fontSize(11).padding({left:8,right:8})
        .accessibilityText('当前会话 · '+this.activeSessionTitle()).flexShrink(1)
        .backgroundColor(Theme.paper).fontColor(Theme.ink).bindMenu(this.sessionMenu,{showInSubWindow:false})
      Blank()
      Row(){
        ForEach(['2D','3D'],(v:string)=>{
          Button(v).id('mode-'+v).height(25).padding({left:6,right:6}).fontSize(11)
            .backgroundColor(this.app.dimensionMode===v ? '#d9edfc' : Color.Transparent).fontColor(this.app.dimensionMode===v ? Theme.blue : Theme.muted)
            .onClick(()=>{this.app.dimensionMode=v;this.app.stageMode='canvas';this.app.closeLab();this.app.saveNow();this.compactChat=false;})
        })
      }.backgroundColor(Theme.paper).borderRadius(14)
      Button('算子工具箱').id('toolbox').fontSize(12).height(28).padding({left:8,right:8})
        .backgroundColor(this.app.drawerOpen ? Theme.blue : Theme.paper).fontColor(this.app.drawerOpen ? '#ffffff' : Theme.ink)
        .onClick(()=>{this.app.closeLab();this.app.drawerOpen=!this.app.drawerOpen;})
      Button('实验记录').fontSize(12).height(28).padding({left:8,right:8}).backgroundColor(Theme.paper).fontColor(Theme.muted).bindMenu(this.records,{showInSubWindow:false})
      Button('⌫').id('clear-chat').accessibilityText('清空对话').width(28).height(28).padding(0).backgroundColor(Theme.paper).fontColor(Theme.muted).onClick(()=>this.confirmClear())
    }.padding({left:10,right:10}).height(this.app.width<860?38:48).width('100%').border({width:{bottom:1},color:Theme.line})
  }
  @Builder
  compactGuide(){
    Column({space:5}){
      Text(this.lesson.question).fontSize(16).fontWeight(FontWeight.Bold).fontColor(Theme.ink)
      Text(this.insight.formula).fontSize(14).fontColor('#0a645e').lineHeight(19)
      Text(this.lesson.hint).fontColor(Theme.muted).fontSize(12).lineHeight(17)
    }.alignItems(HorizontalAlign.Start).padding({left:14,right:14,top:9,bottom:7}).width('100%')
  }
  @Builder
  experimentGuide(){
    Column({space:14}){
      Text(this.lesson.concept).fontColor('#087c75').fontSize(13).fontWeight(FontWeight.Medium)
        .padding({left:12,right:12,top:5,bottom:5}).backgroundColor('#e4f7f4').borderRadius(15)
      Text(this.lesson.id==='harbor'?'最短航线有什么特征？':this.lesson.question).fontSize(22)
        .fontWeight(FontWeight.Bold).fontColor(Theme.ink)
      Text(this.lesson.id==='harbor'?'帆船离岸 3 千米。先把靠岸点移到垂足两侧，对比相同偏移量下的航程。':this.lesson.hint)
        .fontColor(Theme.muted).fontSize(14).lineHeight(23).width('100%')
      Column({space:10}){
        Text('当前观察').fontColor('#49647b').fontSize(12)
        Text(this.insight.formula).id('lab-formula').fontSize(19).fontWeight(FontWeight.Medium).fontColor('#0a4255')
        Text(this.lesson.control?this.insight.note:'用不同的数字试一试。观察方程之间的关系和验算结果是否随之改变。')
          .fontSize(14).lineHeight(21).fontColor('#146057')
      }.padding(20).width('100%').alignItems(HorizontalAlign.Start).backgroundColor('#edf8f7').borderRadius(16)
      if(quotedLab(this.app.draft)!==undefined){
        if(this.app.width>=860){this.returnDraft()}
      }else{
        Text('点「引用到提问」可将当前观察放入输入框。发送前可以继续编辑。').fontSize(13).lineHeight(21).fontColor(Theme.muted).width('100%')
      }
    }.alignItems(HorizontalAlign.Start).width('86%').constraintSize({maxWidth:440}).padding({top:18,bottom:18})
  }
  @Builder
  returnDraft(){
    Button('回到草稿中引用的位置').id(quotedLab(this.app.draft)?.id==='harbor'?'harbor-return-draft':'lab-return-draft')
      .height(34).fontSize(13).fontColor('#08635c').backgroundColor('#dff4ef')
      .onClick(()=>{this.app.revisitLab(this.app.draft);this.compactChat=false;})
  }
  @Builder
  welcome(){
    Column({space:12}){
      Text('☆').width(52).height(52).fontSize(31).fontColor(Color.White).textAlign(TextAlign.Center).backgroundColor(Theme.blue).borderRadius(16)
        .shadow({radius:14,color:'#44269ac8',offsetY:4})
      Text('在线代数推演助教').fontSize(20).fontColor(Theme.ink).fontWeight(FontWeight.Bold)
      Text('选一个问题开始，在左侧画板上检验你的猜想。').fontSize(13).fontColor(Theme.muted).textAlign(TextAlign.Center)
      Column({space:8}){
        ForEach(starters,(s:string,i:number)=>{
          Row({space:10}){
            Text(s).layoutWeight(1).fontSize(13).fontColor('#35455c');Text('→').fontSize(16).fontColor('#7a9ab8')
          }.id('starter-'+i).hoverEffect(HoverEffect.Highlight).padding({left:14,right:14}).height(45).backgroundColor('#f8fbfe').width('100%').borderRadius(11).border({width:1,color:Theme.line})
            .onClick(()=>{this.follow=true;this.app.submit(s,[]);})
        })
      }.margin({top:10}).width('92%').constraintSize({maxWidth:448})
    }.width('100%').height('100%').justifyContent(FlexAlign.Center)
  }
  @Builder
  message(m:StudioMessage){
    if(m.role==='user'){
      Column({space:7}){
        Text(m.text).fontSize(15).fontColor(Theme.ink)
        if(quotedLab(m.text)!==undefined){
          Action({label:'返回引用的实验',actionId:'harbor-return-'+m.id,small:true,run:()=>{
            this.app.revisitLab(m.text);this.compactChat=false;
          }})
        }
        if(m.images.length){
          Row({space:5}){ForEach(m.images,(url:string)=>{Image(url).width(64).height(50).objectFit(ImageFit.Cover).borderRadius(6).onClick(()=>{this.app.previewImageUrl=url;})})}
        }
      }.alignSelf(ItemAlign.End).alignItems(HorizontalAlign.Start).padding(12).borderRadius(12).backgroundColor('#edf6fc').constraintSize({maxWidth:'91%'})
    }else{
      Column({space:9}){
        if(m.banner){Text((m.mode==='pechdt_gate' ? '🛡 ' : '')+m.banner+'   '+m.elapsed.toFixed(1)+' s').fontSize(12)
          .fontColor(m.mode==='model' ? Theme.blue : '#975216').padding(6).backgroundColor(m.mode==='model' ? '#eff8ff' : '#fff7ea').borderRadius(8)}
        if(!m.running && quotedLab(m.query)!==undefined){
          Action({label:'查看当时的实验',actionId:'harbor-reply-'+m.id,small:true,run:()=>{
            this.app.revisitLab(m.query);this.compactChat=false;
          }})
        }
        if(m.running || m.reasoning){ReasoningBlock({msg:m})}
        if(m.nodes.length){ToolCallStreamTree({msg:m})}
        if(m.approval){
          Column({space:6}){
            Text('请求执行 '+toolLabel(m.approval)).fontSize(14).fontWeight(FontWeight.Bold)
            Text(m.parameters).fontSize(12).fontFamily('monospace')
            Row({space:6}){Action({label:'✓ 允许执行',small:true,fill:Theme.blue,ink:'#ffffff',run:()=>this.app.respond(true)})
              Action({label:'✕ 拒绝',small:true,run:()=>this.app.respond(false)})}
          }.padding(9).width('100%').alignItems(HorizontalAlign.Start).backgroundColor('#fff7ea').borderRadius(9)
        }
        if(m.text){
          MessageRenderer({text:m.text,streaming:m.running})
        }
        if(m.mode==='pechdt_gate'){
          Row({space:8}){
            Action({label:'切至自由直答并重问',actionId:'pechdt-bypass',small:true,fill:Theme.blue,ink:'#ffffff',run:()=>{
              this.app.setPechdtStage('DECONSTRUCT');
              this.app.regenerate(m.id);
            }})
            Action({label:'仅开启自由直答',small:true,run:()=>{this.app.setPechdtStage('DECONSTRUCT');this.app.notice='已切换为自由直答模式。';}})
          }
        }
        if(m.mode==='aborted' || m.mode==='unavailable'){
          Row({space:8}){
            Action({label:'立即重试',small:true,run:()=>{this.app.regenerate(m.id);}})
            if(m.query){Action({label:'放入输入框编辑',small:true,run:()=>{this.app.draft=m.query;}})}
          }
        }else if(!m.running && m.text && m.mode!=='pechdt_gate'){
          Row({space:8}){
            CopyAction({value:m.text})
            Action({label:'⑂ 分叉探究',small:true,run:()=>{this.app.forkSessionFromMessage(m.id);}})
            if(!this.app.busy && m.query){
              Action({label:'重新生成',small:true,run:()=>{this.app.regenerate(m.id);}})
            }
          }
        }
      }.width('100%').alignItems(HorizontalAlign.Start)
    }
  }
  @Builder
  panel(){
    Column(){
      if(this.app.width>=860){this.header()}
      if(!this.app.chatMessages.length){
        if(this.app.labBook.open && !this.app.labGallery){
          Scroll(){
            if(this.app.width<860 && this.app.height<560){this.compactGuide()}else{this.experimentGuide()}
          }.layoutWeight(1).width('100%').align(Alignment.Top)
        }else if(this.app.width<860){
          Scroll(){this.welcome()}.layoutWeight(1).width('100%')
        }else{Stack(){this.welcome()}.layoutWeight(1).width('100%')}
      }else{
        Scroll(this.scroller){
          Column({space:14}){
            if(this.visibleCount<this.app.chatMessages.length){
              Row({space:8}){
                Action({label:'查看更早的对话',small:true,run:()=>{this.follow=false;this.visibleCount+=12;}})
                Action({label:'展开全部 ('+this.app.chatMessages.length+')',small:true,run:()=>{this.follow=false;this.visibleCount=this.app.chatMessages.length;}})
              }
            }
            ForEach(this.app.chatMessages.slice(-this.visibleCount),(m:StudioMessage)=>{this.message(m)},(m:StudioMessage)=>m.id)
          }.width('100%').padding(16).onSizeChange(()=>{if(this.follow && (this.app.busy || Date.now()<this.settleUntil)){this.scrollLatest();}})
        }.id('conversation-feed').accessibilityDescription(this.app.chatMessages[this.app.chatMessages.length-1]?.banner ?? '')
          .onAppear(()=>this.scrollLatest())
          .onAreaChange(()=>{if(this.follow && (this.app.busy || Date.now()<this.settleUntil)){this.scrollLatest();}})
          .width('100%').layoutWeight(1).align(Alignment.Top)
          .onScrollFrameBegin((offset:number)=>{if(offset<-4){this.follow=false;}return {offsetRemain:offset};}).onReachEnd(()=>{this.follow=true;})
      }
      if((this.app.width<860 || this.app.chatMessages.length>0 || !this.app.labBook.open || this.app.labGallery) && quotedLab(this.app.draft)!==undefined){
        Row(){this.returnDraft()}.width('100%').padding({left:14,bottom:6})
      }
      Divider().color(Theme.line)
      PromptInputDock()
    }.height('100%').width('100%').backgroundColor(Color.White).borderRadius(22).shadow({radius:18,color:'#13274359',offsetY:5}).border({width:1,color:Theme.line}).clip(true)
  }
  build(){
    Column({space:10}){
      if(this.app.width>=860){
        Row({space:20}){
          Stack(){ArtifactStageDeck()}.layoutWeight(1.15).height('100%')
          Stack(){this.panel()}.layoutWeight(1).height('100%')
        }.width('100%').layoutWeight(1)
      }else{
        this.header()
        if(this.compactChat){
          Stack(){this.panel()}.width('100%').layoutWeight(1)
        }else{Stack(){ArtifactStageDeck()}.width('100%').layoutWeight(1)}
      }
    }.width('100%').height('100%').padding({left:this.app.width<760 ? 10 : 26,right:this.app.width<760 ? 10 : 26,top:5,bottom:14})
      .onKeyEvent((e:KeyEvent)=>{
        if(e.type===KeyType.Down && e.keyCode===2070 && this.app.busy && !this.app.settingsOpen && !this.app.workspaceOpen && !this.app.liveRunnerOpen && !this.app.drawerOpen && !this.app.previewImageUrl){
          this.app.abort();return true;
        }
        return false;
      })
  }
}
