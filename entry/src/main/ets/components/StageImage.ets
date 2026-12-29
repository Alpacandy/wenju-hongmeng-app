import {image} from '@kit.ImageKit';
import {imageBytes} from '../model/Files';

@ComponentV2
export struct StageImage {
  @Param url:string='';
  @Local bitmap:image.PixelMap|undefined=undefined;
  @Local error:string='';
  @Local imageOpacity:number=0;
  private generation:number=0;
  aboutToAppear():void{this.load();}
  aboutToDisappear():void{this.generation++;this.discard();}
  discard():void{
    const old=this.bitmap;this.bitmap=undefined;
    if(old){old.release();}
  }
  @Monitor('url')
  async load():Promise<void>{
    const generation=++this.generation;
    this.discard();this.error='';this.imageOpacity=0;
    try{
      const bytes=await imageBytes(this.url);
      if(generation!==this.generation){return;}
      const src=image.createImageSource(bytes.buffer as ArrayBuffer);
      try{
        const bitmap=await src.createPixelMap();
        if(generation!==this.generation){await bitmap.release();return;}
        this.bitmap=bitmap;
      }finally{await src.release();}
    }catch(err){if(generation===this.generation){this.error=(err as Error).message;}}
  }
  build(){
    Stack(){
      if(this.bitmap){
        Image(this.bitmap).id(this.imageOpacity>0 ? 'image-stage-ready' : 'image-stage-decoding').height('100%').width('100%')
          .objectFit(ImageFit.Contain).opacity(this.imageOpacity)
          .onComplete(()=>this.getUIContext().animateTo({duration:180},()=>{this.imageOpacity=1;}))
          .onError(()=>{this.error='图像显示失败，请重试。';})
      }
      if(this.error){
        Column({space:8}){
          Text(this.error).id('image-stage-error').fontColor('#ffc4b2').fontSize(13)
          Button('重新载入图片').height(30).onClick(()=>this.load())
        }
      }else if(!this.imageOpacity){
        Column({space:10}){
          LoadingProgress().width(26).height(26).color('#76d5e8')
          Text('正在载入图片…').fontSize(13).fontColor('#bdcedf')
        }
      }
    }.height('100%').width('100%').backgroundColor('#122235')
  }
}
