import { AppState, appState } from '../store/AppState';
import { PaperGrid, Theme } from '../components/Theme';
import { GlobalNavbar } from '../components/GlobalNavbar';
import { ApiSettingsModal } from '../components/ApiSettingsModal';
import { ProblemReview } from '../components/ProblemReview';
import { LandingView } from './LandingView';
import { SessionManager } from '../components/SessionManager';
import { StudioView } from './StudioView';
import { LibraryView } from './LibraryView';
import { GraphView } from './GraphView';

import {SandboxHost} from '../components/SandboxHost';
import {LiveRunnerModal} from '../components/LiveRunnerModal';
import {ToolboxDrawer} from '../components/ToolboxDrawer';
import {StudioDialogs} from '../components/StudioDialogs';

@Entry
@ComponentV2
struct Index {
  private timer:number=-1;
  private draftTimer:number=-1;
  @Monitor('app.draft','app.attachments') draftChanged():void{
    clearTimeout(this.draftTimer);
    const session=this.app.activeSessionId;
    this.draftTimer=setTimeout(()=>{
      if(session===this.app.activeSessionId && !this.app.loadFailed && !this.app.saveError){this.app.saveNow();}
    },650);
  }
  @Monitor('app.notice') noticeChanged():void{
    clearTimeout(this.timer);
    if(this.app.notice){this.timer=setTimeout(()=>{this.app.notice='';},3600);}
  }
  aboutToDisappear():void{clearTimeout(this.timer);clearTimeout(this.draftTimer);}
  @Local app: AppState = appState();
  onBackPress(): boolean { return this.app.back(); }
  build() {
    Stack() {
      if (this.app.currentRoute==='landing') {
        LandingView()
      } else {
        PaperGrid()
        Column() {
          GlobalNavbar()
          Stack() {
            if (this.app.currentRoute==='studio') { StudioView() }
            else if (this.app.currentRoute==='library') { LibraryView() }
            else { GraphView() }
          }.width('100%').layoutWeight(1)
        }.width('100%').height('100%').enabled(!this.app.settingsOpen && !this.app.problemOpen && !this.app.liveRunnerOpen && !this.app.workspaceOpen && !this.app.previewImageUrl)
      }
      SandboxHost()
      if(this.app.drawerOpen){ToolboxDrawer()}
      if(this.app.workspaceOpen || this.app.previewImageUrl){StudioDialogs()}
      if(this.app.liveRunnerOpen){LiveRunnerModal()}
      if (this.app.sessionManagerOpen) { SessionManager() }
      if (this.app.settingsOpen) { ApiSettingsModal() }
      if (this.app.problemOpen) { ProblemReview() }
      if(this.app.loadFailed){
        Column({space:18}){
          Text('尚未读取本机实验').fontSize(24).fontColor(Theme.ink).fontWeight(FontWeight.Bold)
          Text(this.app.saveError).fontSize(14).fontColor(Theme.muted).constraintSize({maxWidth:'80%'})
          Button('重试读取').id('session-load-retry').onClick(()=>this.app.retrySave())
        }.width('100%').height('100%').backgroundColor(Theme.paper).justifyContent(FlexAlign.Center).hitTestBehavior(HitTestMode.Default).onClick(()=>{})
      }else if(this.app.saveError){
        Row({space:12}){
          Text(this.app.saveError).fontColor('#fff7ed').fontSize(13).layoutWeight(1).maxLines(3)
          Button('重试保存').id('session-save-retry').fontColor('#9a3412').backgroundColor('#ffffff').height(30)
            .onClick(()=>this.app.retrySave())
        }.width('88%').padding(12).borderRadius(14).backgroundColor('#9a3412').position({bottom:72,left:'6%'})
      }else if(this.app.notice){
        Row(){
          Button(this.app.notice+'   ×').fontColor('#ffffff').fontSize(13).backgroundColor('#183349')
            .constraintSize({maxWidth:'86%'}).shadow({radius:12,color:'#33213649',offsetY:4})
            .onClick(()=>{this.app.notice='';})
        }.width('100%').justifyContent(FlexAlign.Center).position({bottom:112}).hitTestBehavior(HitTestMode.Transparent)
      }
    }.width('100%').height('100%').backgroundColor(Theme.outer)
      .onKeyEvent((e: KeyEvent): boolean => {
        if (e.type === KeyType.Down && e.keyCode === 2070) {
          if (this.app.sessionManagerOpen || this.app.settingsOpen || this.app.liveRunnerOpen || this.app.previewImageUrl || this.app.workspaceOpen || this.app.drawerOpen) {
            return this.app.back();
          }
        }
        return false;
      })
  }
}
