import {common} from '@kit.AbilityKit';
import {AppState,appState,QueuedTurn} from '../store/AppState';
import {ModelCatalog,ModelConfig,ModelInfo,models,providers,Provider} from '../model/ModelCatalog';
import {managed,ManagedModel,hostedConfig,isHosted,effortName} from '../model/Hosted';
import {browseLabel} from '../model/DeepSeek';
import {StudioFiles} from '../model/StudioFiles';
import {StudioMessage} from '../store/StudioMessage';
import {FileEntry} from '../service/WorkspaceFiles';
import {Theme} from './Theme';

interface SlashItem { cmd:string; label:string; }
const SLASH_COMMANDS:SlashItem[]=[
  {cmd:'/direct',label:'切换为自由直答模式'},
  {cmd:'/guide',label:'开启 PECHDT 探究引导'},
  {cmd:'/compact',label:'立即压缩上下文历史'},
  {cmd:'/new',label:'新建空白实验会话'},
  {cmd:'/branch',label:'从当前消息分叉探索'},
  {cmd:'/3d',label:'切到 3D 空间变换画布'},
  {cmd:'/2d',label:'切到 2D 线性变换画布'},
  {cmd:'/verify',label:'核验当前矩阵不变量'},
  {cmd:'/clear-ink',label:'清空画板手写墨迹'}
];
@ComponentV2
export struct PromptInputDock {
  @Local private app:AppState=appState();
  private controller:TextAreaController=new TextAreaController();
  private modifiers:Set<number>=new Set();
  private composing:boolean=false;
  private heldEnter:boolean=false;
  @Local historyIndex:number=-1;
  @Local mentionAnchorOpen:boolean=false;
  private scratch:string='';
  private recalled:string='';
  private selectionStart:number=0;
  private selectionEnd:number=0;
  @Monitor('app.activeSessionId') switchExperiment():void {
    this.historyIndex=-1;this.scratch='';this.recalled='';this.mentionAnchorOpen=false;
    this.composing=false;this.heldEnter=false;this.modifiers.clear();
  }
  @Computed get slashMatches():SlashItem[] {
    const t=this.app.draft.trimStart();
    if(!t.startsWith('/') || t.includes('\n')){return [];}
    const key=t.split(/\s/)[0].toLowerCase();
    return SLASH_COMMANDS.filter((item:SlashItem)=>item.cmd.startsWith(key));
  }
  @Computed get mentionMatches():string[] {
    const base=['@2D矩阵','@3D矩阵','@探针向量','@当前画幅'];
    const allFiles=this.app.backend.context.files.list().map((f:FileEntry)=>f.path);
    const isTempFile=(p:string):boolean=>/^(?:canvas|unit|sample)_\d{10,}/.test(p);
    const namedFiles=allFiles.filter((p:string)=>!isTempFile(p));
    const recentTempFiles=allFiles.filter(isTempFile).slice(-2).reverse();
    const m=/(?:^|\s)@([^\s@]*)$/.exec(this.app.draft);
    const q=m ? m[1].toLowerCase() : '';
    if(!this.mentionAnchorOpen && !m){return [];}
    if(q){
      const all=base.concat(allFiles.map((p:string)=>'@文件:'+p));
      return all.filter((item:string)=>item.toLowerCase().includes(q));
    }
    return base.concat(namedFiles.map((p:string)=>'@文件:'+p)).concat(recentTempFiles.map((p:string)=>'@文件:'+p));
  }
  insertMention(tag:string):void {
    this.mentionAnchorOpen=false;
    const m=/(?:^|\s)@([^\s@]*)$/.exec(this.app.draft);
    if(m){
      const keepLeading=m[0].startsWith(' ') || m[0].startsWith('\n') || m[0].startsWith('\t') ? m[0][0] : '';
      const prefix=this.app.draft.slice(0,m.index)+keepLeading;
      this.app.draft=prefix+tag+' ';
    }else{
      this.app.draft=(this.app.draft ? this.app.draft.trimEnd()+' ' : '')+tag+' ';
    }
    this.controller.caretPosition(this.app.draft.length);
  }
  applySlash(cmd:string):void {
    this.app.draft=cmd;
    this.send();
  }
  contextPercent():number {
    return Math.min(999,Math.round(this.app.contextTokens*100/Math.max(1,this.app.contextMaxTokens)));
  }
  recall(older:boolean):boolean {
    const draft=this.app.draft;
    if(this.composing || this.modifiers.size || draft.includes('\n') || this.selectionStart!==this.selectionEnd ||
      (older ? this.selectionStart!==0 : this.selectionEnd!==draft.length)){return false;}
    return this.moveHistory(older);
  }
  moveHistory(older:boolean):boolean {
    const draft=this.app.draft;
    const entries=this.app.chatMessages.filter((m:StudioMessage)=>m.role==='user' && m.text.length>0);
    if(!entries.length || (!older && this.historyIndex<0)){return false;}
    if(this.historyIndex<0){this.historyIndex=entries.length;this.scratch=draft;}
    this.historyIndex=Math.max(0,Math.min(entries.length,this.historyIndex+(older ? -1 : 1)));
    const next=this.historyIndex===entries.length ? this.scratch : entries[this.historyIndex].text;
    if(this.historyIndex===entries.length){this.historyIndex=-1;}
    this.recalled=next;this.app.draft=next;
    this.controller.caretPosition(older ? 0 : next.length);
    return true;
  }
  send():void {
    this.historyIndex=-1;
    this.mentionAnchorOpen=false;
    if(this.app.draft.trim() || this.app.attachments.length){this.app.sendDraft();}
  }
  handleComposerKey(e:KeyEvent):boolean {
    if([2047,2048,2072,2073].includes(e.keyCode)){
      if(e.type===KeyType.Down){this.modifiers.add(e.keyCode);}else{this.modifiers.delete(e.keyCode);}
      return false;
    }
    if(e.type===KeyType.Down && (e.keyCode===2012 || e.keyCode===2013)){return this.recall(e.keyCode===2012);}
    if(e.keyCode!==2054 && e.keyCode!==2119){return false;}
    if(e.type===KeyType.Up){const consumed=this.heldEnter;this.heldEnter=false;return consumed;}
    if(this.composing){return false;}
    if(this.heldEnter){return true;}
    this.heldEnter=true;
    if(this.modifiers.size || e.getModifierKeyState?.(['Shift']) || e.getModifierKeyState?.(['Ctrl'])){
      this.controller.addText('\n');
    }else{this.send();}
    return true;
  }
  files(kind:string):void{new StudioFiles(this.app,this.getUIContext().getHostContext() as common.UIAbilityContext).action(kind);}
  selectModel(id:string,effort:string=this.app.reasoningEffort):void{
    const client=this.app.backend.context.client,c=client.config;
    try{
      const next:ModelConfig=isHosted(c.providerId)?hostedConfig(id,effort,c.allowBackup===true):
        {providerId:c.providerId,baseURL:c.baseURL,modelId:id,credential:c.credential,temperature:c.temperature,reasoningEffort:effort};
      this.app.changeModel(next);
    }catch(err){this.app.notice=(err as Error).message;}
  }
  useHosted(m:ManagedModel):void {
    const c=this.app.backend.context.client.config;
    if(c.providerId===m.provider && c.modelId===m.id){return;}
    try{
      this.app.changeModel(hostedConfig(m.id,undefined,c.allowBackup===true));
      this.app.notice='';
    }catch(err){this.app.notice=(err as Error).message;}
  }
  @Builder
  access(){
    Menu(){
      ForEach(['full','ask','readonly'],(v:string)=>{
        MenuItem({content:this.title(v)}).onClick(()=>this.app.setAccess(v))
      })
    }
  }
  title(v:string):string{return v==='ask' ? '确认后执行' : v==='readonly' ? '只读观察' : '完全访问';}
  modelLabel(id:string):string{
    const cfg=this.app.backend.context.client.config;
    const m=models.find((item:ModelInfo)=>item.id===id);
    const meta=ModelCatalog.findModelMeta(cfg.baseURL,id);
    if(meta){
      const badges:string[]=[];
      if(ModelCatalog.modelSupportsTools(id,cfg.providerId,cfg.baseURL)){badges.push('工具');}
      if(meta.effort?.supported_levels?.length){badges.push('推理');}
      if(meta.input_modalities?.includes('image') || m?.endpointType==='chat_vision'){badges.push('视觉');}
      if(meta.context_window && meta.context_window>=1000000){badges.push('1M');}
      if(!badges.length){badges.push(m?.chat===false ? '专用端点' : '文本');}
      return (meta.name ?? m?.shortName ?? id)+(badges.length ? '   '+badges.join(' · ') : '');
    }
    if(!m){return id+' · 自定义模型';}
    const badges:string[]=[];
    if(m.supportsTools){badges.push('工具');}
    if(m.isReasoning){badges.push('推理');}
    if(m.endpointType==='chat_vision'){badges.push('视觉');}
    if(!badges.length){badges.push(m.chat ? '文本' : '专用端点');}
    return m.shortName+'   '+badges.join(' · ');
  }
  @Builder
  choices(){
    Menu(){
      ForEach(managed,(m:ManagedModel)=>{
        MenuItem({content:m.name+'  ·  托管'+(m.vision?'  ·  图文':'  ·  文字')}).id('dock-hosted-'+m.id)
          .enabled(!this.app.busy).onClick(()=>this.useHosted(m))
      },(m:ManagedModel)=>'hosted-'+m.id)
      MenuItem({content:'管理与搜索全部模型…'}).id('dock-manage').onClick(()=>{this.app.settingsOpen=true;})
      ForEach(this.availableModelIds().slice(0,40),(id:string)=>{
        MenuItem({content:this.modelLabel(id)}).enabled(models.find((m:ModelInfo)=>m.id===id)?.chat ?? true)
          .onClick(()=>this.selectModel(id))
      },(id:string)=>id)
    }
  }
  availableModelIds():string[]{
    const _rev=this.app.discoveredRevision;
    const c=this.app.backend.context.client.config;
    return isHosted(c.providerId)?[]:ModelCatalog.selectableModels(c.providerId,c.baseURL);
  }
  effortChoices():string[]{
    const c=this.app.backend.context.client.config;
    const levels=ModelCatalog.effortLevels(c.baseURL,c.modelId);
    if(levels.length){return isHosted(c.providerId) || levels.includes('none')?levels:['none'].concat(levels);}
    return ['low','medium','high'];
  }
  effortLabel(v:string):string{
    return effortName(v);
  }
  @Builder
  efforts(){
    Menu(){
      ForEach(this.effortChoices(),(v:string)=>{
        MenuItem({content:this.effortLabel(v)}).onClick(()=>{this.selectModel(this.app.backend.context.client.config.modelId,v);})
      },(v:string)=>v)
    }
  }
  build(){
    Column({space:4}){
      if(this.app.queuedTurns.length){
        Column({space:4}){
          ForEach(this.app.queuedTurns,(q:QueuedTurn,idx:number)=>{
            Row({space:6}){
              Text('队列 #'+(idx+1)+(q.route.web!=='off'?'  '+browseLabel(q.route.web):'')).fontSize(10).fontWeight(FontWeight.Bold).fontColor('#075985')
                .padding({left:5,right:5,top:2,bottom:2}).backgroundColor('#e0f2fe').borderRadius(4)
              Text(q.query || '[图片问题]').layoutWeight(1).maxLines(1).textOverflow({overflow:TextOverflow.Ellipsis}).fontSize(12).fontColor(Theme.ink)
              Button('插队发送').height(22).fontSize(10).padding({left:7,right:7}).backgroundColor(Theme.blue).fontColor(Color.White)
                .onClick(()=>{this.app.sendQueuedNow(q.id);})
              Button('编辑').height(22).fontSize(10).padding({left:7,right:7}).backgroundColor(Theme.paper).fontColor(Theme.ink)
                .onClick(()=>{this.app.editQueued(q.id);})
              Button('×').height(22).width(22).padding(0).fontSize(11).backgroundColor(Color.Transparent).fontColor(Theme.muted)
                .onClick(()=>{this.app.removeQueued(q.id);})
            }.width('100%').padding({left:8,right:6,top:4,bottom:4}).borderRadius(8).backgroundColor('#f0f7ff').border({width:1,color:'#cde3f8'})
          },(q:QueuedTurn)=>q.id)
        }.width('100%')
      }
      if(this.slashMatches.length){
        Flex({wrap:FlexWrap.Wrap}){
          ForEach(this.slashMatches,(item:SlashItem)=>{
            Button(item.cmd+' · '+item.label).height(24).fontSize(11).padding({left:8,right:8}).margin(2)
              .backgroundColor('#eef7ff').fontColor(Theme.blue).borderRadius(6)
              .onClick(()=>{this.applySlash(item.cmd);})
          },(item:SlashItem)=>item.cmd)
        }.width('100%').padding(4).borderRadius(8).backgroundColor('#f8fbff').border({width:1,color:Theme.line})
      }else if(this.mentionMatches.length){
        Flex({wrap:FlexWrap.Wrap}){
          ForEach(this.mentionMatches,(tag:string)=>{
            Button(tag).height(24).fontSize(11).padding({left:8,right:8}).margin(2)
              .backgroundColor('#effcf6').fontColor('#047857').borderRadius(6)
              .onClick(()=>{this.insertMention(tag);})
          },(tag:string)=>tag)
        }.width('100%').padding(4).borderRadius(8).backgroundColor('#f7fcfa').border({width:1,color:'#cbe9de'})
      }
      if(this.app.deepSeekActive){
        Flex({wrap:FlexWrap.Wrap,alignItems:ItemAlign.Center}){
          Button(this.app.smartSelection?'✓ 智能选择':'智能选择').id('dock-smart').height(27).borderRadius(8)
            .fontSize(12).padding({left:10,right:10}).margin({right:7,bottom:3})
            .fontColor(this.app.smartSelection?'#ffffff':Theme.muted).backgroundColor(this.app.smartSelection?'#136d8a':Theme.paper)
            .onClick(()=>{this.app.smartSelection=!this.app.smartSelection;
              if(!this.app.smartSelection && this.app.backend.context.client.config.modelId!=='deepseek-flash'){
                this.app.webMode='off';
              }
            })
          ForEach(['off','search','read'],(mode:string)=>{
            Button(browseLabel(mode)).id('dock-web-'+mode).height(27).borderRadius(8).fontSize(12)
              .padding({left:10,right:10}).margin({right:5,bottom:3})
              .fontColor(this.app.webMode===mode?Theme.blue:Theme.muted)
              .backgroundColor(this.app.webMode===mode?'#dff1ff':'#f4f7fa').onClick(()=>{
                if(mode!=='off' && !this.app.smartSelection && this.app.backend.context.client.config.modelId!=='deepseek-flash'){
                  this.app.notice='使用联网功能前，请选择 Flash 或启用智能选择。';
                  return;
                }
                this.app.webMode=mode;
              })
          },(mode:string)=>mode)
        }.width('100%')
        if(this.app.webMode!=='off'||this.app.smartSelection){
          Text(this.app.webMode!=='off'?'仅本次提问使用 Flash 联网。只发送当前问题和附件，不读取本地工作区。':
            '证明和极高深度使用 Pro，图文、联网和普通提问使用 Flash。')
            .id('route-hint').fontColor('#12658c').fontSize(11).lineHeight(16).width('100%')
        }
      }
      if(this.app.attachments.length){
        Row({space:7}){
          ForEach(this.app.attachments,(url:string,i:number)=>{
            Row(){Image(url).width(38).height(30).objectFit(ImageFit.Cover).onClick(()=>{this.app.previewImageUrl=url;})
              Button('×').id('attachment-remove-'+i).accessibilityText('移除图片').width(23).height(23).padding(0).onClick(()=>{this.app.attachments=this.app.attachments.filter((_u:string,j:number)=>j!==i);})
            }.borderRadius(6).clip(true)
          },(url:string,i:number)=>i+'|'+url.slice(-40))
          if(this.app.imageAdvice && !(this.app.deepSeekActive && this.app.smartSelection)){
            Text(this.app.imageAdvice).layoutWeight(1)
              .fontSize(11).fontColor('#075985').padding({left:7,right:7,top:4,bottom:4}).borderRadius(6).backgroundColor('#eaf7ff')
          }
        }.width('100%')
      }
      Row({space:4}){
      TextArea({controller:this.controller,text:this.app.draft,placeholder:'输入问题、@ 引用矩阵/画幅、/ 快捷指令；Enter 发送/排队，Shift+Enter 换行…'})
        .id('prompt-text').enableAutoFill(false).layoutWeight(1).constraintSize({minHeight:36,maxHeight:96}).fontSize(14)
        .padding({left:8,right:8,top:5,bottom:5}).backgroundColor(Color.Transparent)
        .enterKeyType(EnterKeyType.Send)
        .onSubmit((_type:EnterKeyType,event:SubmitEvent)=>{event.keepEditableState();if(!this.heldEnter && !this.composing){this.send();}})
        .onKeyPreIme((e:KeyEvent)=>this.handleComposerKey(e))
        .onBlur(()=>{this.modifiers.clear();this.heldEnter=false;this.composing=false;})
        .onTextSelectionChange((a:number,b:number)=>{this.selectionStart=a;this.selectionEnd=b;})
        .onChange((s:string,preview?:PreviewText)=>{if(s!==this.recalled){this.historyIndex=-1;}this.composing=!!preview?.value;this.app.draft=s;this.app.backend.fsm.transition('INPUT_CHANGED',{text:s,attachments:this.app.attachments});})
        .onPaste((value:string,event:PasteEvent)=>{
          if(value.startsWith('data:image/') && event.preventDefault){
            event.preventDefault();
            try{this.app.addImage(value);}catch(err){this.app.notice=(err as Error).message;}
          }
        })
        .onKeyEvent((e:KeyEvent)=>{
          if(e.type===KeyType.Down && e.keyCode===2038 && (e.getModifierKeyState?.(['Ctrl']) ?? false)){
            this.files('pastePixelMap');return false;
          }
          return this.handleComposerKey(e);})
        if(!this.app.busy && this.app.chatMessages.length && (!this.app.draft || this.historyIndex>=0)){
          Button(this.historyIndex<0 ? '↑ 历史' : '↓ 下一条').id('dock-history').height(23).fontSize(10)
            .padding({left:8,right:8}).fontColor(Theme.muted).backgroundColor('#eff4f8')
            .onClick(()=>{this.moveHistory(this.historyIndex<0);})
        }
      }.width('100%')
      Flex({wrap:FlexWrap.Wrap,alignItems:ItemAlign.Center}){
        Button('@').id('dock-mention').accessibilityText('引用矩阵或文件').height(26).width(26).padding(0)
          .backgroundColor(this.mentionAnchorOpen ? '#d1fae5' : Theme.paper)
          .fontColor(this.mentionAnchorOpen ? '#047857' : Theme.muted)
          .onClick(()=>{this.mentionAnchorOpen=!this.mentionAnchorOpen;})
        Button('＋').accessibilityText('添加图片').height(26).width(28).padding(0).backgroundColor(Theme.paper).fontColor(Theme.muted).onClick(()=>this.files('attach'))
        PasteButton({icon:PasteIconStyle.LINES,text:PasteDescription.PASTE,buttonType:ButtonType.Capsule})
          .height(26).fontSize(11).iconSize(12).fontColor(Theme.ink).iconColor(Theme.muted)
          .backgroundColor(Theme.paper).padding({left:8,right:8,top:2,bottom:2})
          .onClick((_event:ClickEvent,result:PasteButtonOnClickResult)=>{if(result===PasteButtonOnClickResult.SUCCESS){this.files('paste');}else{this.app.notice='剪贴板授权失败，请重新点击或使用 + 添加图片。';}})
        Button(this.title(this.app.accessLevel)+' ▾').id('dock-access').height(26).fontSize(11).backgroundColor('#ecf7f6').fontColor('#14776c')
          .bindMenu(this.access,{showInSubWindow:false})
        Row().width(6).height(6).borderRadius(3).backgroundColor(this.app.modelContact==='ok' ? Theme.emerald : this.app.modelContact==='failed' ? Theme.amber : '#92a5b9').margin({left:6,right:3}).accessibilityText(this.app.modelContact==='ok' ? '上次请求成功' : this.app.modelContact==='failed' ? '上次请求失败' : '尚未验证连接')
        Button(this.app.modelName+' ▾').id('dock-model').enabled(!this.app.busy).height(26).fontSize(11).backgroundColor('#edf6fc').fontColor(Theme.blue).bindMenu(this.choices,{showInSubWindow:false})
        if(this.app.showReasoningEffort){
          Button('思考 · '+this.effortLabel(this.app.reasoningEffort)+' ▾').id('dock-effort').enabled(!this.app.busy)
          .height(26).fontSize(11).backgroundColor(Theme.paper).fontColor(Theme.muted).bindMenu(this.efforts,{showInSubWindow:false})
        }
        Button('上下文 '+this.contextPercent()+'%').id('dock-ctx').height(24).fontSize(10).padding({left:6,right:6})
          .backgroundColor(this.contextPercent()>=80 ? '#fef3c7' : Theme.paper)
          .fontColor(this.contextPercent()>=80 ? '#b45309' : Theme.muted)
          .onClick(()=>{this.app.compactConversationNow();})
        Blank().layoutWeight(1)
        if(this.app.busy && (this.app.draft.trim() || this.app.attachments.length)){
          Button('排队').id('dock-queue').height(28).fontSize(11).padding({left:8,right:8}).margin({right:4})
            .backgroundColor('#eff6ff').fontColor(Theme.blue).onClick(()=>{this.app.enqueueTurn();})
          Button('⚡ 纠偏').id('dock-steer').height(28).fontSize(11).padding({left:8,right:8}).margin({right:4})
            .backgroundColor('#fff7ed').fontColor('#c2410c').onClick(()=>{this.app.steerTurn();})
        }
        Button(this.app.busy ? '■' : '↑').id('prompt-send').accessibilityText(this.app.busy ? '中止推演' : '发送提问').width(34).height(30).padding(0)
          .backgroundColor(this.app.busy ? '#b45309' : Theme.ink).fontColor(Color.White)
          .onClick(()=>{if(this.app.busy){this.app.abort();}else{this.send();}})
      }.width('100%')
    }.width('100%').padding({left:14,right:14,top:7,bottom:10}).backgroundColor('#fbfdff')
  }
}
