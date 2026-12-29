import { common } from '@kit.AbilityKit';
import { pasteboard } from '@kit.BasicServicesKit';
import { image } from '@kit.ImageKit';
import { util } from '@kit.ArkTS';
import { pickImages, readDocument, pickTextFile, saveTextFile, saveImageDataUrl } from './Files';
import { AppState } from '../store/AppState';
import { Artifact } from './StudioGeometry';

export class StudioFiles {
  private app: AppState;
  private context: common.UIAbilityContext;
  constructor(app: AppState, context: common.UIAbilityContext) {
    this.app = app;
    this.context = context;
  }
  async action(kind:string,name:string='',value:string=''):Promise<void>{
    try{
      if(kind==='import' || kind==='openExperiment'){
        const data=await pickTextFile(this.context,['.json']);
        if(!data){return;}
        if(kind==='import' ? this.app.importTrajectory(data) : this.app.importExperiment(data)){
          this.app.notice='已导入为独立实验。';
        }
        return;
      }
      if(kind==='saveExperiment'){
        const content=this.app.exportExperiment();
        if(await saveTextFile(this.context,'问矩实验.wenju.json',content)){this.app.notice='已导出实验包。';}
        return;
      }
      if(kind==='image'){if(await saveImageDataUrl(this.context,name,value)){this.app.notice='图像已导出。';}return;}
      if(kind==='text'){if(await saveTextFile(this.context,name,value)){this.app.notice='文件已导出。';}return;}
      if(kind==='attach' || kind==='artifact' || kind==='overlay'){
        const remaining=kind==='attach' ? 3-this.app.attachments.length : 1;
        if(!remaining){throw new Error('最多可附 3 张图片');}
        const paths=await pickImages(this.context,remaining);
        for (const path of paths){
          const data=await readDocument(path,4*1024*1024);
          const mime=data[0]===137 ? 'png' : data[0]===255 ? 'jpeg' : data[0]===71 ? 'gif' : data[0]===82 ? 'webp' : '';
          if(!mime){throw new Error('图片格式无效');}
          const url='data:image/'+mime+';base64,'+new util.Base64Helper().encodeToStringSync(data);
          if(kind==='attach'){this.app.addImage(url);}
          else{
            const importedCount=this.app.artifacts.filter((a:Artifact)=>a.title==='导入图像' || a.title.startsWith('导入图像 · ')).length;
            const title=importedCount===0 ? '导入图像' : '导入图像 · '+(importedCount+1);
            this.app.addArtifact(url,title,'');this.app.project(this.app.activeArtifactIndex,kind);this.app.dimensionMode='2D';
          }
        }
      }
      if(kind==='paste' || kind==='pastePixelMap'){
        const board=pasteboard.getSystemPasteboard();
        if(kind==='pastePixelMap' && !board.hasDataType(pasteboard.MIMETYPE_PIXELMAP)){return;}
        const data=await board.getData(), map=data.getPrimaryPixelMap();
        if(map){
          const packer=image.createImagePacker();
          try{
            const buffer=await packer.packing(map,{format:'image/png',quality:95});
            if(buffer.byteLength>4*1024*1024){throw new Error('图片超过 4 MiB');}
            this.app.addImage('data:image/png;base64,'+new util.Base64Helper().encodeToStringSync(new Uint8Array(buffer)));
          } finally {await packer.release();await map.release();}
        }else if(kind==='paste'){
          const text=data.getPrimaryText() ?? '';
          if(text.startsWith('data:image/')){this.app.addImage(text);}else if(text){this.app.draft+=text;}else{this.app.notice='剪贴板中没有文本或图片。';}
        }
      }
    }catch(err){this.app.notice=(err as Error).message;}
  }
}
