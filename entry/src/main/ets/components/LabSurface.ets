import { image } from '@kit.ImageKit';
import { LabEntry, copyLab, num } from '../model/Labs';
import { Landscape } from '../model/Landscape';
import { LabPainter } from './LabPainter';

let terrain:Landscape | undefined=undefined;
@ComponentV2
export struct LabSurface {
  @Param entry:LabEntry = {id:'rank',tick:300,yaw:-.6,pitch:.4,values:[]};
  @Param thumbnail:boolean=false;
  @Event onErrorValue:(message:string)=>void = (message:string)=>{};
  @Local failure:string='';
  private ctx:CanvasRenderingContext2D=new CanvasRenderingContext2D(new RenderingContextSettings(true));
  private bitmap:image.PixelMap | undefined=undefined;
  private ready:boolean=false;
  private selected:number=-1;
  @Monitor('entry') refresh():void { this.draw(); }
  aboutToDisappear():void {
    this.ready=false;
    this.bitmap?.release();
    this.bitmap=undefined;
  }
  updateMountain():void {
    if(!terrain) {
      const context=this.getUIContext().getHostContext();
      if(!context){throw new Error('暂时无法读取图像分解数据。');}
      terrain=new Landscape(context.resourceManager.getRawFileContentSync('labs/landscape.f64'));
    }
    const count=this.entry.tick;
    if(this.selected===count && this.bitmap) {return;}
    const buffer=terrain.rgba(count);
    if(!this.bitmap) {
      this.bitmap=image.createPixelMapSync(buffer,{size:{width:240,height:128},editable:true,
        srcPixelFormat:image.PixelMapFormat.RGBA_8888,pixelFormat:image.PixelMapFormat.RGBA_8888});
    } else {this.bitmap.writeBufferToPixelsSync(buffer);}
    this.selected=count;
    const pct=terrain.error(count);
    if (!this.thumbnail) {this.onErrorValue('相对误差 '+(count===128?'0%':pct<.01?'< 0.01%':num(pct,2)+'%'));}
  }
  draw():void {
    if(!this.ready || this.ctx.width<1 || this.ctx.height<1) {return;}
    try {
      if(this.entry.id==='mountain'){this.updateMountain();}
      const p=new LabPainter(this.ctx,this.thumbnail);
      p.paint(this.entry,this.bitmap);
      if(this.failure){this.failure='';}
    }catch(err){
      this.failure='画面生成失败：'+(err as Error).message;
    }
  }
  build(){
    Stack(){
      Canvas(this.ctx).width('100%').height('100%')
        .onReady(()=>{this.ready=true;this.draw();}).onSizeChange(()=>this.draw())
      if(this.failure){
        Text(this.failure).fontColor('#ffdbc7').fontSize(13).padding(12)
      }
    }.width('100%').height('100%').backgroundColor('#0b2039')
  }
}
