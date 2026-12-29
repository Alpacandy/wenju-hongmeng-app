import { CubistTesseractCanvas } from '../components/CubistTesseractCanvas';
import { Theme } from '../components/Theme';
import { AppState, appState } from '../store/AppState';

@ComponentV2
export struct LandingView {
  private app: AppState = appState();
  private grid: CanvasRenderingContext2D = new CanvasRenderingContext2D(new RenderingContextSettings(true));
  private titleColors: string[] = ['#f8fafc','#e0f2fe','#cdeeff','#bae6fd','#a4defa','#91dafa','#7dd3fc','#60c9f8','#38bdf8'];
  @Computed get narrow(): boolean { return this.app.width < 495 || this.app.height>this.app.width; }
  drawBackdrop(): void {
    const c=this.grid;
    c.clearRect(0,0,c.width,c.height);
    const radius = Math.max(c.width,c.height)*.6;
    const gradient=c.createRadialGradient(c.width*.4,c.height*.42,0,c.width*.4,c.height*.42,radius);
    gradient.addColorStop(0,'rgba(14, 165, 233, 0.18)'); gradient.addColorStop(1,'rgba(14,165,233,0)');
    c.fillStyle=gradient; c.fillRect(0,0,c.width,c.height);
    const indigo=c.createRadialGradient(c.width*.86,c.height*.78,0,c.width*.86,c.height*.78,radius*.65);
    indigo.addColorStop(0,'rgba(99, 102, 241, 0.11)'); indigo.addColorStop(1,'rgba(99,102,241,0)');
    c.fillStyle=indigo; c.fillRect(0,0,c.width,c.height);
    c.strokeStyle='rgba(203, 213, 225, 0.055)'; c.lineWidth=.7; c.beginPath();
    for (let x=0;x<c.width;x+=32) { c.moveTo(x,0); c.lineTo(x,c.height); }
    for (let y=0;y<c.height;y+=32) { c.moveTo(0,y); c.lineTo(c.width,y); }
    c.stroke();
  }
  @Builder
  hero() {
    Stack({alignContent:Alignment.TopStart}) {
      Canvas(this.grid).width('100%').height('100%').onReady(() => {
        this.drawBackdrop();
      }).onSizeChange(()=>this.drawBackdrop()).opacity(.85)
      Column() {
        Row({space:12}) {
          Text('W').width(36).height(36).textAlign(TextAlign.Center).fontWeight(FontWeight.Bold)
            .fontSize(20).fontColor(Theme.navy).backgroundColor(Color.White).borderRadius(10)
          Text('问矩').fontSize(24).fontWeight(FontWeight.Bold).fontColor(Color.White)
        }
        Column() {
          Text() {
            ForEach(Array.from('让矩阵在空间中舒展'), (letter:string,i:number) => {
              Span(letter).fontColor(this.titleColors[i])
            })
          }.fontSize(this.heroSize()).fontWeight(FontWeight.Bolder)
          Text('探寻代数几何本质').fontSize(this.heroSize()).fontWeight(FontWeight.Bolder).fontColor('#e2e8f0')
          Text('拖动基向量，观察矩阵如何改变面积与方向。在画板上构造反例，与助教一起验证你的猜想。')
            .fontSize(this.app.width<760 ? 13 : 16).lineHeight(this.app.width<760 ? 20 : 28).fontColor('#d1e0ef')
            .constraintSize({maxWidth:565}).margin({top:this.app.width<760 ? 10 : 24})
          Button('进入实验探究工作台   →',{type:ButtonType.Capsule}).borderRadius(28).fontSize(this.app.width<760 ? 13 : 17).fontWeight(FontWeight.Bold).fontColor(Theme.deep)
            .height(this.app.width<760 ? 38 : 52).padding({left:this.app.width<760 ? 14 : 32,right:this.app.width<760 ? 14 : 32}).backgroundColor(Color.White)
            .shadow({radius:16,color:'#50122034',offsetY:5}).hoverEffect(HoverEffect.Highlight).margin({top:this.app.width<760 ? 14 : 34}).onClick(() => this.app.navigate('studio'))
          Row({space:10}){
          Button('浏览内置实验  ↗').id('landing-labs').height(34).fontSize(14).fontColor('#8cf3dc')
            .padding({left:2,right:8}).backgroundColor(Color.Transparent).margin({top:8})
            .onClick(()=>this.app.openGallery())
          Button('试一试   ·   最短航线  ↗').id('landing-harbor').height(34).fontSize(14).fontColor('#96f0e5')
            .padding({left:2,right:12}).backgroundColor(Color.Transparent).margin({top:8})
            .onClick(()=>this.app.showHarbor())
          }
        }.alignItems(HorizontalAlign.Start).justifyContent(FlexAlign.Center).layoutWeight(1).width('100%')
      }.alignItems(HorizontalAlign.Start).width('100%').height('100%')
        .padding({left:this.narrow ? 24 : '7%',right:this.narrow ? 24 : '7%',top:this.app.width<760 ? 16 : 40,bottom:20})
    }.linearGradient({angle:145,colors:[[Theme.navy,0],[Theme.deep,1]]})
      .width(this.narrow ? '100%' : '50%').height(this.narrow ? 375 : '100%')
  }
  heroSize(): number { return this.narrow ? 30 : Math.min(54, Math.floor(this.app.width*.034)); }
  build() {
    if (this.narrow) {
      Scroll() {
        Column() {
          this.hero()
          CubistTesseractCanvas().height(315)
        }.width('100%').borderRadius(28).clip(true)
      }.height('100%').padding(20).backgroundColor(Theme.outer)
    } else {
      Stack() {
        Row() {
          this.hero()
          CubistTesseractCanvas().layoutWeight(1)
        }.borderRadius(28).clip(true).width('100%').height('100%')
      }.width('100%').height('100%').padding(16)
    }
  }
}
