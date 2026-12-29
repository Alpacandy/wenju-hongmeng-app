import { Theme } from './Theme';
import { AppState, appState, Route } from '../store/AppState';

interface Tab { route: Route; title: string; short: string; }
const tabs: Tab[] = [{route:'studio',title:'✦  实验探究工作台',short:'工作台'},
  {route:'library',title:'❖  误解与反例库',short:'反例库'},{route:'graph',title:'☍  概念认知图谱',short:'图谱'}];

@ComponentV2
export struct GlobalNavbar {
  private app: AppState = appState();
  @Builder
  circle(icon:string, label:string, action:() => void, enabled:boolean = true) {
    Button(icon).width(30).height(30).padding(0).fontSize(17).fontColor('#40536c')
      .backgroundColor(Theme.paper).border({width:1,color:Theme.line}).accessibilityText(label)
      .enabled(enabled).opacity(enabled ? 1 : .42).onClick(action)
  }
  build() {
    Row({space:this.app.width<800 ? 4 : 10}) {
      this.circle('←','返回上一页',() => { this.app.back(); })
      Text('W').width(28).height(28).textAlign(TextAlign.Center).fontColor(Color.White).fontWeight(FontWeight.Bold)
        .linearGradient({angle:140,colors:[[Theme.blue,0],[Theme.cyan,1]]}).borderRadius(8)
      if (this.app.width>=860) {
        Text('问矩').fontWeight(FontWeight.Bold).fontColor(Theme.ink).fontSize(18)
        if (this.app.width>=1080) {
          Text('/').fontColor('#cbd5e1')
          Text(this.app.currentRoute==='studio' ? '实验探究工作台' : this.app.currentRoute==='graph' ? '线性代数认知图谱' : '概念误解与反例推演实验室')
            .fontSize(12).fontColor(Theme.muted)
        }
      }
      Blank()
      Row({space:2}) {
        ForEach(tabs,(tab:Tab) => {
          Button(this.app.width<800 ? tab.short : tab.title).height(32).padding({left:this.app.width<800 ? 8 : 14,right:this.app.width<800 ? 8 : 14})
            .hoverEffect(HoverEffect.Highlight).fontSize(13).fontWeight(FontWeight.Medium).fontColor(tab.route===this.app.currentRoute ? Theme.blue : Theme.muted)
            .backgroundColor(tab.route===this.app.currentRoute ? '#ffffff' : Color.Transparent)
            .shadow({radius:tab.route===this.app.currentRoute ? 4 : 0,color:'#150f172a',offsetY:1})
            .onClick(() => this.app.navigate(tab.route))
        })
      }.padding(3).borderRadius(22).backgroundColor('#f1f5f9')
      Blank()
      if (this.app.currentRoute==='studio' && !this.app.labBook.open && !this.app.labGallery) {
        Button('↶').accessibilityText('撤销').keyboardShortcut('z',[ModifierKey.CTRL],() => this.app.undo())
          .enabled(this.app.canUndo).height(30).width(30).padding(0).fontColor(Theme.muted).backgroundColor(Theme.paper)
          .onClick(() => this.app.undo())
        Button('↷').accessibilityText('重做').keyboardShortcut('y',[ModifierKey.CTRL],() => this.app.redo())
          .enabled(this.app.canRedo).height(30).width(30).padding(0).fontColor(Theme.muted).backgroundColor(Theme.paper)
          .onClick(() => this.app.redo())
        this.circle('⟲','重置视角',() => { this.app.resetView(); })
      }
      Button() {
        Row({space:6}) {
          Column().width(9).height(9).borderRadius(5).backgroundColor(this.app.modelContact==='ok' ? Theme.emerald : this.app.modelContact==='failed' ? Theme.amber : '#92a5b9')
            .accessibilityText(this.app.modelContact==='ok' ? '上次请求成功' : this.app.modelContact==='failed' ? '上次请求失败' : '尚未验证连接')
          if (this.app.width>=800) {
            Text((this.app.hostedModel?'托管 · ':'直连 · ')+this.app.modelName).maxLines(1).textOverflow({overflow:TextOverflow.Ellipsis})
              .constraintSize({maxWidth:152}).fontSize(12).fontColor(Theme.muted)
          }
          Text('配置').fontColor(Theme.blue).fontSize(12).fontWeight(FontWeight.Medium)
        }
      }.height(30).padding({left:10,right:10}).backgroundColor(Theme.paper).border({width:1,color:Theme.line})
        .id('open-api-settings').accessibilityText('模型与 API 设置').onClick(() => { this.app.settingsOpen=true; })
      this.circle('⌂','返回首页',() => this.app.navigate('landing'))
    }.height(52).width('97%').constraintSize({maxWidth:1180}).padding({left:10,right:10})
      .backgroundColor('#ffffff').border({width:1,color:Theme.line}).borderRadius(27)
      .shadow({radius:16,color:'#200f2842',offsetY:6}).margin({top:12,bottom:8})
  }
}
