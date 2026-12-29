import { graphNodes, GraphNode } from '../model/LearningContent';
import { concepts, Concept } from '../service/CognitiveTracker';
import { AppState, appState } from '../store/AppState';
import { Theme } from './Theme';

interface Segment { from:GraphNode; to:GraphNode; }
@ComponentV2
export struct KnowledgeDagCanvas {
  @Param selected: string = 'nullspace';
  @Event selectNode: (id:string) => void = () => {};
  @Local app: AppState = appState();
  private ctx: CanvasRenderingContext2D = new CanvasRenderingContext2D(new RenderingContextSettings(true));
  private ready:boolean=false;
  private edges: Segment[] = [];
  @Local filter:number=0;
  private filters:string[]=['全部概念','当前探究','已掌握','未解锁','先修路径'];
  visible(id:string):boolean {
    if(!this.filter){return true;}
    if(this.filter<4){return (this.app.nodeStates.get(id) ?? 'locked')===['','learning','mastered','locked'][this.filter];}
    const pending=[this.selected],seen=new Set<string>();
    while(pending.length){
      const next=pending.pop()!;
      if(next===id){return true;}
      if(!seen.has(next)){seen.add(next);for(const p of concepts.find((c:Concept)=>c.id===next)?.prereqs ?? []){pending.push(p);}}
    }
    return false;
  }
  @Local zoom:number=1;
  @Local hovered:string='';
  @Local panX:number=0;
  @Local panY:number=0;
  private dragX:number=0;
  private dragY:number=0;
  aboutToAppear(): void {
    for (const to of graphNodes) {
      const definition=concepts.find((n:Concept) => n.id===to.id)!;
      for (const id of definition.prereqs) { this.edges.push({from:graphNodes.find((n:GraphNode) => n.id===id)!,to:to}); }
    }
  }
  aboutToDisappear(): void { this.ready=false; }
  diagramScale(): number { return this.zoom*Math.min(this.ctx.width/1060,this.ctx.height/420); }
  @Monitor('filter','zoom','panX','panY','selected','hovered','app.nodeStates')
  draw(): void {
    if(!this.ready){return;}
    const c=this.ctx, s=this.diagramScale();
    if (s<=0) { return; }
    c.reset();
    c.save(); c.translate((c.width-1060*s)/2+this.panX,(c.height-420*s)/2+this.panY); c.scale(s,s);
    for (const edge of this.edges) {
      const a=edge.from,b=edge.to;
      const bothVisible=this.visible(a.id) && this.visible(b.id);
      if(!bothVisible && (this.filter===0 || this.filter===4)){continue;}
      const vertical=a.x===b.x;
      const sx=a.x+(vertical ? 0 : 22), sy=a.y+(vertical ? 22 : 0);
      const ex=b.x-(vertical ? 0 : 23), ey=b.y-(vertical ? 23 : 0);
      c.beginPath(); c.moveTo(sx,sy);
      c.bezierCurveTo((sx+ex)/2,sy,(sx+ex)/2,ey,ex,ey);
      c.strokeStyle=!bothVisible ? '#2241698c' : (b.id===this.selected || a.id===this.selected ? '#76cded' : '#41698c');
      c.lineWidth=bothVisible ? 2 : 1; c.setLineDash([6,4]); c.stroke();
      c.setLineDash([]); c.fillStyle=!bothVisible ? '#3341698c' : '#818cf8'; c.beginPath(); c.moveTo(ex,ey);
      if (vertical) { c.lineTo(ex-5,ey-10); c.lineTo(ex+5,ey-10); }
      else { c.lineTo(ex-10,ey-5); c.lineTo(ex-10,ey+5); }
      c.closePath(); c.fill();
    }
    c.textAlign='center'; c.textBaseline='middle';
    for (const n of graphNodes) {
      if(!this.visible(n.id)){continue;}
      const state=this.app.nodeStates.get(n.id);
      const color=state==='mastered' ? Theme.emerald : state==='learning' ? Theme.amber : '#475569';
      if (state==='mastered' || n.id===this.selected || n.id===this.hovered) {
        c.beginPath(); c.arc(n.x,n.y,25,0,2*Math.PI); c.setLineDash(state==='mastered' ? [4,4] : []);
        c.strokeStyle=n.id===this.hovered ? '#ffffff' : n.id===this.selected ? Theme.ice : '#347b71'; c.lineWidth=1.8; c.stroke(); c.setLineDash([]);
      }
      c.beginPath(); c.arc(n.x,n.y,20,0,2*Math.PI);
      c.shadowBlur=state==='locked' ? 0 : 14; c.shadowColor=color; c.fillStyle='#101a2b'; c.fill();
      c.shadowBlur=0; c.strokeStyle=color; c.lineWidth=state==='learning' ? 3.5 : 2.5; c.stroke();
      c.fillStyle=state==='learning' ? Theme.amber : '#f1f5f9'; c.font='bold '+this.getUIContext().vp2px(16)+'px sans-serif';
      c.fillText(state==='mastered' ? '✓' : state==='learning' ? '✦' : '🔒',n.x,n.y);
      c.font='bold '+this.getUIContext().vp2px(13)+'px sans-serif';
      const width=c.measureText(n.label).width+10;
      c.fillStyle=n.id===this.hovered || n.id===this.selected ? '#192c40' : Theme.graph;
      c.fillRect(n.x-width/2,n.y+23,width,21);
      c.fillStyle='#e0ebf5';c.fillText(n.label,n.x,n.y+33);
    }
    c.restore();
  }
  hit(x:number,y:number): string {
    const s=this.diagramScale();
    if (!s) { return ''; }
    const u=(x-(this.ctx.width-1060*s)/2-this.panX)/s, v=(y-(this.ctx.height-420*s)/2-this.panY)/s;
    for (const n of graphNodes) {
      if(!this.visible(n.id)){continue;}
      if (Math.hypot(u-n.x,v-n.y)<=26 || (Math.abs(u-n.x)<=70 && Math.abs(v-n.y-33)<10)) {
        return n.id;
      }
    }
    return '';
  }
  adjust(factor:number,x:number,y:number):void {
    const next=Math.min(3,Math.max(.65,this.zoom*factor)),ratio=next/this.zoom;
    this.panX=(x-this.ctx.width/2)*(1-ratio)+this.panX*ratio;
    this.panY=(y-this.ctx.height/2)*(1-ratio)+this.panY*ratio;this.zoom=next;
  }
  build() {
    Stack({alignContent:Alignment.BottomStart}){
    Canvas(this.ctx).width('100%').height('100%').backgroundColor(Theme.graph).id('knowledgeDag')
      .accessibilityText('线性代数概念依赖图').onReady(() => {this.ready=true;this.draw();}).onSizeChange(()=>this.draw())
      .onMouse((e:MouseEvent)=>{this.hovered=this.hit(e.x,e.y);}).onHover((inside:boolean)=>{if(!inside){this.hovered='';}})
      .onAxisEvent((e:AxisEvent)=>this.adjust(e.getVerticalAxisValue()>0 ? .9 : 1.1,e.x,e.y))
      .gesture(GestureGroup(GestureMode.Exclusive,
        PanGesture({distance:4}).onActionStart(()=>{this.dragX=this.panX;this.dragY=this.panY;})
          .onActionUpdate((e:GestureEvent)=>{this.panX=this.dragX+e.offsetX;this.panY=this.dragY+e.offsetY;}),
        TapGesture().onAction((e:GestureEvent)=>{const p=e.fingerList[0];if(p){const id=this.hit(p.localX,p.localY);if(id){this.selectNode(id);}}})
      ))
      Row({space:5}){
        Button('−').id('graph-minus').accessibilityText('缩小图谱').height(28).width(30).padding(0).backgroundColor('#203348').onClick(()=>this.adjust(.8,this.ctx.width/2,this.ctx.height/2))
        Button(Math.round(this.zoom*100)+'%').height(28).fontSize(12).backgroundColor('#203348').onClick(()=>{this.zoom=1;this.panX=0;this.panY=0;})
        Button('+').id('graph-plus').accessibilityText('放大图谱').height(28).width(30).padding(0).backgroundColor('#203348').onClick(()=>this.adjust(1.25,this.ctx.width/2,this.ctx.height/2))
        Select(this.filters.map((v:string):SelectOption=>({value:v}))).id('graph-filter').selected(this.filter).value(this.filters[this.filter])
          .fontColor('#dceaf4').font({size:12}).backgroundColor('#203348').height(28).showInSubWindow(false)
          .onSelect((i:number)=>{this.filter=i;this.hovered='';})
        if(this.hovered){Text(graphNodes.find((n:GraphNode)=>n.id===this.hovered)?.label ?? '').fontSize(13).fontColor('#bfe7fa').padding(5).backgroundColor('#192638')}
      }.padding(12)
    }.width('100%').height('100%').clip(true)
  }
}
