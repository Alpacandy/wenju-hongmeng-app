import { AppState, appState } from '../store/AppState';
import { harborReading, HarborReading } from '../model/Harbor';
import { clamp } from '../model/StudioGeometry';

@ComponentV2
export struct HarborLab {
  @Local app: AppState = appState();
  @Param shortPanel:boolean=false;
  private ctx: CanvasRenderingContext2D = new CanvasRenderingContext2D(new RenderingContextSettings(true));
  private start: number = 0;
  private unit: number = 1;
  @Computed get reading(): HarborReading { return harborReading(this.app.harborTick); }
  @Monitor('app.harborTick') changed(): void { this.draw(); }
  @Monitor('app.activeSessionId') switched(): void { this.stop(); this.draw(); }
  aboutToDisappear(): void { this.stop(); }

  stop(): void { this.app.finishMotion(); }
  move(value: number, save: boolean = true): void {
    this.stop();
    this.app.moveHarbor(clamp(Math.round(value), -40, 40));
    if (save) { this.app.saveNow(); }
  }
  play():void { this.app.toggleMotion(); }

  line(x: number, y: number, x2: number, y2: number, color: string, width: number = 1): void {
    const c = this.ctx;
    c.beginPath(); c.strokeStyle = color; c.lineWidth = width; c.moveTo(x, y); c.lineTo(x2, y2); c.stroke();
  }
  dot(x: number, y: number, radius: number, color: string): void {
    const c = this.ctx;
    c.beginPath(); c.fillStyle = color; c.arc(x, y, radius, 0, 2 * Math.PI); c.fill();
  }
  boat(x: number, y: number): void {
    const c = this.ctx;
    c.save(); c.translate(x, y);
    this.line(-22, 6, 22, 6, '#59c9dc', 1.5);
    this.line(-14, 11, 13, 11, '#4aa0ba', 1);
    this.line(-2, -38, -2, 0, '#d5f7ff', 1.5);
    c.beginPath(); c.moveTo(1, -36); c.lineTo(1, -5); c.lineTo(18, -5);
    c.quadraticCurveTo(16, -19, 1, -36); c.fillStyle = '#fff8df'; c.fill();
    c.beginPath(); c.moveTo(-5, -26); c.lineTo(-5, -5); c.lineTo(-18, -5);
    c.closePath(); c.fillStyle = '#ffc16b'; c.fill();
    c.beginPath(); c.moveTo(-23, -2); c.lineTo(22, -2); c.lineTo(15, 4); c.lineTo(-17, 4);
    c.closePath(); c.fillStyle = '#fff9eb'; c.fill();
    c.restore();
  }
  draw(): void {
    const c = this.ctx, w = c.width, h = c.height;
    if (w < 80 || h < 80) { return; }
    const x = w / 2, unit = Math.max(1, Math.min((w-60)/8, (h-94)/3));
    this.unit = unit;
    const y = Math.max(44, (h-3*unit)/2 - 3), coast = y + 3*unit;
    const dock = x + this.app.harborTick / 10*unit;
    const sea = c.createLinearGradient(0, 0, 0, coast);
    sea.addColorStop(0, '#0b213e'); sea.addColorStop(.67, '#0c4962'); sea.addColorStop(1, '#137783');
    c.fillStyle = sea; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 68; i++) {
      const px = (i * 173 + 41) % w, py = (i * 59 + 7) % coast;
      this.line(px, py, px + 6 + (i % 4)*3, py, 'rgba(184,235,247,0.14)');
    }
    c.save(); c.beginPath(); c.rect(0, 0, w, coast); c.clip();
    c.lineWidth = 1;
    for (let i = 1; i <= 5; i++) {
      c.strokeStyle = i === 3 ? 'rgba(123,242,229,0.36)' : 'rgba(215,240,255,0.12)';
      c.beginPath(); c.arc(x, y, unit*i, 0, Math.PI); c.stroke();
    }
    c.restore();
    c.fillStyle = '#163946'; c.fillRect(0, coast, w, h-coast);
    this.line(0, coast+4, w, coast+4, '#977e5d', 4);
    this.line(0, coast, w, coast, '#ffdfa4', 3);
    c.fillStyle = '#d4ebed'; c.textAlign = 'center'; c.font = '22px sans-serif';
    for (let k = -4; k <= 4; k++) {
      this.line(x+k*unit, coast+6, x+k*unit, coast+12, '#a0c1c5');
      if (unit>22 || k%2===0) { c.fillText(String(k), x+k*unit, coast+29); }
    }
    c.beginPath(); c.moveTo(x, y); c.lineTo(dock, coast); c.lineTo(x, coast);
    c.closePath(); c.fillStyle = 'rgba(95,236,217,0.14)'; c.fill();
    c.setLineDash([5,5]); this.line(x, y, x, coast, '#91deed', 1.5); c.setLineDash([]);
    const dir = dock >= x ? 1 : -1;
    this.line(x, coast-11, x+dir*11, coast-11, '#c5e8ed');
    this.line(x+dir*11, coast-11, x+dir*11, coast, '#c5e8ed');
    this.line(x, y, dock, coast, '#7efbe2', 3);
    c.fillStyle = '#c5eef4'; c.fillText('3 km', x-dir*24, (coast+y)/2);
    c.fillStyle = '#ffffff'; c.font = 'bold 24px sans-serif';
    if (Math.abs(dock-x) > 42) {
      c.fillText(harborReading(this.app.harborTick).distance.toFixed(2)+' km', (x+dock)/2 + dir*34, (coast+y)/2 - 7);
    }
    this.dot(dock, coast, 17, 'rgba(125,255,226,0.24)');
    this.dot(dock, coast, 10, '#0f3847'); this.dot(dock, coast, 7, '#85ffe2');
    if (h-coast > 85) {
      c.fillStyle = '#b3dadc'; c.font = '24px sans-serif';
      c.fillText('海岸线    ·    x 轴    /    千米', x, coast + 62);
    }
    this.boat(x, y);
  }

  explain(): void {
    this.stop();
    this.getUIContext().showAlertDialog({
      title: '为什么垂直靠岸最近？',
      message: '把海岸看成一条直线。帆船离岸 3 千米，靠岸点沿岸偏离垂足 x 千米。\n\n勾股定理给出 d² = 3² + x²。因为 x² 不小于零，只有 x = 0 时，航程 d 才能达到最短的 3 千米。这个靠岸点就是帆船在岸线上的正交投影。',
      confirm: { value: '回到实验', action: () => {} }
    });
  }
  @Builder
  control(title: string, id: string, run: () => void) {
    Button(title).id(id).height(this.shortPanel?27:31).fontSize(12).margin(this.shortPanel?2:0)
      .padding({left:this.shortPanel?7:11,right:this.shortPanel?7:11})
      .fontColor('#dbedf6').backgroundColor('#1b3851').borderRadius(9).onClick(run)
  }
  @Builder
  diagram(){
    Canvas(this.ctx).id('harbor-map').width('100%').layoutWeight(1).borderRadius(16).clip(true)
      .onReady(()=>this.draw()).onSizeChange(()=>this.draw())
      .onClick((e:ClickEvent)=>this.move((e.x-this.ctx.width/2)*10/this.unit))
      .gesture(PanGesture({distance:2,direction:PanDirection.Horizontal})
        .onActionStart(()=>{this.stop();this.start=this.app.harborTick;})
        .onActionUpdate((e:GestureEvent)=>this.move(this.start+e.offsetX*10/this.unit,false))
        .onActionEnd(()=>{this.app.saveNow();}))
  }
  @Builder
  slider(){
    Row({space: 8}) {
      Text('靠岸位置  '+this.reading.offset.toFixed(1)+' km').id('harbor-offset').fontSize(this.shortPanel?11:13).fontColor('#d6edf5')
      Slider({value:this.app.harborTick, min:-40, max:40, step:1}).id('harbor-slider').height(this.shortPanel?28:40).layoutWeight(1)
        .selectedColor('#5be6cc').blockColor('#b8fff1').trackColor('#2a536c')
        .onChange((v:number,mode:SliderChangeMode)=>this.move(v,mode===SliderChangeMode.End || mode===SliderChangeMode.Click))
    }.width('100%')
  }
  @Builder
  presets(){
    Button(this.app.labPlaying?'暂停':this.app.labProgress>0?'继续':'演示').id('harbor-play')
      .height(this.shortPanel?27:31).fontSize(12).margin(this.shortPanel?2:0)
      .padding({left:this.shortPanel?7:11,right:this.shortPanel?7:11}).fontColor('#dbedf6')
      .backgroundColor('#1b3851').borderRadius(9).onClick(()=>this.play())
    this.control('左移 4 km','harbor-left',()=>this.move(-40))
    this.control('左移 2 km','harbor-mid',()=>this.move(-20))
    this.control('垂直靠岸','harbor-zero',()=>this.move(0))
    this.control('右移 4 km','harbor-right',()=>this.move(40))
    this.control('为什么','harbor-why',()=>this.explain())
  }
  @Builder
  cite(){
    Button('引用到提问').id('harbor-cite').height(this.shortPanel?29:34).fontSize(13).fontWeight(FontWeight.Bold)
      .fontColor('#062b39').backgroundColor('#80f2dc').onClick(()=>{this.stop();this.app.citeExperiment();})
  }
  @Builder
  distance(){
    Text(this.reading.distance.toFixed(3)+' km').id('harbor-distance').fontColor('#7efbe2')
      .fontSize(this.shortPanel?17:21).fontWeight(FontWeight.Bold)
  }
  @Builder
  landscape(){
    Row({space:12}){
      Column({space:5}){
        Text('从哪里靠岸，航程最短？').fontSize(14).fontWeight(FontWeight.Bold).fontColor('#f1fbff').width('100%')
        this.diagram()
        Text(this.app.harborTick===0 ? '垂直靠岸，航程最短。' : '比垂直靠岸多走 '+(this.reading.distance-3).toFixed(3)+' km')
          .fontSize(13).fontColor('#bee8ef').width('100%').lineHeight(16)
      }.height('100%').layoutWeight(1)
      Column({space:4}){
        Row(){
          Text('当前航程').fontSize(11).fontColor('#b4d4e2')
          Blank()
          this.distance()
        }.width('100%')
        this.slider()
        Scroll(){
          Flex({wrap:FlexWrap.Wrap,alignItems:ItemAlign.Center}){this.presets()}.width('100%')
        }.width('100%').layoutWeight(1).scrollBar(BarState.Auto).align(Alignment.Top)
        Row(){this.cite()}.width('100%').justifyContent(FlexAlign.End)
      }.height('100%').width(this.app.width<620?184:204)
    }.width('100%').height('100%').padding({left:13,right:13,top:9,bottom:10}).backgroundColor('#0a1c2e')
  }
  @Builder
  content(){
    Column({space: 10}) {
      Row() {
        Column({space: 4}) {
          Text('从哪里靠岸，航程最短？').fontSize(18).fontWeight(FontWeight.Bold).fontColor('#f1fbff')
          Text('沿海岸拖动绿色圆点，观察航程。').fontSize(12).fontColor('#a8c8dc')
        }.alignItems(HorizontalAlign.Start).layoutWeight(1)
        Column({space: 2}) {
          Text('当前航程').fontSize(11).fontColor('#b4d4e2')
          this.distance()
        }.alignItems(HorizontalAlign.End)
      }.width('100%')
      this.diagram()
      this.slider()
      Scroll(){Row({space: 6}) {
        this.presets()
      }}.width('100%').height(33).scrollable(ScrollDirection.Horizontal).scrollBar(BarState.Off).align(Alignment.Start)
      Row({space: 10}) {
        Text(this.app.harborTick===0 ? '垂直靠岸，航程最短。' : '比垂直靠岸多走 '+(this.reading.distance-3).toFixed(3)+' km')
          .fontSize(13).fontColor('#bee8ef').layoutWeight(1)
        this.cite()
      }.width('100%')
    }.width('100%').height('100%').padding({left:18,right:18,top:14,bottom:16}).backgroundColor('#0a1c2e')
  }
  build(){
    if(this.shortPanel){this.landscape()}else{this.content()}
  }
}
