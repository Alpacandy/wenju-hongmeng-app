import { asset } from '@kit.AssetStoreKit';
import { util } from '@kit.ArkTS';
import { BusinessError } from '@kit.BasicServicesKit';
import { COOKIE_SLOT } from './Hosted';
import { SecretPort } from './SecureSettings';

export class DeviceSecrets implements SecretPort {
  private attributes(slot: number): asset.AssetMap {
    const data: asset.AssetMap = new Map();
    data.set(asset.Tag.ALIAS, new util.TextEncoder().encodeInto(slot===COOKIE_SLOT?'wenju.hosted.session.v1':'wenju.personal.provider.' + slot));
    return data;
  }
  read(slot: number): string {
    const query = this.attributes(slot);
    query.set(asset.Tag.RETURN_TYPE, asset.ReturnType.ALL);
    const rows = asset.querySync(query);
    const bytes = rows[0]?.get(asset.Tag.SECRET);
    if (!(bytes instanceof Uint8Array)) { throw new Error('未找到个人密钥。'); }
    return util.TextDecoder.create('utf-8').decodeToString(bytes);
  }
  readSession():string {
    try {return this.read(COOKIE_SLOT);}
    catch(err){if((err as BusinessError).code===asset.ErrorCode.NOT_FOUND){return '';}throw err as Error;}
  }
  writeSession(cookie:string):void {this.write(COOKIE_SLOT,cookie);}
  write(slot: number, value: string): void {
    const data = this.attributes(slot);
    data.set(asset.Tag.SECRET, new util.TextEncoder().encodeInto(value));
    data.set(asset.Tag.ACCESSIBILITY, asset.Accessibility.DEVICE_UNLOCKED);
    data.set(asset.Tag.CONFLICT_RESOLUTION, asset.ConflictResolution.OVERWRITE);
    asset.addSync(data);
  }
  remove(slot: number): void {
    try { asset.removeSync(this.attributes(slot)); }
    catch (err) {
      if ((err as BusinessError).code !== asset.ErrorCode.NOT_FOUND) { throw err as Error; }
    }
  }
}
