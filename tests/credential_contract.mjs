import assert from 'node:assert/strict';
import { hostedConfig } from '../entry/src/main/ets/model/Hosted.ts';
import { SecureSettings } from '../entry/src/main/ets/model/SecureSettings.ts';
import { UnifiedModelClient } from '../entry/src/main/ets/service/UnifiedModelClient.ts';
const KEY='wenju_model_client_config';
let fail=false;
const db={
  map:new Map(),getItem(k){return this.map.get(k)??null;},
  setItem(k,v){if(fail)throw new Error('write interrupted');this.map.set(k,v);}
};
let locked=false;
const vault={
  store:new Map(),read(i){if(locked) throw new Error('device locked');return this.store.get(i);},
  write(i,value){if(locked) throw new Error('device locked');this.store.set(i,value);},remove(i){this.store.delete(i);}
};
const offline={send(){throw new Error('unexpected network request');}};
const build=(internal=false)=>new SecureSettings(db,vault,internal);
const model=settings=>new UnifiedModelClient(offline,undefined,1000,0,settings);
const personal=build();
assert.equal(model(personal).config.credential,'');
assert.equal(model(build(true)).config.modelId,'qwen4-max');
assert.equal(model(build(true)).config.credential,'');
const silicon={providerId:'siliconflow',baseURL:'https://api.siliconflow.cn/v1',modelId:'Qwen/Qwen2.5-7B-Instruct',credential:'wenju-native-team'};
model(build(true)).saveConfig(silicon);
assert.equal(model(build(true)).config.credential,'wenju-native-team');
assert.equal(model(build(false)).config.credential,'');
const legacy={apiKey:'legacy-personal',baseURL:'https://one.example/v1',providerId:'custom',modelId:'m1'};
db.setItem(KEY,JSON.stringify(legacy));
locked=true;
assert.equal(model(personal).config.credential,'');assert.ok(personal.warning);
assert.ok(db.getItem(KEY).includes(legacy.apiKey));
locked=false;let client=model(build());
assert.equal(client.config.credential,legacy.apiKey);
assert.equal(vault.store.size,1);assert.doesNotMatch(db.getItem(KEY),/legacy-personal|apiKey/);
const newSettings={...client.config,baseURL:'https://two.example/v1',credential:'replacement-personal'};
fail=true;assert.throws(()=>client.saveConfig(newSettings),/write interrupted/);fail=false;
assert.equal(model(build()).config.credential,legacy.apiKey);assert.equal(vault.store.size,1);
client.saveConfig(newSettings);
assert.equal(model(build()).config.credential,newSettings.credential);
assert.equal(vault.store.size,1);assert.doesNotMatch(db.getItem(KEY),/replacement-personal/);
const valid=db.getItem(KEY);
db.setItem(KEY,valid.replace('two.example','one.example'));assert.equal(model(build()).config.credential,'');
db.setItem(KEY,valid);
locked=true;assert.throws(()=>client.saveConfig(newSettings),/未能保存/);locked=false;
assert.equal(model(build()).config.credential,newSettings.credential);
client.saveConfig(hostedConfig('glm-5.4','max',true));
assert.equal(vault.store.size,1);assert.doesNotMatch(db.getItem(KEY),/replacement-personal/);
assert.equal(model(build()).config.allowBackup,true);assert.equal(model(build()).config.credential,'');
assert.equal(build().previousDirect().credential,newSettings.credential);
client.saveConfig(hostedConfig('deepseek-flash'));
assert.equal(build().previousDirect().baseURL,newSettings.baseURL);
assert.equal(model(build()).config.allowBackup,false);
locked=true;assert.equal(model(build()).config.modelId,'deepseek-flash');
assert.throws(()=>build().previousDirect(),/device locked/);locked=false;
const pending=db.getItem(KEY);
db.setItem(KEY,pending.replace('two.example','malformed.example'));
assert.throws(()=>build().previousDirect(),/不匹配/);
db.setItem(KEY,pending);
assert.throws(()=>client.saveConfig({...hostedConfig(),credential:'unrelated-credential'}),/不匹配/);
fail=true;assert.throws(()=>client.saveConfig(build().previousDirect()),/write interrupted/);fail=false;
assert.equal(vault.store.size,1);assert.equal(build().previousDirect().credential,newSettings.credential);
client.saveConfig(build().previousDirect());
assert.equal(model(build()).config.credential,newSettings.credential);
assert.equal(build().previousDirect(),undefined);
client.saveConfig({...newSettings,credential:''});
assert.equal(vault.store.size,0);assert.equal(model(build()).config.credential,'');
console.log('PASS personal-only defaults, device-locked migration retry, secure-slot rollback, endpoint binding and key removal');
