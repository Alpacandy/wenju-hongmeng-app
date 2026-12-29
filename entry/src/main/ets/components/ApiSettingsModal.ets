import { hasTeamCredential } from '../model/Transport';
import { AppState, appState } from '../store/AppState';
import { ModelCatalog, ModelConfig, ModelInfo, models, providers, Provider, RemoteModelMeta } from '../model/ModelCatalog';
import { managed, ManagedModel, profile, hostedConfig, isHosted, describeQuota, effortName } from '../model/Hosted';
import {userError} from '../model/ToolPresentation';
import { Theme, Action } from './Theme';

function categoryLabel(category:string): string {
  switch (category) {
    case 'general_coding': return '通用与代码';
    case 'general_chat': return '通用对话';
    case 'reasoning': return '推理';
    case 'ocr_multimodal': return '多模态识别';
    case 'translation': return '翻译';
    case 'audio_asr': return '语音识别';
    case 'image_gen': return '图像生成';
    default: return '对话';
  }
}
@ComponentV2
export struct ApiSettingsModal {
  @Local private app: AppState = appState();
  @Local providerIndex: number = 0;
  @Local modelId: string = '';
  @Local endpoint: string = '';
  @Local keyText: string = '';
  @Local custom: boolean = false;
  @Local probing: boolean = false;
  @Local refreshing: boolean = false;
  @Local result: string = '';
  @Local useTemperature: boolean = false;
  @Local temperature: number = 0.7;
  @Local reasoningEffort: string = '';
  @Local modelFilter: string = '';
  private generation: number = 0;
  @Local hosted:boolean=true;
  @Local hostedId:string='qwen4-max';
  @Local hostedLevel:string='high';
  @Local allowBackup:boolean=false;
  @Local checkingQuota:boolean=false;
  @Local quotaText:string='';
  @Local quotaFailed:boolean=false;
  private directLoaded:boolean=false;
  private quotaGeneration:number=0;
  chooseHosted(id:string):void {
    const model=profile(id);
    if(this.hostedId!==model.id){this.hostedLevel=model.effort;}
    this.hostedId=model.id;
    this.hosted=true;
    this.invalidate();
  }
  showDirect():void {
    this.invalidate();
    try {
      if(!this.directLoaded) {
        const direct=this.app.previousDirect();
        if(direct){this.load(direct);}else{this.chooseProvider(0);}
      }
      this.hosted=false;
    } catch(err) {
      this.result='暂时无法恢复上一套配置。请检查设备解锁状态。';
    }
  }
  async refreshQuota():Promise<void> {
    if(this.checkingQuota){return;}
    const stamp=++this.quotaGeneration;
    this.checkingQuota=true;this.quotaFailed=false;
    this.quotaText='正在连接问矩站点…';
    try {
      const info=await this.app.backend.context.client.quota();
      if(stamp===this.quotaGeneration){this.quotaText=describeQuota(info);}
    } catch(err) {
      if(stamp===this.quotaGeneration){
        this.quotaFailed=true;
        this.quotaText='额度查询失败 · '+(err as Error).message;
      }
    } finally {if(stamp===this.quotaGeneration){this.checkingQuota=false;}}
  }
  @Builder
  tabs() {
    Row({space:5}){
      Button('问矩托管').id('settings-hosted').height(34).borderRadius(8).layoutWeight(1)
        .backgroundColor(this.hosted?'#ffffff':Color.Transparent).fontSize(14)
        .fontColor(this.hosted?Theme.blue:Theme.muted).onClick(()=>this.chooseHosted(this.hostedId))
      Button('直连服务').id('settings-direct').height(34).borderRadius(8).layoutWeight(1)
        .backgroundColor(!this.hosted?'#ffffff':Color.Transparent).fontSize(14)
        .fontColor(!this.hosted?Theme.blue:Theme.muted).onClick(()=>this.showDirect())
    }.backgroundColor('#edf3f9').borderRadius(11).padding(4).width('100%')
  }
  @Builder
  managedChoices() {
    Row(){
      Text('内置模型').fontSize(15).fontColor(Theme.ink).fontWeight(FontWeight.Bold)
      Blank()
      Text('支持工具调用  ·  无需个人密钥').fontSize(12).fontColor(Theme.muted)
    }.width('100%')
    Column({space:5}){
      ForEach(managed,(m:ManagedModel)=>{
        Row({space:10}){
          Text(m.provider==='qwen_hosted'?'千':m.provider==='glm_hosted'?'智':'深')
            .fontSize(13).fontWeight(FontWeight.Bold).fontColor(m.provider==='qwen_hosted'?'#6456c6':m.provider==='glm_hosted'?'#04746c':'#1466bc')
            .height(27).width(27).textAlign(TextAlign.Center).borderRadius(8)
            .backgroundColor(m.provider==='qwen_hosted'?'#ede9fe':m.provider==='glm_hosted'?'#daf5ef':'#deeeff')
          Text(m.name).fontSize(15).fontWeight(FontWeight.Medium).layoutWeight(1).maxLines(2)
            .fontColor(this.hostedId===m.id?Theme.blue:Theme.ink)
          Text(m.vision?'图文输入':'文字输入').fontSize(12).fontColor(m.vision?'#087c72':Theme.muted)
          Text(this.hostedId===m.id?'✓':'').width(20).height(20).textAlign(TextAlign.Center)
            .fontColor('#ffffff').borderRadius(10).fontSize(13).backgroundColor(this.hostedId===m.id?Theme.blue:Color.Transparent)
            .border({width:1,radius:10,color:this.hostedId===m.id?Theme.blue:'#b5c6d7'})
        }.width('100%').height(43).padding({left:12,right:12}).borderRadius(10).focusable(true)
          .border({width:1,radius:10,color:this.hostedId===m.id?'#83c8ef':'#e2eaf1'})
          .backgroundColor(this.hostedId===m.id?'#eef8ff':'#ffffff').hoverEffect(HoverEffect.Highlight)
          .accessibilityText(m.name+(this.hostedId===m.id?'，已选':'')).id('hosted-'+m.id).onClick(()=>this.chooseHosted(m.id))
      },(m:ManagedModel)=>m.id)
    }.width('100%')
    Row({space:7}){
      this.label('思考深度')
      Blank()
      ForEach(profile(this.hostedId).levels,(v:string)=>{
        Button(effortName(v)).height(29).id('hosted-effort-'+v).borderRadius(8).fontSize(12)
          .fontColor(this.hostedLevel===v?'#ffffff':Theme.ink)
          .backgroundColor(this.hostedLevel===v?Theme.blue:Theme.paper).onClick(()=>{this.hostedLevel=v;})
      },(v:string)=>v)
    }.width('100%')
    Column({space:6}){
      Row(){
        Text('今日额度').fontWeight(FontWeight.Bold).fontSize(14).fontColor(Theme.ink)
        Blank()
        Button(this.checkingQuota?'正在查询…':'刷新额度').id('hosted-quota').height(28).fontSize(12)
          .backgroundColor('#e0f0ff').fontColor(Theme.blue).enabled(!this.checkingQuota).onClick(()=>{this.refreshQuota();})
      }.width('100%')
      Text(this.quotaText || '各托管模型共用额度。刷新只查询余额，不发送问题。').id('hosted-balance')
        .fontSize(12).lineHeight(18).fontColor(this.quotaFailed?'#b45309':Theme.muted).width('100%')
    }.width('100%').padding(11).backgroundColor('#f3f8fc').borderRadius(10)
    Row({space:12}){
      Column({space:3}){
        Text('允许故障时改用另一家模型').fontSize(13).fontWeight(FontWeight.Medium).fontColor(Theme.ink)
        Text('服务不可用且尚未收到回复时，最多再发送一次对话和附件，可能额外计费。')
          .fontSize(12).lineHeight(17).fontColor(Theme.muted)
      }.alignItems(HorizontalAlign.Start).layoutWeight(1)
      Toggle({type:ToggleType.Switch,isOn:this.allowBackup}).id('hosted-backup').selectedColor(Theme.blue)
        .onChange((v:boolean)=>{this.allowBackup=v;})
    }.width('100%')
    Text('提问通过问矩站点转交所选模型。浏览器与此应用的匿名会话相互独立。')
      .fontSize(12).lineHeight(17).fontColor(Theme.muted).width('100%')
    if(this.result){Text(this.result).fontSize(13).fontColor('#b45309').width('100%')}
  }
  private originalEndpoint: string = '';
  private loadedPersonal: boolean = false;
  private presetKey(p: Provider): string { return hasTeamCredential() ? p.credential : ''; }
  aboutToAppear(): void {
    const cfg = this.app.backend.context.client.config;
    this.load(cfg);
    this.result = this.app.credentialsWarning;
  }
  aboutToDisappear(): void { this.generation++;this.quotaGeneration++;this.keyText=''; }
  invalidate(): void { this.generation++; this.result=''; this.probing=false; this.refreshing=false; }
  @Computed get catalogIds(): string[] {
    const _rev = this.app.discoveredRevision;
    const p = providers[this.providerIndex];
    const all = ModelCatalog.selectableModels(p.id, this.endpoint.trim() || p.baseURL);
    const q = this.modelFilter.trim().toLowerCase();
    if (!q) { return all; }
    const filtered = all.filter((id: string) => {
      const disp = ModelCatalog.modelDisplayName(this.endpoint.trim() || p.baseURL, id).toLowerCase();
      return id.toLowerCase().includes(q) || disp.includes(q);
    });
    return filtered.length ? filtered : all;
  }
  load(config:ModelConfig): void {
    if(isHosted(config.providerId)){
      this.chooseHosted(config.modelId);
      this.hostedLevel=config.reasoningEffort??profile(this.hostedId).effort;
      this.allowBackup=config.allowBackup===true;
      return;
    }
    this.hosted=false;
    this.directLoaded=true;
    this.modelFilter='';
    this.providerIndex=Math.max(0,providers.findIndex((p:Provider) => p.id===config.providerId));
    this.endpoint=config.baseURL; this.modelId=config.modelId;
    this.keyText=config.credential==='wenju-native-team' ? '' : config.credential;
    this.originalEndpoint=config.baseURL;
    this.loadedPersonal=!!this.keyText;
    const available=ModelCatalog.selectableModels(providers[this.providerIndex].id,config.baseURL);
    this.custom=!available.includes(config.modelId);
    this.useTemperature=config.temperature!==undefined;
    this.temperature=config.temperature ?? 0.7;
    this.reasoningEffort=config.reasoningEffort ?? '';
    this.invalidate();
  }
  chooseProvider(index:number): void {
    const p=providers[index];
    if(!p || isHosted(p.id)){return;}
    const current=this.app.backend.context.client.config;
    let original:ModelConfig|undefined;
    try{
      original=isHosted(current.providerId)?this.app.previousDirect():current;
    }catch(err){
      this.result='原服务的凭据暂时无法读取，请先解锁设备再试。';
      return;
    }
    if(original && p.id===original.providerId && index!==this.providerIndex){this.load(original);return;}
    const available=ModelCatalog.availableModels(p.id,p.baseURL);
    const keepKey=this.providerIndex===index && this.endpoint===p.baseURL ? this.keyText : '';
    this.load({providerId:p.id,baseURL:p.baseURL,modelId:available[0] ?? '',credential:keepKey || this.presetKey(p)});
  }
  @Computed get options(): SelectOption[] {
    const base=this.endpoint.trim() || providers[this.providerIndex].baseURL;
    const options=this.catalogIds.map((id:string):SelectOption => {
      const info=models.find((m:ModelInfo) => m.id===id);
      const meta=ModelCatalog.findModelMeta(base,id);
      if(meta){
        const tags:string[]=[];
        if(meta.input_modalities?.includes('image')){tags.push('视觉');}
        if(meta.effort?.supported_levels?.length){tags.push('思考');}
        if(meta.context_window && meta.context_window>=1000000){tags.push('1M');}
        return {value:(meta.name ?? id)+(tags.length ? '  ·  '+tags.join('/') : '')};
      }
      return {value:info ? categoryLabel(info.category)+'  ·  '+info.shortName : id};
    });
    options.push({value:'自定义模型名称'});
    return options;
  }
  draft(): ModelConfig {
    if(this.hosted){return hostedConfig(this.hostedId,this.hostedLevel,this.allowBackup);}
    const p=providers[this.providerIndex];
    const url=this.endpoint.trim().replace(/\/+$/,'');
    if (!/^https?:\/\/[^\s/?#@]+(?:\/[^\s?#]*)?$/.test(url) || !this.modelId.trim()) {
      throw new Error('请填写有效的 Base URL 和模型名称。');
    }
    if(p.id==='minimax' && !url.startsWith('https://')){throw new Error('MiniMax 兼容服务需要 HTTPS 地址。');}
    return {providerId:p.id,modelId:this.modelId.trim(),baseURL:url,
      credential:this.keyText.trim() || (url===p.baseURL ? this.presetKey(p) : ''),
      temperature:this.useTemperature ? Math.round(this.temperature*10)/10 : undefined,
      reasoningEffort:this.reasoningEffort ? this.reasoningEffort : undefined};
  }
  async syncRemote(manual:boolean): Promise<void> {
    const version=++this.generation;
    this.refreshing=true;
    if(manual){this.result='正在从接口同步最新可用模型…';}
    try{
      const p=providers[this.providerIndex];
      const url=this.endpoint.trim().replace(/\/+$/,'');
      const cred=this.keyText.trim() || (url===p.baseURL ? this.presetKey(p) : '');
      if(!cred || !/^https?:\/\/[^\s/?#@]+(?:\/[^\s?#]*)?$/.test(url)){
        if(manual){throw new Error('请先填写 API Key 与有效的 Base URL。');}
        return;
      }
      const list=await this.app.refreshModels(false,{providerId:p.id,baseURL:url,modelId:this.modelId || p.models[0] || '',credential:cred});
      if(this.generation!==version){return;}
      if(list.length){
        const ids=list.map((m:RemoteModelMeta)=>m.id);
        if(!ids.includes(this.modelId)){this.modelId=ids[0];}
        this.custom=false;
        if(manual){this.result='已同步 '+list.length+' 个最新可用模型：'+ids.slice(0,4).join('、');}
      }else if(manual){
        this.result='端点返回了空的模型列表。';
      }
    }catch(err){if(manual && this.generation===version){this.result='获取模型失败 · '+(err as Error).message;}}
    finally{if(this.generation===version){this.refreshing=false;}}
  }
  async probe(): Promise<void> {
    const version=++this.generation;
    this.probing=true; this.result='';
    try {
      const d=this.draft();
      const client=this.app.probeClient(d);
      let syncedCount=0;
      try {
        const synced=await this.app.refreshModels(false,d);
        syncedCount=synced.length;
      } catch {}
      const reply=await client.testConnection();
      if (this.generation===version) {
        this.result=(reply.ok ? '连接成功' : userError(reply.code ?? 'CLOUD_ERROR'))+' · '+
          (reply.status ? 'HTTP '+reply.status : '未收到 HTTP 响应')+' · '+reply.latencyMs+' ms'+
          (syncedCount ? ' · 已同步 '+syncedCount+' 个模型' : '');
      }
    } catch (err) { if (this.generation===version) { this.result=(err as Error).message; } }
    finally { if (this.generation===version) { this.probing=false; } }
  }
  save(): void {
    try {
      const next=this.draft();
      this.app.changeModel(next);
      this.app.settingsOpen=false;this.app.notice=this.app.credentialsWarning || '模型配置已保存。';
    } catch (err) { this.result=(err as Error).message; }
  }
  @Builder
  label(text:string) { Text(text).fontColor(Theme.muted).fontSize(13).fontWeight(FontWeight.Medium) }
  build() {
    Stack() {
      Column().width('100%').height('100%').backgroundColor('#780d1726').onClick(() => { this.app.settingsOpen=false; })
      Scroll() {
        Column({space:11}) {
          Row() {
            Text('模型与 API 设置').fontSize(24).fontWeight(FontWeight.Bold).fontColor(Theme.ink)
            Blank()
            Button('×').id('settings-close').width(32).height(32).padding(0).fontSize(22).fontColor(Theme.muted)
              .backgroundColor(Theme.paper).keyboardShortcut(FunctionKey.ESC,[],()=>{this.app.settingsOpen=false;}).accessibilityText('关闭设置').onClick(() => { this.app.settingsOpen=false; })
          }.width('100%')
          this.tabs()
          if(this.hosted){this.managedChoices()}
          else{
          this.label('服务提供方')
          Select(providers.filter((p:Provider)=>!isHosted(p.id)).map((p:Provider):SelectOption => ({value:p.name}))).id('direct-provider').width('100%')
            .showInSubWindow(false).selected(this.providerIndex).value(providers[this.providerIndex].name)
            .onSelect((index:number) => this.chooseProvider(index))
          Row({space:8}) {
            this.label('模型')
            Blank()
            Action({label:this.refreshing ? '正在获取…' : '↻ 获取可用模型',actionId:'settings-refresh-models',small:true,run:() => { if (!this.refreshing) { this.syncRemote(true); } }})
          }.width('100%')
          TextInput({text:this.modelFilter,placeholder:'搜索过滤模型（如 deepseek / flash / r1 / qwen）'})
            .height(34).fontSize(12).onChange((s:string) => { this.modelFilter=s; })
          Select(this.options).id('direct-model').showInSubWindow(false).width('100%')
            .selected(this.custom ? this.options.length-1 : this.catalogIds.indexOf(this.modelId))
            .value(this.custom ? '自定义模型名称' : this.options[this.catalogIds.indexOf(this.modelId)]?.value)
            .onSelect((index:number) => {
              this.custom=index===this.options.length-1; this.modelId=this.custom ? '' : this.catalogIds[index]; this.invalidate();
            })
          if (this.custom) {
            TextInput({text:this.modelId,placeholder:'输入模型名称'}).onChange((s:string) => { this.modelId=s; this.invalidate(); })
          }
          if(providers[this.providerIndex].id==='deepseek_official' &&
            (this.modelId==='deepseek-chat' || this.modelId==='deepseek-reasoner')){
            Text('这是历史兼容名称，当前服务可能未提供。请优先使用服务返回的模型。')
              .width('100%').fontSize(13).lineHeight(20).fontColor('#935012')
          }
          if (providers[this.providerIndex].id==='minimax'){
            Text('填写你信任的 MiniMax 兼容接口的 HTTPS 地址和个人密钥。')
              .width('100%').fontSize(13).lineHeight(20).fontColor('#075985')
          }
          if (this.providerIndex===0) {
            Text((hasTeamCredential() ? '仅在硅基流动官方地址使用团队凭据。填写密钥可切换到个人账户。' :
              '直连硅基流动需要个人密钥。也可选择问矩托管。')+'部分旧预设可能已下线，请点“获取可用模型”核对。')
              .width('100%').fontSize(14).lineHeight(21).fontColor('#075985').padding(13).backgroundColor('#eaf7ff').borderRadius(10)
          }
          this.label('API Key')
          TextInput({text:this.keyText,placeholder:'输入私人 API Key'}).type(InputType.Password)
            .showPasswordIcon(true).onChange((s:string) => { this.keyText=s; this.loadedPersonal=false; this.invalidate(); })
          this.label('Base URL')
          TextInput({text:this.endpoint,placeholder:'服务端点地址'}).id('direct-url').onChange((s:string) => {
            if(this.loadedPersonal && s.trim()!==this.originalEndpoint){this.keyText='';this.loadedPersonal=false;}
            this.endpoint=s; this.invalidate();
          })
          Row({space:8}) {
            this.label('思考深度 (Thinking)')
            Blank()
            ForEach(['','none','low','high','max'],(lvl:string,i:number) => {
              Action({label:['默认','关闭','低','高','极高'][i],small:true,
                fill:this.reasoningEffort===lvl ? Theme.blue : Theme.paper,
                ink:this.reasoningEffort===lvl ? '#ffffff' : Theme.ink,
                run:() => { this.reasoningEffort=lvl; }})
            })
          }.width('100%')
          Row({space:8}) {
            this.label('采样温度 (Temperature)')
            Blank()
            Text(this.useTemperature ? this.temperature.toFixed(1) : '跟随模型默认').fontSize(12).fontColor(Theme.blue)
            Action({label:this.useTemperature ? '重置默认' : '自定义',small:true,run:() => { this.useTemperature=!this.useTemperature; }})
          }.width('100%')
          if (this.useTemperature) {
            Slider({value:this.temperature,min:0,max:2,step:0.1}).width('100%').onChange((v:number) => { this.temperature=Math.round(v*10)/10; })
          }
          Text('免费模型的请求额度、响应时间及工具调用能力由服务提供方决定。连通性测试会向当前端点发送一次短请求。')
            .fontSize(13).lineHeight(20).fontColor(Theme.muted).padding(12).backgroundColor(Theme.paper).borderRadius(10)
          Row({space:10}) {
            Action({label:this.probing ? '正在测试…' : '测试连接',run:() => { if (!this.probing) { this.probe(); } }})
            Text(this.result).layoutWeight(1).fontSize(13).fontColor(Theme.muted)
          }.width('100%')
          }
          Row({space:10}) {
            Action({label:'恢复默认',actionId:'settings-default',run:() => this.load(ModelCatalog.getDefaultConfig())})
            Blank()
            Button('保存配置').id('settings-save').height(37).fontSize(14).fontColor('#ffffff').borderRadius(9)
              .backgroundColor(Theme.blue).enabled(!this.app.busy).onClick(()=>this.save())
          }.width('100%')
        }.alignItems(HorizontalAlign.Start).width('100%').padding(24)
      }.width('92%').constraintSize({maxWidth:564,maxHeight:'92%'}).borderRadius(20).backgroundColor('#ffffff')
    }.width('100%').height('100%')
  }
}
