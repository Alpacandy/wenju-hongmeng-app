import { LengthMetrics } from '@kit.ArkUI';
import { AppState, appState } from '../store/AppState';
import { FormulaWeb } from '../components/FormulaWeb';
import { KnowledgeDagCanvas } from '../components/KnowledgeDagCanvas';
import { Theme, PageHeading, Tag, Action } from '../components/Theme';
import { graphNodes, GraphNode, presetMatrix } from '../model/LearningContent';
import { concepts, Concept } from '../service/CognitiveTracker';

@ComponentV2
export struct GraphView {
  private app: AppState = appState();
  @Local selected: string = 'nullspace';
  @Computed get node(): GraphNode { return graphNodes.find((n:GraphNode) => n.id===this.selected)!; }
  @Computed get state(): string { return this.app.nodeStates.get(this.selected) ?? 'locked'; }
  @Computed get narrow(): boolean { return this.app.width<1030; }
  related(before:boolean): GraphNode[] {
    const prereqs=concepts.find((c:Concept) => c.id===this.selected)!.prereqs;
    return graphNodes.filter((n:GraphNode) => before ? prereqs.includes(n.id) :
      concepts.find((c:Concept) => c.id===n.id)!.prereqs.includes(this.selected));
  }
  @Builder
  caption(label:string) { Text(label).fontColor('#9cacc0').fontSize(12).fontWeight(FontWeight.Medium) }
  @Builder
  relations(label:string,before:boolean) {
    Column({space:6}) {
      this.caption(label)
      Flex({wrap:FlexWrap.Wrap,space:{main:LengthMetrics.vp(4),cross:LengthMetrics.vp(4)}}) {
        if (!this.related(before).length) { Text('无').fontSize(12).fontColor('#a9b9ca') }
        ForEach(this.related(before),(node:GraphNode) => {
          Button(node.label,{type:ButtonType.Normal}).fontSize(12).height(26)
            .padding({left:7,right:7}).borderRadius(5).fontColor('#d4dfef').backgroundColor('#20293a')
            .onClick(() => { this.selected=node.id; })
        },(node:GraphNode) => node.id)
      }
    }.alignItems(HorizontalAlign.Start)
  }
  @Builder
  drawerButton(label:string,fill:string,action:() => void) {
    Button(label,{type:ButtonType.Normal}).height(37).width('100%').borderRadius(8).fontSize(13)
      .fontColor('#f1f5f9').backgroundColor(fill).onClick(action)
  }
  @Builder
  drawer() {
    Scroll() {
      Column({space:13}) {
        Row({space:6}) {
          Tag({label:this.state==='mastered' ? '已掌握' : this.state==='learning' ? '当前探究中' : '未解锁',
            ink:this.state==='mastered' ? '#6ee7b7' : this.state==='learning' ? '#fbbf24' : '#cbd5e1',
            fill:this.state==='learning' ? '#3e2d17' : '#20313a'})
          Tag({label:this.node.pillar,ink:'#67d8ff',fill:'#102a3d'})
        }
        Text(this.node.label).fontColor(Color.White).fontSize(18).fontWeight(FontWeight.Bold)
        Divider().color('#263144')
        FormulaWeb({latex:this.node.formula,bgHex:'#0a101c',textHex:'#80dcfa',fontSizePx:15,cardHeight:84})
        Column({space:5}) {
          this.caption('代数几何本质')
          Text(this.node.summary).fontSize(14).lineHeight(21).fontColor('#d6deeb')
        }.alignItems(HorizontalAlign.Start)
        Column({space:5}) {
          this.caption('经典认知陷阱')
          Text(this.node.misconception).fontSize(13).lineHeight(20).fontColor('#fda4af')
        }.width('100%').alignItems(HorizontalAlign.Start).padding(10).backgroundColor('#211725')
          .border({width:{left:2},color:'#fb7185'})
        this.relations('前置认知前驱',true)
        this.relations('引申后续进阶',false)
        Column({space:7}) {
          this.drawerButton('调入画板验证此节点 →',Theme.blue,() => {this.app.showSpectrum=this.selected==='eigen' || this.selected==='diagonal';this.app.openStudio(presetMatrix(this.node.preset));})
          this.drawerButton('向助教提问此概念 ✦','#30305b',() => this.app.openStudio(presetMatrix(this.node.preset),'如何从几何上理解「'+this.node.label+'」？'))
          Button(this.state==='mastered' ? '重新探究此概念' : '标记为已掌握',{type:ButtonType.Normal})
            .id('graph-progress').height(37).width('100%').borderRadius(8).fontSize(13).fontColor('#effaf5').backgroundColor('#175b4c')
            .onClick(()=>{
              const tracker=this.app.backend.context.tracker;
              if(this.state==='mastered'){tracker.revisit(this.selected);}
              else{tracker.recordPhysicalEvent('manual_node_mastered',{nodeId:this.selected});}
            })
          Button('重置进度').fontSize(12).height(30).fontColor('#cbd5e1').backgroundColor(Color.Transparent)
            .onClick(() => this.getUIContext().showAlertDialog({title:'重置认知进度？',message:'将恢复初始掌握状态并清除已记录的实践证据。',
              primaryButton:{value:'取消',action:() => {}},secondaryButton:{value:'重置进度',action:() => this.app.backend.context.tracker.resetProfile()}}))
        }.width('100%')
      }.alignItems(HorizontalAlign.Start).width('100%').padding(22)
    }.width(this.narrow ? '100%' : 330).height(this.narrow ? 590 : '100%').align(Alignment.TopStart)
      .backgroundColor(Theme.drawer)
  }
  @Builder
  diagram() {
    KnowledgeDagCanvas({selected:this.selected,selectNode:(id:string) => { this.selected=id; }})
      .layoutWeight(this.narrow ? 0 : 1).width(this.narrow ? '100%' : undefined).height(this.narrow ? 330 : '100%')
  }
  build() {
    Scroll() {
      Column({space:24}) {
        PageHeading({title:'线性代数探究式认知图谱',subtitle:'沿先修关系探索 12 个概念。选择节点可查看定义、常见误解与对应实验。',
          badge:'当前图谱掌握度评估：'+this.app.masteryLabel,
          ink:this.app.mastered>=4 ? '#047857' : '#a16207',fill:this.app.mastered>=4 ? '#ecfdf5' : '#fffbeb'})
        if (this.narrow) {
          Column() { this.diagram(); this.drawer() }.width('100%').clip(true).borderRadius(16)
        } else {
          Row() { this.diagram(); this.drawer() }.width('100%')
            .height(Math.max(525,Math.min(680,this.app.height-220))).clip(true).borderRadius(16)
        }
      }.width('94%').constraintSize({maxWidth:1280}).alignItems(HorizontalAlign.Start).padding({top:16,bottom:24})
    }.width('100%').height('100%').align(Alignment.Top)
  }
}
