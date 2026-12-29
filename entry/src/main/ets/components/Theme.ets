import { pointer } from '@kit.InputKit';
import { LengthMetrics } from '@kit.ArkUI';

export class Theme {
  static readonly outer: string = '#0d1726';
  static readonly paper: string = '#f8fafc';
  static readonly navy: string = '#1e3557';
  static readonly deep: string = '#162843';
  static readonly canvas: string = '#091424';
  static readonly graph: string = '#090d16';
  static readonly drawer: string = '#0c1220';
  static readonly ink: string = '#0f172a';
  static readonly muted: string = '#566981';
  static readonly line: string = '#dbe4ef';
  static readonly blue: string = '#0284c7';
  static readonly ice: string = '#38bdf8';
  static readonly amber: string = '#f59e0b';
  static readonly cyan: string = '#06b6d4';
  static readonly pink: string = '#ec4899';
  static readonly emerald: string = '#10b981';
}

@ComponentV2
export struct PaperGrid {
  private ctx: CanvasRenderingContext2D = new CanvasRenderingContext2D(new RenderingContextSettings(true));
  draw(): void {
    const c = this.ctx;
    c.clearRect(0,0,c.width,c.height);
    c.fillStyle = '#cbd5e1';
    c.beginPath();
    for (let x=14; x<c.width; x+=28) {
      for (let y=14; y<c.height; y+=28) { c.rect(x,y,1.5,1.5); }
    }
    c.fill();
  }
  build() {
    Canvas(this.ctx).width('100%').height('100%').backgroundColor(Theme.paper)
      .onReady(() => this.draw()).onSizeChange(()=>this.draw()).hitTestBehavior(HitTestMode.None)
  }
}

@ComponentV2
export struct Tag {
  @Param label: string = '';
  @Param ink: string = Theme.blue;
  @Param fill: string = '#eff8ff';
  build() {
    Text(this.label).fontSize(12).fontWeight(FontWeight.Medium).fontColor(this.ink)
      .padding({left:10,right:10,top:5,bottom:5}).backgroundColor(this.fill).borderRadius(14)
  }
}

@ComponentV2
export struct Action {
  @Param actionId:string='';
  @Param label: string = '';
  @Param fill: string = Theme.paper;
  @Param ink: string = '#334155';
  @Param small: boolean = false;
  @Local hovered:boolean=false;
  @Event run: () => void = () => {};
  hover(value:boolean):void {
    this.hovered=value;
    const cursor=this.getUIContext().getCursorController();
    if(value){cursor.setCursor(pointer.PointerStyle.HAND_POINTING);}else{cursor.restoreDefault();}
  }
  aboutToDisappear():void{if(this.hovered){this.getUIContext().getCursorController().restoreDefault();}}
  build() {
    Button(this.label, {type: ButtonType.Normal}).id(this.actionId).fontSize(this.small ? 12 : 13).fontColor(this.ink)
      .fontWeight(FontWeight.Medium).height(this.small ? 28 : 37).padding({left:11,right:11})
      .borderRadius(this.small ? 7 : 9).backgroundColor(this.fill).hoverEffect(HoverEffect.Highlight)
      .shadow({radius:this.hovered ? 8 : 0,color:'#262b526f',offsetY:this.hovered ? 2 : 0})
      .onHover((v:boolean)=>this.hover(v))
      .border({width: 1, radius:this.small ? 7 : 9, color: this.fill === Theme.paper ? Theme.line : this.fill}).onClick(() => this.run())
  }
}

@ComponentV2
export struct PageHeading {
  @Param title: string = '';
  @Param subtitle: string = '';
  @Param badge: string = '';
  @Param ink: string = Theme.blue;
  @Param fill: string = '#eff6ff';
  build() {
    Flex({wrap: FlexWrap.Wrap, alignItems: ItemAlign.End, justifyContent: FlexAlign.SpaceBetween, space: {main: LengthMetrics.vp(15),cross:LengthMetrics.vp(8)}}) {
      Column({space:8}) {
        Text(this.title).fontSize(27).fontWeight(FontWeight.Bold).fontColor(Theme.ink)
        Text(this.subtitle).fontSize(15).fontColor(Theme.muted).lineHeight(23)
      }.alignItems(HorizontalAlign.Start).constraintSize({maxWidth:730})
      if(this.badge){Tag({label:this.badge,ink:this.ink,fill:this.fill})}
    }.width('100%').padding({bottom:18}).border({width:{bottom:1},color:Theme.line})
  }
}
