import type { PersistencePort } from './Types.ts';
import type { ModelConfig } from './ModelCatalog.ts';
import { ModelCatalog } from './ModelCatalog.ts';
import { isHosted, validateHosted } from './Hosted.ts';

export interface SecretPort {
  read(slot: number): string;
  write(slot: number, value: string): void;
  remove(slot: number): void;
}
interface Direct extends ModelConfig { assetSlot?: number; }
interface Stored extends Direct { apiKey?: string; previous?: Direct; }
interface PersonalKey { provider: string; endpoint: string; value: string; }
const CONFIG = 'wenju_model_client_config';
const TEAM = 'wenju-native-team';

// Store the new secret in the inactive slot before committing the DB pointer.
// A failed DB write leaves the previous configuration and secret usable.
export class SecureSettings implements PersistencePort {
  private db: PersistencePort;
  private vault: SecretPort;
  private internal: boolean;
  warning: string = '';

  constructor(db: PersistencePort, vault: SecretPort, internal: boolean) {
    this.db = db; this.vault = vault; this.internal = internal;
  }

  private directConfig(item: Direct): Direct {
    if(isHosted(item.providerId) || typeof item.providerId!=='string' || typeof item.baseURL!=='string' ||
       typeof item.modelId!=='string' || !item.modelId || (item.assetSlot!==undefined && item.assetSlot!==0 && item.assetSlot!==1)) {
      throw new Error('原服务配置不完整，无法恢复。');
    }
    return {providerId:item.providerId,baseURL:item.baseURL,modelId:item.modelId,assetSlot:item.assetSlot,
      credential:this.internal && item.credential===TEAM ? TEAM : '',reasoningEffort:item.reasoningEffort,temperature:item.temperature};
  }
  private reveal(cfg:Direct):string {
    if(cfg.assetSlot===undefined){return cfg.credential;}
    if(cfg.assetSlot!==0 && cfg.assetSlot!==1){throw new Error('个人凭据位置无效。');}
    const saved=JSON.parse(this.vault.read(cfg.assetSlot)) as PersonalKey;
    if(saved.endpoint!==cfg.baseURL || saved.provider!==cfg.providerId || typeof saved.value!=='string' || saved.value===TEAM){
      throw new Error('个人凭据与当前服务不匹配。');
    }
    return saved.value;
  }
  previousDirect():ModelConfig | undefined {
    const raw=this.db.getItem(CONFIG);
    if(!raw){return undefined;}
    const active=JSON.parse(raw) as Stored;
    if(!isHosted(active.providerId) || !active.previous){return undefined;}
    const cfg=this.directConfig(active.previous);
    cfg.credential=this.reveal(cfg);
    return cfg;
  }

  getItem(key: string): string | null {
    const raw = this.db.getItem(key);
    if (key !== CONFIG) { return raw; }
    let cfg: Stored = ModelCatalog.getDefaultConfig();
    try {
      if (raw) { cfg = JSON.parse(raw) as Stored; }
      if (typeof cfg.providerId !== 'string' || typeof cfg.baseURL !== 'string' || typeof cfg.modelId !== 'string') {
        throw new Error('模型设置格式无效。');
      }
      if(isHosted(cfg.providerId)) {
        validateHosted(cfg);
        if(cfg.assetSlot!==undefined || cfg.apiKey){throw new Error('托管服务不接受个人凭据。');}
      } else if (cfg.assetSlot !== undefined) {
        cfg.credential=this.reveal(cfg);
      } else {
        cfg.credential = cfg.credential ?? cfg.apiKey ?? '';
        if (cfg.credential && cfg.credential !== TEAM) {
          this.setItem(CONFIG, JSON.stringify(cfg));
        }
      }
      if (!this.internal && cfg.credential === TEAM) { cfg.credential = ''; }
      return JSON.stringify(cfg);
    } catch (err) {
      this.warning = '个人凭据暂时无法读取或迁移。旧配置已保留，请解锁设备后重试或重新配置。';
      const fallback = ModelCatalog.getDefaultConfig();
      fallback.credential = '';
      return JSON.stringify(fallback);
    }
  }

  private discard(slot: number): void {
    try { this.vault.remove(slot); }
    catch (err) { this.warning = '旧密钥清理失败。请在设备解锁后重新保存模型设置。'; }
  }

  setItem(key: string, raw: string): void {
    if (key !== CONFIG) { this.db.setItem(key, raw); return; }
    const cfg = JSON.parse(raw) as Stored;
    const old = this.db.getItem(key);
    const current=old ? JSON.parse(old) as Stored : undefined;
    const direct=current && isHosted(current.providerId)?current.previous:current;
    const prior=direct?.assetSlot;
    const hosted=isHosted(cfg.providerId);
    if(hosted){validateHosted(cfg);}
    const slot = prior === 0 ? 1 : 0;
    const personal = !!cfg.credential && cfg.credential !== TEAM;
    const stored: Stored = {providerId:cfg.providerId, baseURL:cfg.baseURL, modelId:cfg.modelId,
      temperature:cfg.temperature, reasoningEffort:cfg.reasoningEffort, allowBackup:cfg.allowBackup===true,
      credential:!personal && this.internal && cfg.credential === TEAM ? TEAM : ''};
    this.warning = '';
    if(hosted && direct) {
      if((direct.credential && direct.credential!==TEAM && prior===undefined) || (current?.apiKey && prior===undefined)){
        throw new Error('旧密钥尚未迁移，请先解锁设备并重新打开应用。');
      }
      stored.previous=this.directConfig(direct);
    }
    if (personal) {
      const secret: PersonalKey = {provider:cfg.providerId, endpoint:cfg.baseURL, value:cfg.credential};
      try { this.vault.write(slot, JSON.stringify(secret)); }
      catch (err) { throw new Error('系统未能保存个人密钥，原配置未变。请检查设备解锁状态与密钥长度。'); }
      stored.assetSlot = slot;
    }
    try { this.db.setItem(key, JSON.stringify(stored)); }
    catch (err) {
      if (personal) { this.discard(slot); }
      throw err as Error;
    }
    if (!hosted && (prior === 0 || prior === 1)) { this.discard(prior); }
  }
}
