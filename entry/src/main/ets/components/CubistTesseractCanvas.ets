import { CanvasFrames } from './CanvasFrames';
import { drawing, common2D } from '@kit.ArkGraphics2D';
import { LengthMetricsUnit } from '@kit.ArkUI';
import { PaperGrid } from './Theme';

interface Projected extends common2D.Point { z: number; }
interface Face { corners: number[]; index: number; depth: number; }
// Pack the six reference face colors as ARGB values for ArkGraphics2D.
const colors: number[] = [0x732563eb,0x610ea5e9,0x6bf59e0b,0xd9ffffff,0x520284c7,0x59d97706];
const ink = 0xff0f172a;

@ComponentV2
export struct CubistTesseractCanvas {
  private ctx: DrawingRenderingContext = new DrawingRenderingContext(LengthMetricsUnit.PX);
  private widthPx: number = 0;
  private heightPx: number = 0;
  private density: number = 1;
  private brush: drawing.Brush = new drawing.Brush();
  private pen: drawing.Pen = new drawing.Pen();
  private frames: CanvasFrames = new CanvasFrames();
  private polygon:drawing.Path=new drawing.Path();
  private vertices: number[][] = [];
  private projected: Projected[] = [];
  private quad: Projected[] = [];
  private sums: number[] = [0,0,0,0];
  private hatchPool: common2D.Point[] = [];
  private strokes: common2D.Point[] = [];
  private lightLines: common2D.Point[] = [];
  private heavyLines: common2D.Point[] = [];
  private edges: number[][] = [];
  private faces: Face[] = [];
  private pitch: number = 0.42;
  private yaw: number = 0.58;
  private xw: number = 0.15;
  private zw: number = 0.08;
  private zoom: number = 1;
  private targetZoom:number=1;
  private pinchStart: number = 1;
  private lastX: number = 0;
  private lastY: number = 0;
  private velocityX: number = 0;
  private velocityY: number = 0;
  private dragging: boolean = false;
  private released: number = 0;
  aboutToAppear(): void {
    this.density=this.getUIContext().vp2px(1);
    this.brush.setColor(0xffffffff);
    this.pen.setColor(ink);
    this.pen.setAntiAlias(true);
    this.pen.setStrokeWidth(5*this.density);
    this.pen.setCapStyle(drawing.CapStyle.ROUND_CAP);
    for (let i=0;i<16;i++) {
      this.vertices.push([8,4,2,1].map((bit:number) => (i & bit) ? .9 : -.9));
      this.projected.push({x:0,y:0,z:0});
      for (const bit of [8,4,2,1]) {
        if (!(i & bit)) { this.edges.push([i,i|bit]); }
      }
    }
    for (const a of [8,4,2,1]) {
      for (const b of [8,4,2,1]) {
        if (b >= a) { continue; }
        for (let i=0;i<16;i++) {
          if (!(i & (a|b))) { this.faces.push({corners:[i,i|a,i|a|b,i|b],index:this.faces.length,depth:0}); }
        }
      }
    }
  }
  aboutToDisappear(): void { this.frames.stop(); }
  project(v: number[], scale: number, out: Projected): void {
    const x = v[0]*Math.cos(this.xw)-v[3]*Math.sin(this.xw);
    const w = v[0]*Math.sin(this.xw)+v[3]*Math.cos(this.xw);
    const z = v[2]*Math.cos(this.zw)-w*Math.sin(this.zw);
    const f = 2.6/(2.6+v[2]*Math.sin(this.zw)+w*Math.cos(this.zw));
    const u = (x*Math.cos(this.yaw)+z*Math.sin(this.yaw))*f;
    const t = (-x*Math.sin(this.yaw)+z*Math.cos(this.yaw))*f;
    const h = v[1]*f*Math.cos(this.pitch)-t*Math.sin(this.pitch);
    const depth = v[1]*f*Math.sin(this.pitch)+t*Math.cos(this.pitch);
    const perspective = scale*4.8/(4.8+depth);
    out.x=this.widthPx/2+u*perspective;
    out.y=this.heightPx/2+h*perspective;
    out.z=depth;
  }
  draw(dt: number): void {
    const size = this.ctx.size;
    this.widthPx=size.width; this.heightPx=size.height;
    const side = Math.min(this.widthPx,this.heightPx);
    if (side<=0) { return; }
    this.xw += .168*dt;
    this.zw += .108*dt;
    if (!this.dragging) {
      this.pitch += this.velocityY*dt;
      this.yaw += this.velocityX*dt + (Date.now()-this.released>3000 ? .108*dt : 0);
      const decay = Math.exp(-4*dt);
      this.velocityX *= decay;
      this.velocityY *= decay;
    }
    const canvas=this.ctx.canvas;
    canvas.clear(0);
    this.zoom+=(this.targetZoom-this.zoom)*(1-Math.exp(-14*dt));
    const scale = side*.151*this.zoom;
    const p=this.projected;
    for (let i=0;i<16;i++) { this.project(this.vertices[i],scale,p[i]); }
    for (const f of this.faces) {
      const cs=f.corners;
      f.depth = p[cs[0]].z+p[cs[1]].z+p[cs[2]].z+p[cs[3]].z;
    }
    this.faces.sort((a:Face,b:Face) => b.depth-a.depth);
    for (const f of this.faces) {
      const cs=f.corners;
      this.quad[0]=p[cs[0]]; this.quad[1]=p[cs[1]]; this.quad[2]=p[cs[2]]; this.quad[3]=p[cs[3]];
      const q=this.quad;
      const polygon=this.polygon;polygon.reset();
      polygon.moveTo(q[0].x,q[0].y);
      for (let i=1;i<4;i++) { polygon.lineTo(q[i].x,q[i].y); }
      polygon.close();
      const faceColor=colors[f.index%6];
      const luminance=.96+.15*Math.tanh(-f.depth*.25);
      const red=Math.min(255,Math.round(((faceColor>>>16)&255)*luminance));
      const green=Math.min(255,Math.round(((faceColor>>>8)&255)*luminance));
      const blue=Math.min(255,Math.round((faceColor&255)*luminance));
      this.brush.setColor(((faceColor&0xff000000)|(red<<16)|(green<<8)|blue)>>>0);
      canvas.attachBrush(this.brush);
      canvas.drawPath(polygon);
      canvas.detachBrush();
      if (f.index%3 === 0) {
        const sums=this.sums;
        sums[0]=q[0].x+q[0].y; sums[1]=q[1].x+q[1].y; sums[2]=q[2].x+q[2].y; sums[3]=q[3].x+q[3].y;
        const low=Math.min(sums[0],sums[1],sums[2],sums[3]);
        const high=Math.max(sums[0],sums[1],sums[2],sums[3]);
        const spacing=14*this.density;
        this.strokes.length=0;
        let strokeIdx=0;
        for (let k=Math.ceil(low/spacing)*spacing;k<high;k+=spacing) {
          for (let i=0;i<4;i++) {
            const j=(i+1)%4;
            if ((sums[i]<=k)===(sums[j]<=k)) { continue; }
            const t=(k-sums[i])/(sums[j]-sums[i]);
            const x=q[i].x+t*(q[j].x-q[i].x), y=k-x;
            let pt=this.hatchPool[strokeIdx];
            if (!pt) { pt={x:x,y:y}; this.hatchPool.push(pt); } else { pt.x=x; pt.y=y; }
            this.strokes.push(pt);
            strokeIdx++;
          }
        }
        if (this.strokes.length>=2) {
          this.pen.setColor(0x240f2942);
          this.pen.setStrokeWidth(1.25*this.density);
          canvas.attachPen(this.pen);
          canvas.drawPoints(this.strokes,drawing.PointMode.LINES);
          canvas.detachPen();
        }
      }
    }
    this.lightLines.length=0;
    this.heavyLines.length=0;
    for (const edge of this.edges) {
      if (edge[1]<8) { this.heavyLines.push(p[edge[0]],p[edge[1]]); }
      else { this.lightLines.push(p[edge[0]],p[edge[1]]); }
    }
    this.pen.setColor(ink);
    this.pen.setStrokeWidth(2.4*this.density);
    canvas.attachPen(this.pen);
    canvas.drawPoints(this.lightLines,drawing.PointMode.LINES);
    canvas.detachPen();
    this.pen.setStrokeWidth(3.7*this.density);
    canvas.attachPen(this.pen);
    canvas.drawPoints(this.heavyLines,drawing.PointMode.LINES);
    canvas.detachPen();
    this.pen.setStrokeWidth(5*this.density);
    canvas.attachPen(this.pen);
    canvas.drawPoints(p,drawing.PointMode.POINTS);
    canvas.detachPen();
    this.ctx.invalidate();
  }
  endDrag(): void { this.dragging=false; this.released=Date.now(); }
  setZoom(value: number): void { this.targetZoom=Math.min(1.35,Math.max(.75,value)); }
  build() {
    Stack({alignContent:Alignment.Bottom}) {
      PaperGrid()
      Canvas(this.ctx).width('100%').height('100%').accessibilityText('可旋转的四维超立方体')
        .onReady(() => this.frames.start( (dt:number) => this.draw(dt)))
        .gesture(GestureGroup(GestureMode.Exclusive,
          PinchGesture().onActionStart(() => { this.pinchStart=this.zoom; })
            .onActionUpdate((ev:GestureEvent) => this.setZoom(this.pinchStart*ev.scale)),
          PanGesture({fingers:1}).onActionStart(() => {
            this.dragging=true; this.lastX=0; this.lastY=0; this.velocityX=0; this.velocityY=0;
          }).onActionUpdate((ev:GestureEvent) => {
            this.yaw+=(ev.offsetX-this.lastX)*.007; this.pitch+=(ev.offsetY-this.lastY)*.007;
            this.lastX=ev.offsetX; this.lastY=ev.offsetY;
            this.velocityX=ev.velocityX*.007; this.velocityY=ev.velocityY*.007;
          }).onActionEnd(() => this.endDrag()).onActionCancel(() => this.endDrag())
        )).onAxisEvent((ev:AxisEvent) => {
          const delta=ev.getVerticalAxisValue();
          if (delta) { this.setZoom(this.targetZoom*(delta<0 ? 1.05 : .95)); }
        })
      Text('拖动旋转　·　滚轮缩放').fontSize(13).fontColor('#435e77').padding({left:15,right:15,top:8,bottom:8})
        .backgroundColor('#f5ffffff').border({width:1,color:'#d5e1ec'}).borderRadius(18)
        .align(Alignment.Bottom).margin({bottom:24}).hitTestBehavior(HitTestMode.None)
    }.height('100%').width('100%')
  }
}
