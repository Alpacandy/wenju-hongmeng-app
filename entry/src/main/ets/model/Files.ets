import { common } from '@kit.AbilityKit';
import { fileIo as fs, picker } from '@kit.CoreFileKit';
import { util } from '@kit.ArkTS';
import { http } from '@kit.NetworkKit';

export async function pick(context: common.UIAbilityContext, filter: string): Promise<string> {
  const result = await new picker.DocumentViewPicker(context).select({maxSelectNumber: 1, fileSuffixFilters: [filter]});
  return result.length ? result[0] : '';
}

export async function pickImages(context: common.UIAbilityContext, limit: number = 3): Promise<string[]> {
  if (!Number.isInteger(limit) || limit < 1 || limit > 3) { throw new Error('图片数量须在 1 至 3 之间'); }
  return new picker.DocumentViewPicker(context).select({maxSelectNumber: limit,
    fileSuffixFilters: ['图片|.png,.jpg,.jpeg,.gif,.webp']});
}

export async function readDocument(uri: string, limit: number): Promise<Uint8Array> {
  const file = await fs.open(uri, fs.OpenMode.READ_ONLY);
  try {
    const size = (await fs.stat(file.fd)).size;
    if (size <= 0 || size > limit) { throw new Error('所选文件为空或超过大小限制'); }
    const data = new Uint8Array(size);
    let offset = 0;
    while (offset < size) {
      const buffer = new ArrayBuffer(Math.min(size - offset, 65536));
      const count = await fs.read(file.fd, buffer, {length:buffer.byteLength});
      if (!count) { throw new Error('文件读取不完整'); }
      data.set(new Uint8Array(buffer, 0, count), offset); offset += count;
    }
    return data;
  } finally { await fs.close(file); }
}

export async function saveText(context: common.UIAbilityContext, name: string, value: string): Promise<boolean> {
  return saveBytes(context,name,new util.TextEncoder().encodeInto(value));
}

export async function saveImage(context: common.UIAbilityContext, name: string, source: string): Promise<boolean> {
  const data=await imageBytes(source);
  const ext=imageExtension(data);
  return saveBytes(context,name.slice(0,70)+'.'+ext,data);
}
export async function imageBytes(source:string):Promise<Uint8Array> {
  let data: Uint8Array;
  const match=/^data:image\/(?:png|jpeg|webp|gif);base64,/.exec(source);
  if(match){
    if(source.length>23*1024*1024){throw new Error('图片超过 16 MiB');}
    data=new util.Base64Helper().decodeSync(source.slice(match[0].length));
  }else{
    if(!/^https:\/\//i.test(source)){throw new Error('图片地址无效');}
    const req=http.createHttp();
    try{
      const response=await req.request(source,{method:http.RequestMethod.GET,expectDataType:http.HttpDataType.ARRAY_BUFFER,
        maxLimit:16*1024*1024,maxRedirects:0,readTimeout:30000,connectTimeout:15000});
      if(response.responseCode!==200){throw new Error('图片下载失败，HTTP '+response.responseCode);}
      data=new Uint8Array(response.result as ArrayBuffer);
    }finally{req.destroy();}
  }
  if(data.byteLength>16*1024*1024){throw new Error('图片超过 16 MiB');}
  imageExtension(data); return data;
}
function imageExtension(data:Uint8Array):string {
  let ext='';
  if(data[0]===137 && data[1]===80 && data[2]===78 && data[3]===71){ext='png';}
  else if(data[0]===255 && data[1]===216){ext='jpg';}
  else if(data[0]===71 && data[1]===73 && data[2]===70){ext='gif';}
  else if(data[0]===82 && data[1]===73 && data[8]===87 && data[9]===69){ext='webp';}
  if(!ext){throw new Error('服务返回的内容无法识别为图片');}
  return ext;
}

export async function pickTextFile(context:common.UIAbilityContext,extensions:string[]):Promise<string> {
  const uri=await pick(context,'问矩实验或轨迹文件|'+extensions.join(','));
  if(!uri){return '';}
  return util.TextDecoder.create('utf-8').decodeToString(await readDocument(uri,32*1024*1024));
}
export async function saveTextFile(context:common.UIAbilityContext,suggestedName:string,content:string):Promise<boolean>{
  return saveText(context,suggestedName,content);
}
export async function saveImageDataUrl(context:common.UIAbilityContext,suggestedName:string,source:string):Promise<boolean>{
  return saveImage(context,suggestedName.replace(/\.(png|jpe?g|gif|webp)$/i,''),/^[A-Za-z0-9+/]+={0,2}$/.test(source) ? 'data:image/png;base64,'+source : source);
}
async function saveBytes(context: common.UIAbilityContext,name: string,data: Uint8Array): Promise<boolean> {
  const target = await new picker.DocumentViewPicker(context).save({newFileNames:[name.replace(/[\\/:*?"<>|]/g,'_')]});
  if (!target.length) { return false; }
  const file = await fs.open(target[0],fs.OpenMode.CREATE | fs.OpenMode.WRITE_ONLY | fs.OpenMode.TRUNC);
  try {
    let position = 0;
    while (position < data.byteLength) {
      const count = await fs.write(file.fd, data.buffer.slice(data.byteOffset+position,
        data.byteOffset+Math.min(position+65536,data.byteLength)));
      if (!count) { throw new Error('文件写入不完整'); }
      position += count;
    }
    await fs.fsync(file.fd);
  } finally { await fs.close(file); }
  const saved=await fs.stat(target[0]);
  if(saved.size!==data.byteLength){throw new Error('文件保存校验失败：写入字节数与文件大小不一致');}
  return true;
}
