import {circleImage} from '../model/StudioGeometry';
import {analyze,compact,product} from '../model/Matrix';
import {Theme} from './Theme';

@ComponentV2
export struct MatrixPreview {
  @Param matrix:number[]=[1,0,0,1];
  @Param reference:number[]=[];
  @Local amount:number=1;
  @Local showComposite:boolean=false;
  private ctx:CanvasRenderingContext2D=new CanvasRenderingContext2D(new RenderingContextSettings(true));
  private ready:boolean=false;
  @Monitor('matrix','reference','amount','showComposite') redraw():void {
    const c=this.ctx;
    if(!this.ready || !c.width || this.matrix.length!==4){return;}
    c.clearRect(0,0,c.width,c.height);
    const hasRef=this.reference.length===4;
    const matrices=hasRef ? (this.showComposite ? [product(this.matrix,this.reference),product(this.reference,this.matrix)] : [this.matrix,this.reference]) : [this.matrix];
    const titles=hasRef && this.showComposite ? ['AB','BA'] : ['A','B'];
    const panel=c.width/matrices.length;
    let radius=1;
    for(const m of matrices){radius=Math.max(radius,Math.hypot(m[0],m[1]),Math.hypot(m[2],m[3]));}
    const unit=Math.min(panel*.33,c.height*.37)/radius;
    matrices.forEach((m:number[],i:number)=>{
      const x=panel*(i+.5),y=c.height*.53;
      c.beginPath();c.moveTo(i*panel+10,y);c.lineTo((i+1)*panel-10,y);c.moveTo(x,7);c.lineTo(x,c.height-7);
      c.strokeStyle='#385065';c.lineWidth=1;c.stroke();
      const t=this.amount, a=[1-t+t*m[0],t*m[1],t*m[2],1-t+t*m[3]];
      c.beginPath();c.arc(x,y,unit,0,Math.PI*2);c.setLineDash([3,4]);c.strokeStyle='#648095';c.stroke();c.setLineDash([]);
      c.beginPath();
      for(let j=-3;j<=3;j++){
        if(Math.abs(j*unit)<panel*.45){c.moveTo(x+j*unit,y-3);c.lineTo(x+j*unit,y+3);}
        if(Math.abs(j*unit)<c.height*.43){c.moveTo(x-3,y+j*unit);c.lineTo(x+3,y+j*unit);}
      }
      c.strokeStyle='#63798b';c.stroke();
      const facts=analyze(a);
      c.beginPath();
      circleImage(a).forEach((p:number[],j:number)=>{if(j===0){c.moveTo(x+unit*p[0],y-unit*p[1]);}else{c.lineTo(x+unit*p[0],y-unit*p[1]);}});
      c.fillStyle=i===0 ? 'rgba(76,194,215,.2)' : 'rgba(241,184,96,.2)';c.fill();
      c.strokeStyle=i===0 ? '#66d9ea' : '#f4c47b';c.lineWidth=facts.rank===1 ? 5 : 2;c.stroke();
      for(let k=0;k<2;k++){this.basis(x,y,unit*a[k],-unit*a[k+2],k);}
      c.fillStyle='#e8f2fa';c.font='bold '+this.getUIContext().vp2px(13)+'px sans-serif';c.fillText(titles[i],panel*i+12,20);
      c.font=this.getUIContext().vp2px(11)+'px sans-serif';c.fillStyle='#b6cbda';
      c.fillText(facts.rank<2 ? 'dim = '+facts.rank+' · '+(facts.rank===1 ? '坍缩为线段' : '坍缩为点') : '|det| = '+compact(Math.abs(facts.det)),panel*i+12,c.height-7);
    });
  }
  basis(x:number,y:number,dx:number,dy:number,k:number):void{
    const c=this.ctx,len=Math.hypot(dx,dy),color=k===0 ? '#64dff1' : '#ffca7c';
    const ex=x+dx,ey=y+dy;
    c.strokeStyle=color;c.fillStyle=color;c.lineWidth=1.8;
    if(len>1){
      const ux=dx/len,uy=dy/len,head=Math.min(7,len*.55);
      c.beginPath();c.moveTo(x,y);c.lineTo(ex,ey);c.stroke();
      c.beginPath();c.moveTo(ex,ey);c.lineTo(ex-head*ux-3*uy,ey-head*uy+3*ux);
      c.lineTo(ex-head*ux+3*uy,ey-head*uy-3*ux);c.closePath();c.strokeStyle=Theme.canvas;c.lineWidth=1;c.stroke();c.fill();
    }else{c.beginPath();c.arc(x,y,3,0,Math.PI*2);c.fill();}
    c.font='bold '+this.getUIContext().vp2px(11)+'px sans-serif';
    c.fillText(k===0 ? 'e₁' : 'e₂',ex+4,ey+(k===0 ? -5 : 13));
  }
  build(){
    Column(){
      Canvas(this.ctx).width('100%').height(147).onReady(()=>{this.ready=true;this.redraw();}).onSizeChange(()=>this.redraw())
      Row({space:8}){
        Text('单位圆 → 变换像').fontSize(11).fontColor('#bed4e4')
        Slider({value:this.amount,min:0,max:1,step:.01}).id('preview-progress').layoutWeight(1).blockSize({width:13,height:13}).onChange((v:number)=>{this.amount=v;})
        Text(Math.round(100*this.amount)+'%').fontSize(11).fontColor('#bed4e4')
        if(this.reference.length===4){
          Button(this.showComposite ? '看 A/B' : '对比 AB/BA').height(21).fontSize(10).padding({left:6,right:6})
            .backgroundColor('#1d3b54').fontColor('#9ce8f5').onClick(()=>{this.showComposite=!this.showComposite;})
        }
      }.height(28).padding({left:12,right:12})
    }.width('100%').backgroundColor(Theme.canvas).borderRadius(12).clip(true)
  }
}
