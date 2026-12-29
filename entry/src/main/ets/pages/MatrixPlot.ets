import { analyze, compact } from '../model/Matrix';

@Component
export struct MatrixPlot {
  @Prop @Watch('redraw') matrix: number[] = [1,0,0,1];
  @Prop @Watch('redraw') reference: number[] = [];
  onEdit: (m: number[]) => void = () => {};
  private ctx: CanvasRenderingContext2D = new CanvasRenderingContext2D(new RenderingContextSettings(true));
  private plotWidth: number = 0;
  private plotHeight: number = 0;
  @Link zoom: number;
  @Link shiftX: number;
  @Link shiftY: number;
  private startX: number = 0;
  private startY: number = 0;
  private handle: number = -1;
  private draft: number[] = [];
  private ready: boolean = false;

  private scaleUnit(): number { return Math.max(8,Math.min(this.plotWidth,this.plotHeight)*0.19*this.zoom); }
  private x(n: number): number { return this.plotWidth/2+this.shiftX+n*this.scaleUnit(); }
  private y(n: number): number { return this.plotHeight/2+this.shiftY-n*this.scaleUnit(); }

  private line(x: number,y: number,u: number,v: number,color: string,width: number): void {
    const c=this.ctx;c.strokeStyle=color;c.lineWidth=width;c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.stroke();
  }
  private arrow(a: number,b: number,color: string,label: string): void {
    const c=this.ctx,x=this.x(a),y=this.y(b);
    this.line(this.x(0),this.y(0),x,y,color,3);
    c.fillStyle=color;c.beginPath();c.arc(x,y,5,0,Math.PI*2);c.fill();c.font='13px sans-serif';c.fillText(label,x+8,y-9);
  }
  private redraw(): void {
    if(!this.ready || !this.plotWidth || !this.plotHeight){return;}
    const c=this.ctx,m=this.draft.length?this.draft:this.matrix;
    c.clearRect(0,0,this.plotWidth,this.plotHeight);c.fillStyle='#14293D';c.fillRect(0,0,this.plotWidth,this.plotHeight);
    const s=this.scaleUnit(), ox=this.x(0), oy=this.y(0);
    for(let i=ox%s;i<this.plotWidth;i+=s){ this.line(i,0,i,this.plotHeight,'#324454',0.8); }
    for(let i=oy%s;i<this.plotHeight;i+=s){ this.line(0,i,this.plotWidth,i,'#324454',0.8); }
    for(let i=-6;i<=6;i++){
      this.line(this.x(i*m[0]-6*m[1]),this.y(i*m[2]-6*m[3]),this.x(i*m[0]+6*m[1]),this.y(i*m[2]+6*m[3]),'#436D79',1);
      this.line(this.x(-6*m[0]+i*m[1]),this.y(-6*m[2]+i*m[3]),this.x(6*m[0]+i*m[1]),this.y(6*m[2]+i*m[3]),'#436D79',1);
    }
    this.line(0,oy,this.plotWidth,oy,'#849BAD',1);this.line(ox,0,ox,this.plotHeight,'#849BAD',1);
    c.fillStyle='#58BDBE50';c.beginPath();c.moveTo(ox,oy);c.lineTo(this.x(m[0]),this.y(m[2]));
    c.lineTo(this.x(m[0]+m[1]),this.y(m[2]+m[3]));c.lineTo(this.x(m[1]),this.y(m[3]));c.closePath();c.fill();
    if(this.reference.length===4){this.arrow(this.reference[0],this.reference[2],'#E7B862','B₁');this.arrow(this.reference[1],this.reference[3],'#EECEA0','B₂');}
    this.arrow(m[0],m[2],'#7FDCD9','Ae₁');this.arrow(m[1],m[3],'#C5B2F9','Ae₂');
    const facts=analyze(m);
    c.fillStyle='#E8F3F9';c.font='14px sans-serif';c.fillText('det A = '+compact(facts.det)+'      rank A = '+facts.rank,16,26);
  }

  build() {
    Canvas(this.ctx).width('100%').height('100%').borderRadius(12)
      .onReady(()=>{this.ready=true;this.redraw();})
      .onAreaChange((_old: Area,a: Area)=>{this.plotWidth=Number(a.width);this.plotHeight=Number(a.height);this.redraw();})
      .onAxisEvent((e: AxisEvent)=>{this.zoom=Math.max(0.25,Math.min(4,this.zoom*(e.getVerticalAxisValue()>0?0.90:1.11)));this.redraw();})
      .gesture(PanGesture({distance:1}).onActionStart((e: GestureEvent)=>{
        const p=e.fingerList[0];if(!p){return;}
        this.startX=this.shiftX;this.startY=this.shiftY;this.handle=-1;
        for(let i=0;i<2;i++){if(Math.hypot(p.localX-this.x(this.matrix[i]),p.localY-this.y(this.matrix[i+2]))<18){this.handle=i;break;}}
        this.draft=this.matrix.slice();
      }).onActionUpdate((e: GestureEvent)=>{
        if(this.handle<0){this.shiftX=this.startX+e.offsetX;this.shiftY=this.startY+e.offsetY;}
        else {this.draft[this.handle]=this.matrix[this.handle]+e.offsetX/this.scaleUnit();
          this.draft[this.handle+2]=this.matrix[this.handle+2]-e.offsetY/this.scaleUnit();}
        this.redraw();
      }).onActionEnd(()=>{
        const result=this.draft;this.draft=[];if(this.handle>=0 && result.length===4){this.onEdit(result);}this.redraw();
      }).onActionCancel(()=>{this.draft=[];this.redraw();}))
  }
}
