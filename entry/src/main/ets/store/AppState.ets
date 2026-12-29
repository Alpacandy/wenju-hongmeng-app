import { Archive } from '../model/Archive';
import { checkedProblem } from '../model/ProblemIntake';
import { LabHistory, nativeLab, readExperiment, applyParameters, frameTick, stepTick, sameEntry } from '../model/ExperimentControl';
import { DeviceSecrets } from '../model/DeviceSecrets';
import { SecureSettings } from '../model/SecureSettings';
import { DeepRoute, deepSeekPair, deepSeekTurn, browseLabel } from '../model/DeepSeek';
import { hostedMessage, isHosted } from '../model/Hosted';
import { labReading, equationReading } from '../model/LabReadings';
import { ModelTransport, hasTeamCredential } from '../model/Transport';
import { ModelConfig, ModelCatalog, RemoteModelMeta } from '../model/ModelCatalog';
import { BackendRegistry } from '../service/BackendRegistry';
import { UnifiedModelClient } from '../service/UnifiedModelClient';
import { Snapshot, TrajectoryRecorder } from '../service/TrajectoryRecorder';
import { failure, success, ArtifactVersion, CanvasPort, Graphic, Message, MessagePart, ServiceError, ToolArgs, ToolOutcome } from '../model/Types';
import { Artifact, attachmentBytes, clamp, determinant3, geometrySvg, kernelHit, normalizeShape, safeSummary, ToolNode } from '../model/StudioGeometry';
import { AgentTurn } from '../service/TeachAgentEngine';
import { FileEntry } from '../service/WorkspaceFiles';
import { artifactTitle, messageBlocks, runnable } from '../model/MessageBlocks';
import { toolSummary, userError } from '../model/ToolPresentation';
import { SavedTurn, SessionEntry, SessionFrame, WorkspaceSession, SessionRepository, blankSession, sessionTimeline } from './SessionRepository';
import { decodeExperiment, encodeExperiment } from './ExperimentPack';
import { StudioMessage } from './StudioMessage';
import { LabBook, LabEntry, cleanLabs, putLab, initialLabs, labEntry, labTag, quotedLab, specFor, copyLab, newEntry } from '../model/Labs';
import { analyze, compact } from '../model/Matrix';

export interface QueuedTurn { id: string; query: string; images: string[]; createdAt: number; route: DeepRoute; }
export type Route = 'landing' | 'studio' | 'library' | 'graph';
interface ArtifactMeta {artifactId:string;versionId:string;title:string;type:string;previewReady:boolean;previewStatus:string;versions:number;}
interface BoardCanvas {dimension:string;matrix:number[];probe:number[];shapeCount:number;scale:number;}
interface WorkspaceRead {surface:string;artifact?:ArtifactMeta;artifacts:ArtifactMeta[];scene?:ToolOutcome;canvas?:BoardCanvas;}
interface RenderedArtifact {artifactId:string;versionId:string;title:string;previewVerified:boolean;revision:number;}
let activeState: AppState | undefined;

const UNTITLED_ARTIFACT_NAMES: string[] = ['HTML 作品', 'SVG 作品', '交互页面', '矢量插画'];

@ObservedV2
export class AppState implements CanvasPort {
  @Trace currentRoute: Route = 'landing';
  @Trace settingsOpen: boolean = false;
  @Trace width: number = 1200;
  @Trace height: number = 800;
  @Trace matrix: number[] = [1, 0, 0, 1];
  @Trace reference: number[] = [];
  @Trace question: string = '';
  @Trace canUndo: boolean = false;
  @Trace canRedo: boolean = false;
  @Trace modelContact: string = 'idle';
  @Trace modelName: string = '';
  @Trace hostedModel:boolean = false;
  @Trace deepSeekActive:boolean=false;
  @Trace smartSelection:boolean=false;
  @Trace webMode:string='off';
  @Trace imageAdvice:string='';
  private lastDeepSeek:string='';
  @Trace mastered: number = 0;
  @Trace masteryLabel: string = '';
  @Trace nodeStates: Map<string, string> = new Map();
  @Trace probeX: number[] = [1, 1];
  @Trace gridSnap: boolean = false;
  @Trace showSpectrum: boolean = false;
  @Trace inkMode: boolean = false;
  @Trace ink: number[][][] = [];
  @Trace inkRedo: number[][][] = [];
  @Trace canUndoInk: boolean = false;
  @Trace canRedoInk: boolean = false;
  @Trace showProbe: boolean = true;
  @Trace spaceMatrix: number[] = [];
  @Trace alignment: number[] = [0, 0, 1];
  @Trace dimensionMode: string = '2D';
  @Trace panX: number = 0;
  @Trace panY: number = 0;
  @Trace studioZoom: number = 1;
  @Trace rotX: number = -0.42;
  @Trace rotY: number = 0.65;
  @Trace customGraphics: Graphic[] = [];
  @Trace customGraphicsTitle: string = '';
  @Trace stageMode: string = 'canvas';
  @Trace checkingMatrix:boolean=false;
  @Trace artifacts: Artifact[] = [];
  @Trace activeArtifactIndex: number = -1;
  private lastPreviewItem?:Artifact;
  private previewState:string='pending';
  @Trace overlayOpacity: number = 0.65;
  @Trace showBasisInOverlay: boolean = true;
  @Trace drawerOpen: boolean = false;
  @Trace liveRunnerOpen: boolean = false;
  @Trace liveRunnerCode: string = '';
  @Trace liveRunnerLang: string = '';
  @Trace previewImageUrl: string = '';
  @Trace workspaceOpen: boolean = false;
  @Trace accessLevel: string = 'full';
  @Trace reasoningEffort: string = 'medium';
  @Trace showReasoningEffort: boolean = false;
  @Trace discoveredRevision: number = 0;
  @Trace refreshingModels: boolean = false;
  @Trace chatMessages: StudioMessage[] = [];
  @Trace pechdtStage: string = 'IDLE';
  @Trace pechdtLabel: string = '待探究';
  @Trace index: number = 0;
  @Trace count: number = 1;
  @Trace draft: string = '';
  @Trace attachments: string[] = [];
  @Trace queuedTurns: QueuedTurn[] = [];
  @Trace sessions: SessionEntry[] = [];
  @Trace saveError: string = '';
  @Trace loadFailed: boolean = false;
  @Trace sessionManagerOpen: boolean = false;
  @Trace labBook: LabBook = initialLabs();
  @Trace labGallery: boolean = false;
  @Trace problemOpen:boolean=false;
  @Trace labCited: number = 0;
  @Trace labFocus: number = 0;
  @Computed get experiment(): LabEntry { return labEntry(this.labBook); }
  @Computed get harborTick(): number { return labEntry(this.labBook, 'harbor').tick; }
  private active: WorkspaceSession = blankSession('default', '主探究实验');
  private repository: SessionRepository;
  @Trace activeSessionId: string = 'default';
  @Trace contextTokens: number = 0;
  @Trace contextMaxTokens: number = 65536;
  @Trace busy: boolean = false;
  @Trace notice: string = '';
  @Trace highlight: string = '';
  private archive: Archive;
  private messages: Message[] = [];
  private turnId: string = '';
  private cancelRequested: boolean = false;
  private steerPending: boolean = false;
  private approvalResolver?: (allowed: boolean) => void;
  private serial: number = 0;
  private animation: number = 0;
  backend: BackendRegistry;
  private transport: ModelTransport = new ModelTransport();
  private history: Route[] = [];

  private settings?: SecureSettings;
  @Trace credentialsWarning: string = '';
  constructor(archive: Archive, settings?: SecureSettings) {
    this.settings = settings;
    this.backend = new BackendRegistry(this.transport, settings ?? archive, true, true);
    this.credentialsWarning = settings?.warning ?? '';
    this.archive = archive;
    this.repository = new SessionRepository(archive);
    this.backend.context.canvas = this;
    this.backend.context.pechdt.onChange = () => {
      this.pechdtStage = this.backend.context.pechdt.getState().stage;
      this.pechdtLabel = this.backend.context.pechdt.label();
    };
    const level = archive.getItem('prompt_dock_access_level');
    this.accessLevel = level?.includes('confirm') ? 'ask' : level?.includes('readonly') ? 'readonly' : 'full';

    this.loadExperiments();
    if (this.credentialsWarning) { this.notice = this.credentialsWarning; }

    this.backend.context.tracker.onChange = () => this.syncProfile();
    this.syncProfile();
    const initCfg = this.backend.context.client.config;
    if (ModelCatalog.isDeepSeekEndpoint(initCfg.baseURL) && (initCfg.modelId === 'deepseek-chat' || initCfg.modelId === 'deepseek-reasoner')) {
      const migratedId = initCfg.modelId === 'deepseek-reasoner' ? 'deepseek-v4-pro' : 'deepseek-flash';
      this.backend.context.client.saveConfig({
        providerId: initCfg.providerId, baseURL: initCfg.baseURL, modelId: migratedId,
        credential: initCfg.credential, temperature: initCfg.temperature, reasoningEffort: initCfg.reasoningEffort
      });
    }
    this.syncConfig();
    this.updateContextMeter();
  }

  private loadExperiments(): boolean {
    try {
      const session = this.repository.open();
      this.hydrateSession(session, sessionTimeline(session, session.trajectory));
      this.loadFailed = false;
      this.saveError = '';
      return true;
    } catch (err) {
      this.loadFailed = true;
      this.saveError = '实验读取失败，已暂停写入。' + (err as Error).message;
      return false;
    }
  }

  private hydrateSession(s: WorkspaceSession, timeline: TrajectoryRecorder): void {
    this.finishMotion();this.labHistory=new LabHistory();this.successfulLabOps.clear();
    this.labRevision++;this.labEditing=false;
    this.animation++;
    this.active = s;
    this.backend.trajectory = timeline;
    this.sessions = this.repository.entries.slice();
    this.activeSessionId = s.id;
    this.backend.context.images = [];
    this.backend.context.pechdt.resetStage();
    if (s.pechdtStage && s.pechdtStage !== 'IDLE') { this.setPechdtStage(s.pechdtStage); }
    this.highlight = '';
    this.inkMode = false;
    this.draft = s.draft ?? '';
    this.webMode='off';this.lastDeepSeek='';
    this.attachments = s.attachments?.slice() ?? [];
    this.queuedTurns = [];
    this.question = '';
    this.liveRunnerOpen = false;
    this.previewImageUrl = '';
    this.restore(timeline.current(), false);
    this.reference = s.reference?.slice() ?? [];
    this.spaceMatrix = s.spaceMatrix.slice();
    this.matrix = s.matrix.slice();
    this.dimensionMode = s.dimensionMode === '3D' ? '3D' : '2D';
    this.customGraphics = s.customGraphics?.slice() ?? [];
    this.customGraphicsTitle = s.graphicsTitle ?? '';
    this.ink = s.ink?.slice() ?? [];
    this.inkRedo = [];
    this.canUndoInk = this.ink.length > 0;
    this.canRedoInk = false;
    this.probeX = s.probe?.slice() ?? [1, 1];
    this.labGallery = false;
    this.panX = s.view?.[0] ?? 0;
    this.panY = s.view?.[1] ?? 0;
    this.studioZoom = s.view?.[2] ?? 1;
    this.rotX = s.view?.[3] ?? -0.42;
    this.rotY = s.view?.[4] ?? 0.65;
    this.alignment = [0, 0, 1];
    this.chatMessages = [];
    this.messages = [];
    let query = '';
    for (const row of s.turns ?? []) {
      if (!row || !['user', 'assistant'].includes(row.role) || typeof row.content !== 'string') { continue; }
      if (row.role === 'user') { query = row.content; }
      const m = StudioMessage.restore(row, this.chatMessages.length, query);
      this.chatMessages.push(m);
    }
    if (Array.isArray(s.historyMessages) && s.historyMessages.length > 0) {
      this.messages = this.sanitizeHistoryMessages(s.historyMessages);
    } else {
      for (const m of this.chatMessages) {
        if (m.mode !== 'unavailable' && m.mode !== 'aborted' && m.mode !== 'pechdt_gate') {
          this.messages.push({ role: m.role, content: m.text });
        }
      }
    }
    this.artifacts = Array.isArray(s.artifacts) ? s.artifacts.slice() : [];
    this.activeArtifactIndex = this.artifacts.length ? Math.min(Math.max(-1, s.activeArtifact), this.artifacts.length - 1) : -1;
    if (this.activeArtifactIndex >= 0 && ['artifact', 'overlay'].includes(s.stageMode)) {
      this.project(this.activeArtifactIndex, s.stageMode);
    } else {
      this.stageMode = 'canvas';
    }
    this.labBook = s.labBook ? cleanLabs(s.labBook) : initialLabs(s.harborTick, s.harborOpen);
    this.updateContextMeter();
  }

  static launch(archive: Archive): AppState {
    activeState = new AppState(archive, new SecureSettings(archive, new DeviceSecrets(), hasTeamCredential()));
    return activeState;
  }
  close(): void { this.abort(); this.finishMotion(); this.saveNow(); this.transport.close(); activeState = undefined; }

  syncProfile(): void {
    const tracker = this.backend.context.tracker;
    const summary = tracker.getMasterySummary();
    this.nodeStates = tracker.getNodeStates();
    this.mastered = summary.masteredCount;
    this.masteryLabel = summary.stageLabel + ' (' + summary.masteredCount + '/' + summary.totalNodes + ')';
  }

  previousDirect(): ModelConfig | undefined { return this.settings?.previousDirect(); }
  changeModel(next:ModelConfig): void {
    if(this.busy||this.queuedTurns.length){throw new Error('请在本轮回复和排队请求结束后再切换模型。');}
    this.backend.context.client.saveConfig(next);
    this.syncConfig();
  }
  syncConfig(): void {
    this.credentialsWarning = this.settings?.warning ?? '';
    const config = this.backend.context.client.config, id = config.modelId;
    this.backend.engine.useModelSettings(config);
    const levels = ModelCatalog.effortLevels(config.baseURL, id);
    const defaultEffort = ModelCatalog.findModelMeta(config.baseURL, id)?.effort?.default_level ??
      (levels.length ? levels[Math.min(1, levels.length - 1)] : 'medium');
    this.reasoningEffort = config.reasoningEffort ?? defaultEffort;
    this.showReasoningEffort = ModelCatalog.supportsThinkingBudget(config, id) || ModelCatalog.supportsEffort(config.baseURL, id);
    this.modelContact = 'idle';
    this.hostedModel = isHosted(config.providerId);
    this.deepSeekActive=deepSeekPair(config.providerId,id);
    if(!this.deepSeekActive){this.smartSelection=false;this.lastDeepSeek='';}
    this.webMode='off';
    this.imageAdvice=ModelCatalog.supportsVision(config)?'':this.hostedModel||this.deepSeekActive?
      '请切换至可识图的 GLM 或 DeepSeek Flash。':
      '将使用 '+ModelCatalog.modelDisplayName(config.baseURL,ModelCatalog.imageModel(config))+' 识图';
    this.modelName = ModelCatalog.modelDisplayName(config.baseURL, id);
    this.contextMaxTokens = ModelCatalog.contextWindowFor(config.baseURL, id);
    this.updateContextMeter();
  }

  updateContextMeter(): void {
    const cfg = this.backend.context.client.config;
    this.contextMaxTokens = ModelCatalog.contextWindowFor(cfg.baseURL, cfg.modelId);
    this.contextTokens = this.backend.compactor.estimateTokens(this.messages);
  }

  async refreshModels(notifyError: boolean = true, overrideConfig?: ModelConfig): Promise<RemoteModelMeta[]> {
    const target = overrideConfig ?? this.backend.context.client.config;
    const isLocal = /^http:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:\/|$)/i.test(target.baseURL.trim());
    if (!isLocal && !target.credential.trim()) { return []; }
    this.refreshingModels = true;
    try {
      const client = overrideConfig ? this.probeClient(overrideConfig) : this.backend.context.client;
      const list = await client.fetchModels(target);
      this.discoveredRevision++;
      if (!overrideConfig) { this.syncConfig(); }
      return list;
    } catch (err) {
      if (notifyError) { this.notice = '获取可用模型失败 · ' + (err as Error).message; }
      return [];
    } finally { this.refreshingModels = false; }
  }

  setPechdtStage(stage: string): void {
    if (stage === 'IDLE') { this.backend.context.pechdt.resetStage(); }
    else { this.backend.context.pechdt.setStage(stage, false); }
  }
  probeClient(config: ModelConfig): UnifiedModelClient {
    return new UnifiedModelClient(this.transport, config, 30000, 500);
  }
  navigate(route: Route): void {
    if (this.currentRoute !== route) {
      this.checkingMatrix=false;
      this.history.push(this.currentRoute);
      this.currentRoute = route;
    }
  }
  back(): boolean {
    if(this.problemOpen){this.problemOpen=false;return true;}
    if (this.sessionManagerOpen) { this.sessionManagerOpen = false; return true; }
    if(this.checkingMatrix && !this.settingsOpen && !this.liveRunnerOpen && !this.workspaceOpen && !this.drawerOpen){
      this.checkingMatrix=false;return true;
    }
    if (this.labGallery && this.currentRoute === 'studio' && !this.settingsOpen && !this.workspaceOpen) { this.labGallery = false; return true; }
    if (this.settingsOpen) { this.settingsOpen = false; return true; }
    if (this.liveRunnerOpen) { this.liveRunnerOpen = false; return true; }
    if (this.previewImageUrl) { this.previewImageUrl = ''; return true; }
    if (this.workspaceOpen) { this.workspaceOpen = false; return true; }
    if (this.drawerOpen) { this.drawerOpen = false; return true; }
    const previous = this.history.pop();
    if (previous === undefined) { return false; }
    this.currentRoute = previous;
    return true;
  }

  private labHistory:LabHistory=new LabHistory();
  private labTimer:number=-1;
  private successfulLabOps:Map<string,string>=new Map();
  @Trace labRevision:number=0;
  @Trace labEditing:boolean=false;
  @Trace labPlaying:boolean=false;
  @Trace labProgress:number=0;
  @Computed get labUndoable():boolean {
    const revision=this.labRevision;
    return revision>=0 && this.labHistory.available(this.labBook.active,false);
  }
  @Computed get labRedoable():boolean {
    const revision=this.labRevision;
    return revision>=0 && this.labHistory.available(this.labBook.active,true);
  }
  finishMotion(keep:boolean=false):void {
    clearInterval(this.labTimer); this.labTimer=-1;
    if(this.labPlaying){this.labHistory.finish();}
    this.labPlaying=false;
    if(!keep){this.labProgress=0;}
  }
  toggleMotion():void {
    if(this.labPlaying){this.finishMotion(true);this.saveNow();return;}
    const session=this.activeSessionId,id=this.experiment.id;
    if(!this.labBook.open || this.labGallery || this.labEditing || !specFor(id).control){return;}
    const duration=id==='harbor'?5200:8500;
    const now=Date.now()-this.labProgress*duration;
    this.labHistory.finish();this.labPlaying=true;
    this.labTimer=setInterval(()=>{
      if(session!==this.activeSessionId || !this.labBook.open || this.labGallery || this.labEditing ||
        id!==this.labBook.active || this.currentRoute!=='studio'){this.finishMotion();return;}
      this.labProgress=clamp((Date.now()-now)/duration,0,1);
      const entry=this.experiment;
      const next=frameTick(entry,this.labProgress);
      if(entry.tick!==next){
        const changed=copyLab(entry);changed.tick=next;this.editLab(changed,false);
      }
      if(this.labProgress===1){this.finishMotion();this.saveNow();}
    },id==='mountain'||id==='harbor'?65:33);
  }
  travelLab(redo:boolean):void {
    if(!this.labBook.open || this.labGallery || this.labEditing || !this.labHistory.available(this.labBook.active,redo)){return;}
    this.finishMotion();
    this.labBook=putLab(this.labBook,this.labHistory.travel(this.experiment,redo));
    this.labRevision++;this.persistDialogue();
  }
  experimentCommand(args:ToolArgs):ToolOutcome {
    const action=args.action??'';
    if(this.labEditing){return failure('SCENE_INPUT_INCOMPLETE','请先应用或取消正在编辑的实验参数。');}
    const open=this.labBook.open && !this.labGallery;
    const id=action==='open'?nativeLab(args.experiment??'linear-map',args):this.labBook.active;
    if(!open && action!=='open'){return failure('NOT_MATH_EXPERIMENT','请先打开一项内置实验。');}
    const old=labEntry(this.labBook,id),spec=specFor(id);
    if(args.artifact_id && args.artifact_id!=='lab-'+id){return failure('ARTIFACT_NOT_ACTIVE','当前实验已经切换。');}
    const token=args.operation_id??'';
    const signature=JSON.stringify(args);
    if(token && this.successfulLabOps.has(token)){
      if(this.successfulLabOps.get(token)!==signature || id!==this.labBook.active || !open){
        return failure('SCENE_OPERATION_CONFLICT','操作标识已使用，请先重新读取实验。');
      }
      return readExperiment(this.experiment,this.labRevision,this.labPlaying);
    }
    if((args.version_id!==undefined && args.version_id!=='r'+this.labRevision) ||
       (args.scene_revision!==undefined && args.scene_revision!==this.labRevision)){
      return failure('SCENE_VERSION_CONFLICT','实验参数已改变，请先重新读取。');
    }
    if(action!=='open' && args.experiment && nativeLab(args.experiment,args)!==id) {
      return failure('EXPERIMENT_TYPE_MISMATCH','实验类型与当前画板不一致。');
    }
    const reading=['read','compare','verify'].includes(action);
    if(reading){return readExperiment(old,this.labRevision,this.labPlaying);}
    if(['update','seek'].includes(action) && args.scene_revision===undefined && !args.version_id){
      return failure('SCENE_REVISION_REQUIRED','请先 read，再用返回的 sceneRevision 作为 scene_revision。');
    }
    if(this.currentRoute!=='studio'){return failure('ARTIFACT_NOT_ACTIVE','当前没有打开工作台。');}
    if(action==='open'||action==='update'||action==='seek'){
      if(action==='seek' && args.t===undefined && args.tick===undefined){return failure('EXPERIMENT_INPUT_REQUIRED','缺少进度或刻度。');}
      const next=applyParameters(old,args);
      this.finishMotion();this.labHistory.finish();
      if(action==='open'){this.labGallery=false;this.labFocus++;}
      this.labHistory.record(old,next,true);this.labBook=putLab(this.labBook,next);
      this.labRevision++;this.persistDialogue();
    } else if(action==='undo'||action==='redo'){
      if(!this.labHistory.available(id,action==='redo')){return failure('SCENE_HISTORY_EMPTY','没有可回放的操作。');}
      this.travelLab(action==='redo');
    } else if(action==='play'||action==='pause'){
      if(!spec.control){return failure('SCENE_ACTION_INVALID','方程实验使用分步消元，不支持自动播放。');}
      if(this.labPlaying!==(action==='play')){this.toggleMotion();}
    } else if(action==='next'||action==='previous'||action==='reset'||action==='fit_view'){
      const next=action==='reset'?newEntry(id):copyLab(old);
      if(action==='fit_view'){
        if(!['rank','linear3d','cube','sphere'].includes(id)){return failure('SCENE_ACTION_INVALID','当前二维实验已自动适应窗口。');}
        next.yaw=newEntry(id).yaw;next.pitch=newEntry(id).pitch;
        if(id==='cube'||id==='sphere'){next.tick=100;}
      }else if(action!=='reset'){next.tick=stepTick(old,action==='next');}
      this.finishMotion();this.editLab(next);
    } else {return failure('SCENE_ACTION_INVALID','当前实验不支持所请求的操作。');}
    if(this.saveError){return failure('SCENE_WRITE_FAILED',this.saveError);}
    if(token){
      if(this.successfulLabOps.size>=128){this.successfulLabOps.clear();}
      this.successfulLabOps.set(token,signature);
    }
    return readExperiment(this.experiment,this.labRevision,this.labPlaying);
  }
  checkMatrix():void {
    if(this.labEditing || this.labGallery){return;}
    if(this.labPlaying){this.finishMotion(true);this.saveNow();}
    this.checkingMatrix=true;
  }
  openGallery(): void {
    this.checkingMatrix=false;
    if(this.labPlaying){this.finishMotion();this.saveNow();}
    this.labGallery = true;
    this.labFocus++;
    this.navigate('studio');
  }
  showLab(id: string): void {
    this.checkingMatrix=false;
    this.finishMotion();this.labHistory.finish();this.labRevision++;
    this.labGallery = false;
    this.labBook = putLab(this.labBook,labEntry(this.labBook,id));
    this.labFocus++;
    this.navigate('studio');
    this.persistDialogue();
  }
  showHarbor(): void { this.showLab('harbor'); }
  acceptProblem(cells:string[],owner:string,revision:number):void {
    if(!this.problemOpen || !this.labGallery || this.currentRoute!=='studio' || this.activeSessionId!==owner ||
      this.labRevision!==revision || this.busy || this.labPlaying || this.loadFailed || this.labEditing){
      throw new Error('实验状态已变化，请先关闭校对窗口再重新打开。');
    }
    const next=newEntry('projection');
    next.values=checkedProblem(cells);
    const previous=labEntry(this.labBook,next.id);
    const book=putLab(this.labBook,next);
    // Commit only the verified numbers. A failed write preserves the original board,
    // its undo history and the editable review dialog.
    const current=this.snapshot();
    current.labBook=book;
    current.harborOpen=false;
    this.repository.commit([current],current.id);
    this.active=current;
    this.sessions=this.repository.entries.slice();
    this.saveError='';
    this.labHistory.finish();
    this.labHistory.record(previous,next,true);
    this.labBook=book;
    this.labRevision++;
    this.problemOpen=false;
    this.labGallery=false;
    this.checkingMatrix=false;
    this.labFocus++;
  }
  closeLab(save: boolean = false): void {
    this.checkingMatrix=false;
    this.finishMotion();this.labHistory.finish();this.labRevision++;
    this.labGallery = false;
    if (this.labBook.open) {
      this.labBook = {active:this.labBook.active,entries:this.labBook.entries,open:false};
      if (save) { this.persistDialogue(); }
    }
  }
  editLab(e: LabEntry, save: boolean = true): void {
    if (!this.labBook.open || this.labBook.active!==e.id || this.labGallery) { return; }
    const old=this.experiment;
    this.labHistory.record(old,e,save);
    if(!sameEntry(old,e)){
      this.labBook=putLab(this.labBook,e);this.labRevision++;
    }
    if (save) { this.persistDialogue(); }
  }
  moveHarbor(tick: number,save: boolean = false): void {
    if (this.experiment.id!=='harbor') {return;}
    const e=copyLab(this.experiment);e.tick=tick;this.editLab(e,save);
  }
  citeExperiment(observation:string=''):void {
    const e=this.experiment, l=specFor(e.id);
    const description=e.id==='harbor'?'':l.question+' '+observation+' 请根据当前观察一步步提示我。';
    const quote=(labTag(e)+description).trim();
    if(!this.draft.trimEnd().endsWith(quote)){this.citeToDraft(quote);}
    this.labCited++;
    if(this.persistDialogue()) {this.notice='已将「'+l.title+'」的观察放入提问框，可编辑后发送。';}
  }
  revisitLab(text:string):void {
    const e=quotedLab(text);
    if (!e) {this.notice='没有可恢复的实验引用。';return;}
    this.finishMotion();this.labHistory.finish();
    this.labHistory.record(labEntry(this.labBook,e.id),e,true);
    this.labBook=putLab(this.labBook,e);
    this.showLab(e.id);
  }

  openStudio(values: number[], question: string = '', reference: number[] = []): void {
    analyze(values);
    this.closeLab();
    this.stageMode = 'canvas';
    this.dimensionMode = '2D';
    this.resetView();
    const rows: number[][] = [values.slice(0, 2), values.slice(2)];
    const snapshot = this.backend.trajectory.record({ matrixState: { elements: rows }, referenceMatrix: reference });
    this.restore(snapshot);
    this.question = question;
    this.navigate('studio');
  }
  resetView(): void { this.panX = 0; this.panY = 0; this.studioZoom = 1; this.rotX = -0.42; this.rotY = 0.65; }
  restoreBoard(): void {
    this.closeLab();
    const changed = this.customGraphics.length > 0 || this.studioZoom !== 1 || this.panX !== 0 || this.panY !== 0;
    this.stageMode = 'canvas';
    this.showBasisInOverlay = true;
    this.resetView();
    this.customGraphics = [];
    this.customGraphicsTitle = '';
    if (changed) { this.record(); }
    else { this.persistDialogue(); }
  }

  readMatrix(): number[] { return this.matrix.slice(); }
  readReference(): number[] | null { return this.reference.length === 4 ? this.reference.slice() : null; }
  readSpaceMatrix(): number[] { return this.spatialMatrix().slice(); }
  async setSpaceMatrix(values: number[]): Promise<void> {
    this.closeLab();
    this.dimensionMode = '3D';
    this.stageMode = 'canvas';
    this.setSpatialMatrix(values);
  }

  record(): void {
    const m = this.matrix;
    const snapshot = this.backend.trajectory.record({
      matrixState: { elements: [m.slice(0, 2), m.slice(2)] },
      referenceMatrix: this.reference.slice(),
      canvasView: { customShapes: this.customGraphics.slice(), zoom: this.studioZoom, pan: [this.panX, this.panY] }
    });
    this.restore(snapshot);
  }
  applyMatrix(values: number[], reference: number[] = []): void {
    analyze(values);
    if (reference.length) { analyze(reference); }
    this.animation++;
    this.closeLab();
    this.matrix = values.slice();
    this.reference = reference.slice();
    this.record();
  }
  async setObservation(m: number[], basis: number[][], ref: number[] | null): Promise<void> {
    this.highlight = basis.length ? 'kernel' : '';
    this.applyMatrix(m, ref ?? []);
  }
  interruptTransform(): void { this.animation++; }
  async transform(target: number[], duration: number, highlight: string): Promise<void> {
    analyze(target);
    const serial = ++this.animation, start = this.readMatrix(), began = Date.now(), ms = clamp(duration, 0, 600);
    this.highlight = highlight;
    while (Date.now() - began < ms) {
      if (serial !== this.animation) { throw new Error('画布变换已中断'); }
      const t = 1 - Math.pow(1 - (Date.now() - began) / ms, 3);
      this.matrix = start.map((v: number, i: number) => v + (target[i] - v) * t);
      await new Promise<void>((resolve) => { setTimeout(resolve, 16); });
    }
    if (serial !== this.animation) { throw new Error('画布变换已中断'); }
    this.applyMatrix(target);
  }
  async graphics(shapes: Graphic[], clear: boolean, title: string): Promise<void> {
    const next = shapes.map(normalizeShape);
    this.closeLab();this.dimensionMode='2D';
    this.customGraphics = (clear ? [] as Graphic[] : this.customGraphics).concat(next);
    this.customGraphicsTitle = title;
    this.stageMode = 'canvas';
    this.record();
  }
  endDrag(probe: boolean): void {
    const tracker = this.backend.context.tracker;
    if (probe) {
      this.persistDialogue();
      if (kernelHit(this.matrix, this.probeX)) { tracker.recordPhysicalEvent('probe_kernel_hit', { x: this.probeX[0], y: this.probeX[1] }); }
      return;
    }
    this.reference = [];
    this.record();
    tracker.recordPhysicalEvent('basis_dragged', { detail: JSON.stringify(this.matrix) });
    if (analyze(this.matrix).isSingular) { tracker.recordPhysicalEvent('matrix_singular_detected', { detail: JSON.stringify(this.matrix) }); }
  }
  scrub(index: number): void { this.restore(this.backend.trajectory.scrubTo(index)); }
  importTrajectory(raw: string): boolean {
    if (!this.readyToSwitch()) { return false; }
    const target = blankSession(this.freshId(), '导入的轨迹');
    const timeline = new TrajectoryRecorder();
    if (!timeline.importJSON(raw) || !timeline.current()) { throw new Error('请选择含有快照的 3.0.0 轨迹文件。'); }
    const snap = timeline.current() as Snapshot;
    const state = snap.matrixState;
    if (state) {
      target.matrix = state.elements ? state.elements[0].concat(state.elements[1]) :
        [state.a as number, state.b as number, state.c as number, state.d as number];
    }
    target.customGraphics = snap.canvasView?.customShapes ?? [];
    const pan = snap.canvasView?.pan ?? [0, 0];
    target.view = [pan[0], pan[1], snap.canvasView?.zoom ?? 1, -0.42, 0.65];
    target.reference = snap.referenceMatrix ?? [];
    target.trajectory = timeline.exportJSON();
    return this.selectExperiment(target, true);
  }

  exportExperiment(): string {
    if (this.busy || this.loadFailed) { throw new Error('请在实验读取和推演完成后导出。'); }
    return encodeExperiment(this.snapshot());
  }

  importExperiment(raw: string): boolean {
    if (!this.readyToSwitch()) { return false; }
    const target = decodeExperiment(raw, this.freshId());
    const existing = this.sessions.find((entry: SessionEntry) => entry.importedFrom === target.importedFrom);
    if (existing) { this.notice = '已导入过这个实验包 · ' + existing.title; return false; }
    return this.selectExperiment(target, true);
  }

  commitInk(): void {
    this.canUndoInk = this.ink.length > 0;
    this.canRedoInk = this.inkRedo.length > 0;
    this.persistDialogue();
  }
  pushInkStroke(stroke: number[][]): void {
    if (!stroke.length) { return; }
    this.inkRedo = [];
    this.ink = this.ink.concat([stroke]);
    this.commitInk();
  }
  undoInk(): void {
    if (!this.ink.length) { return; }
    const last = this.ink[this.ink.length - 1];
    this.ink = this.ink.slice(0, -1);
    this.inkRedo = this.inkRedo.concat([last]);
    this.commitInk();
  }
  redoInk(): void {
    if (!this.inkRedo.length) { return; }
    const last = this.inkRedo[this.inkRedo.length - 1];
    this.inkRedo = this.inkRedo.slice(0, -1);
    this.ink = this.ink.concat([last]);
    this.commitInk();
  }
  clearInk(): void {
    if (!this.ink.length && !this.inkRedo.length) { return; }
    this.ink = [];
    this.inkRedo = [];
    this.commitInk();
  }

  private sanitizeHistoryMessages(raw: Message[]): Message[] {
    return raw.map((m: Message): Message => {
      if (!Array.isArray(m.content)) { return m; }
      const textOnly = m.content.filter((p: MessagePart) => p.type === 'text' && !!p.text)
        .map((p: MessagePart) => p.text || '').join('\n');
      const hasImg = m.content.some((p: MessagePart) => p.type === 'image_url');
      return {
        role: m.role,
        content: textOnly + (hasImg ? (textOnly ? '\n' : '') + '[历史附图已省略]' : ''),
        name: m.name, tool_calls: m.tool_calls, tool_call_id: m.tool_call_id
      };
    });
  }

  private frame(): SessionFrame {
    return {
      matrix: this.matrix.slice(), reference: this.reference.slice(), spaceMatrix: this.spaceMatrix.slice(),
      dimensionMode: this.dimensionMode, artifacts: this.artifacts.slice(), activeArtifact: this.activeArtifactIndex,
      stageMode: this.stageMode, customGraphics: this.customGraphics.slice(), graphicsTitle: this.customGraphicsTitle,
      ink: this.ink.slice(), probe: this.probeX.slice(), view: [this.panX, this.panY, this.studioZoom, this.rotX, this.rotY],
      harborTick: this.harborTick, harborOpen: this.labBook.open && this.labBook.active==='harbor',
      labBook: this.labBook, pechdtStage: this.pechdtStage
    };
  }

  private captureFrame(message: StudioMessage): void {
    const frames = this.active.frames ?? [];
    const encoded = JSON.stringify(this.frame());
    if (!frames.length || JSON.stringify(frames[frames.length - 1]) !== encoded) {
      frames.push(JSON.parse(encoded) as SessionFrame);
    }
    this.active.frames = frames;
    message.frameIndex = frames.length - 1;
  }

  private applyFrame(s: WorkspaceSession, frame: SessionFrame): void {
    s.matrix = frame.matrix;
    s.reference = frame.reference;
    s.spaceMatrix = frame.spaceMatrix;
    s.dimensionMode = frame.dimensionMode;
    s.artifacts = frame.artifacts;
    s.activeArtifact = frame.activeArtifact;
    s.stageMode = frame.stageMode;
    s.customGraphics = frame.customGraphics;
    s.graphicsTitle = frame.graphicsTitle;
    s.ink = frame.ink;
    s.view = frame.view;
    s.probe = frame.probe;
    s.harborTick = frame.harborTick;
    s.harborOpen = frame.harborOpen;
    s.labBook = frame.labBook;
    s.pechdtStage = frame.pechdtStage;
  }

  private snapshot(): WorkspaceSession {
    const s = blankSession(this.activeSessionId, this.active.title);
    this.applyFrame(s, this.frame());
    s.turns = this.chatMessages.filter((m: StudioMessage) => !m.running).map((m: StudioMessage) => m.save());
    s.parentSessionId = this.active.parentSessionId;
    s.forkTurnIndex = this.active.forkTurnIndex;
    s.historyMessages = this.sanitizeHistoryMessages(this.messages);
    s.trajectory = this.backend.trajectory.exportJSON();
    s.frames = this.active.frames;
    s.draft = this.draft;
    s.attachments = this.attachments.slice();
    s.importedFrom = this.active.importedFrom;
    return s;
  }

  private saveFailure(error: Error): boolean {
    this.saveError = '实验未保存 · ' + error.message;
    this.notice = '';
    return false;
  }

  private persistDialogue(): boolean {
    if (this.loadFailed) { return false; }
    try {
      const current = this.snapshot();
      this.repository.commit([current], current.id);
      this.active = current;
      this.sessions = this.repository.entries.slice();
      this.saveError = '';
      return true;
    } catch (err) { return this.saveFailure(err as Error); }
  }

  saveNow(): boolean { if(!this.labPlaying){this.labHistory.finish();}return this.persistDialogue(); }

  retrySave(): void {
    if (this.loadFailed) { this.loadExperiments(); }
    else if (this.persistDialogue()) { this.notice = '已保存当前实验。请重新执行上次未完成的操作。'; }
  }

  private readyToSwitch(): boolean {
    if (this.loadFailed) { return false; }
    if (this.busy || this.queuedTurns.length) {
      this.notice = '请先结束当前推演并处理待发消息。';
      return false;
    }
    return true;
  }

  private selectExperiment(target: WorkspaceSession, create: boolean, deletedId: string = ''): boolean {
    if (!this.readyToSwitch()) { return false; }
    try {
      const timeline = sessionTimeline(target, target.trajectory);
      target.trajectory = timeline.exportJSON();
      const writes: WorkspaceSession[] = [];
      if (deletedId !== this.activeSessionId) { writes.push(this.snapshot()); }
      if (create) { writes.push(target); }
      this.repository.commit(writes, target.id, deletedId);
      this.hydrateSession(target, timeline);
      this.saveError = '';
      this.notice = '';
      return true;
    } catch (err) { return this.saveFailure(err as Error); }
  }

  private freshId(): string {
    let id = '';
    do { id = 'sess-' + Date.now() + '-' + (++this.serial); }
    while (this.sessions.some((item: SessionEntry) => item.id === id));
    return id;
  }

  newSession(title: string = ''): boolean {
    const label = title.trim() || ('实验会话 ' + (this.sessions.length + 1));
    if (!this.selectExperiment(blankSession(this.freshId(), label), true)) { return false; }
    this.notice = '已新建实验会话 · ' + label;
    return true;
  }

  switchSession(sessionId: string): boolean {
    if (sessionId === this.activeSessionId) { return true; }
    if (!this.sessions.some((item: SessionEntry) => item.id === sessionId)) { return false; }
    try { return this.selectExperiment(this.repository.read(sessionId), false); }
    catch (err) { this.notice = (err as Error).message; return false; }
  }

  renameSession(sessionId: string, title: string): boolean {
    const name = title.trim();
    if (!name || name.length > 64) { this.notice = '请填写 1 至 64 个字符的实验名。'; return false; }
    if (this.loadFailed) { return false; }
    try {
      const current = this.snapshot();
      const target = sessionId === current.id ? current : this.repository.read(sessionId);
      target.title = name;
      this.repository.commit(target === current ? [current] : [current, target], current.id);
      this.active = current;
      this.sessions = this.repository.entries.slice();
      this.saveError = '';
      this.notice = '实验名称已更新。';
      return true;
    } catch (err) { return this.saveFailure(err as Error); }
  }

  forkSessionFromMessage(messageId: string): boolean {
    const idx = this.chatMessages.findIndex((m: StudioMessage) => m.id === messageId);
    if (idx < 0 || !this.readyToSwitch()) { return false; }
    const anchor = this.chatMessages[idx];
    const snippet = (anchor.query || anchor.text || '节点').replace(/\s+/g, ' ').slice(0, 12);
    const branch = blankSession(this.freshId(), '分支 · ' + snippet);
    const frame = anchor.frameIndex === undefined ? undefined : this.active.frames?.[anchor.frameIndex];
    if (frame && anchor.frameIndex !== undefined) {
      branch.frames = this.active.frames?.slice(0, anchor.frameIndex + 1);
      this.applyFrame(branch, JSON.parse(JSON.stringify(frame)) as SessionFrame);
    }
    branch.parentSessionId = this.activeSessionId;
    branch.forkTurnIndex = idx;
    branch.turns = JSON.parse(JSON.stringify(this.chatMessages.slice(0, idx + 1).map((m: StudioMessage) => m.save()))) as SavedTurn[];
    if (!this.selectExperiment(branch, true)) { return false; }
    this.notice = frame ? '已从这条消息的画布和对话创建分支。' : '旧消息没有画布快照，已保留当时的对话并新建空白画布。';
    return true;
  }

  deleteSession(sessionId: string): boolean {
    if (!this.readyToSwitch()) { return false; }
    if (this.sessions.length <= 1) { this.notice = '请至少保留一个实验。'; return false; }
    if (!this.sessions.some((s: SessionEntry) => s.id === sessionId)) { return false; }
    try {
      if (sessionId === this.activeSessionId) {
        const next = this.sessions.filter((s: SessionEntry) => s.id !== sessionId)[0];
        if (!this.selectExperiment(this.repository.read(next.id), false, sessionId)) { return false; }
      } else {
        const current = this.snapshot();
        this.repository.commit([current], current.id, sessionId);
        this.active = current;
        this.sessions = this.repository.entries.slice();
        this.saveError = '';
      }
      this.notice = '实验已删除。';
      return true;
    } catch (err) { return this.saveFailure(err as Error); }
  }

  private isGenericArtifactTitle(title: string): boolean {
    return !title || UNTITLED_ARTIFACT_NAMES.includes(title) || title.endsWith(' 实验');
  }

  reportPreview(item:Artifact,ready:boolean,failed:boolean):void {
    if(item!==this.artifacts[this.activeArtifactIndex] || this.stageMode!=='artifact'){return;}
    this.lastPreviewItem=item;
    this.previewState=ready?'ready':failed?'failed':'pending';
  }
  private metadata(item:Artifact,index:number):ArtifactMeta {
    const id=item.id??('snapshot-'+index);
    const version=item.activeVersion??0;
    const ready=this.lastPreviewItem===item?this.previewState:'unknown';
    return {artifactId:id,versionId:'v'+(item.versions?.[version]?.createdAt??0)+'-'+version,
      type:item.language||'image',title:item.title.slice(0,96),previewReady:ready==='ready',previewStatus:ready,
      versions:item.versions?.length??1};
  }
  inspectWorkspace():ToolOutcome {
    if(this.currentRoute!=='studio'){return failure('ARTIFACT_NOT_ACTIVE','请先回到工作台。');}
    const list=this.artifacts.map((item:Artifact,i:number)=>this.metadata(item,i)).slice(-50);
    const view:WorkspaceRead={surface:this.stageMode,artifacts:list};
    if(this.labGallery){view.surface='gallery';}
    else if(this.labBook.open){
      if(this.labEditing){return failure('SCENE_INPUT_INCOMPLETE','正在编辑参数，请先应用或取消。');}
      view.surface='experiment';view.scene=readExperiment(this.experiment,this.labRevision,this.labPlaying);
    }else{
      if(this.stageMode!=='canvas' && this.artifacts[this.activeArtifactIndex]){
        view.artifact=this.metadata(this.artifacts[this.activeArtifactIndex],this.activeArtifactIndex);
      }
      if(this.stageMode!=='artifact'){
        view.canvas={dimension:this.dimensionMode,matrix:this.dimensionMode==='3D'?this.readSpaceMatrix():this.readMatrix(),
          probe:this.probeX.slice(),shapeCount:this.customGraphics.length,scale:this.studioZoom};
      }
    }
    return success(view,view.scene?.detail??view.artifact?.title??(view.surface==='gallery'?'当前为实验目录。':'已读取画板。'));
  }
  renderArtifact(args:ToolArgs):ToolOutcome {
    if(this.currentRoute!=='studio'){return failure('ARTIFACT_NOT_ACTIVE','请先回到工作台。');}
    if(this.labEditing){return failure('SCENE_INPUT_INCOMPLETE','请先应用或取消正在编辑的参数。');}
    if(args.solid_type){
      if(args.content || args.kind || !['cube','sphere'].includes(args.solid_type)){return failure('INVALID_ARTIFACT_KIND','请选择一种内容。');}
      return this.experimentCommand({action:'open',experiment:args.solid_type});
    }
    const kind=args.kind??'',language=kind==='svg'?'svg':'html',code=args.content??'';
    if(!['html','svg','interactive'].includes(kind)||code.length>240000||!code.trim()||
       (language==='svg'?!/<svg[\s>]/i.test(code):!/<[a-z][^>]*>/i.test(code))){
      return failure('INVALID_ARTIFACT_CONTENT','请提供自包含的 HTML 或 SVG 内容，最多 24 万字符。');
    }
    const id=args.artifact_id??('artifact_'+Date.now()+'_'+(++this.serial));
    if(!/^[A-Za-z0-9_][A-Za-z0-9_.:-]{0,95}$/.test(id) || /^(?:snapshot-|lab-)/.test(id)){
      return failure('INVALID_ARTIFACT_ID','作品编号无效。');
    }
    const current=this.artifacts.findIndex((a:Artifact)=>a.id===id);
    const item=this.artifacts[current];
    if(item && (!item.code || item.language!==language)){return failure('ARTIFACT_TYPE_MISMATCH','作品类型已经改变。');}
    if(args.version_id && (!item || args.version_id!==this.metadata(item,current).versionId)){
      return failure('SCENE_VERSION_CONFLICT','当前作品版本已经改变，请重新读取。');
    }
    const title=(args.title?.trim()||item?.title||artifactTitle(code,language)).slice(0,96);
    const index=this.projectCode(code,language,title,id);
    if(!this.persistDialogue()){return failure('SCENE_WRITE_FAILED',this.saveError);}
    const meta=this.metadata(this.artifacts[index],index);
    const data:RenderedArtifact={artifactId:id,versionId:meta.versionId,title:meta.title,previewVerified:meta.previewReady,revision:meta.versions};
    return success(data,meta.previewReady?'预览已就绪。':'已保存作品，等待隔离预览返回运行结果。');
  }
  projectCode(code:string,language:string,title:string=artifactTitle(code,language),id:string=''):number {
    let index = id?this.artifacts.findIndex((a:Artifact)=>a.id===id):
      this.artifacts.findIndex((a: Artifact) => a.code === code && a.language === language);
    if (!id && index < 0 && !this.isGenericArtifactTitle(title)) {
      index = this.artifacts.findIndex((a: Artifact) => !!a.code && a.language === language && a.title === title);
    }
    const ver: ArtifactVersion = { code, language, title, createdAt: Date.now() };
    if (index < 0) {
      const uniqueTitle = this.isGenericArtifactTitle(title)
        ? title + (this.artifacts.filter((a: Artifact) => a.title.startsWith(title)).length > 0
          ? ' #' + (this.artifacts.filter((a: Artifact) => a.title.startsWith(title)).length + 1) : '')
        : title;
      const item: Artifact = {
        id:id||('artifact_'+ver.createdAt+'_'+(++this.serial)),url: '', code, language, title: uniqueTitle, resolution: '',
        versions: [{ code, language, title: uniqueTitle, createdAt: ver.createdAt }], activeVersion: 0
      };
      this.artifacts = this.artifacts.concat([item]);
      index = this.artifacts.length - 1;
    } else if (this.artifacts[index].code !== code) {
      const updated = this.artifacts.slice();
      const prev = updated[index];
      const fallbackVer: ArtifactVersion = { code: prev.code || '', language: prev.language || language, title: prev.title, createdAt: Date.now() - 1 };
      const baseVers: ArtifactVersion[] = prev.versions && prev.versions.length ? prev.versions.slice() : [fallbackVer];
      ver.createdAt=Math.max(ver.createdAt,baseVers[baseVers.length-1].createdAt+1);
      const existingVers: ArtifactVersion[] = baseVers.concat([ver]).slice(-16);
      updated[index] = {
        id: prev.id, sourceId: prev.sourceId, alignment: prev.alignment, url: '',
        code, language, title, resolution: prev.resolution,
        versions: existingVers, activeVersion: existingVers.length - 1
      };
      this.artifacts = updated;
    }
    this.project(index, 'artifact');
    if (!this.busy && !id) { this.persistDialogue(); }
    return index;
  }

  stepArtifactVersion(delta: number): void {
    const idx = this.activeArtifactIndex;
    if (idx < 0 || idx >= this.artifacts.length) { return; }
    const art = this.artifacts[idx];
    const vers = art.versions ?? [];
    if (vers.length <= 1) { return; }
    const cur = art.activeVersion ?? vers.length - 1;
    const nextIdx = clamp(cur + delta, 0, vers.length - 1);
    if (nextIdx === cur) { return; }
    const chosen = vers[nextIdx];
    const updated = this.artifacts.slice();
    updated[idx] = {
      id: art.id, sourceId: art.sourceId, alignment: art.alignment, url: art.url,
      code: chosen.code, language: chosen.language, title: chosen.title, resolution: art.resolution,
      versions: vers, activeVersion: nextIdx
    };
    this.artifacts = updated;
    if (!this.busy) { this.persistDialogue(); }
  }

  saveCodeToWorkspace(code: string, language: string, title: string = ''): string {
    const ext = language === 'python' || language === 'py' ? 'py' : language === 'svg' ? 'svg' : language === 'html' ? 'html' : 'js';
    const rawBase = (title || 'snippet').replace(/[^A-Za-z0-9\u4e00-\u9fa5_-]/g, '_').replace(/^_+|_+$/g, '').slice(0, 24) || 'snippet';
    const existing = this.backend.context.files.list().map((f: FileEntry) => f.path);
    let candidate = rawBase + '.' + ext;
    let seq = 2;
    while (existing.includes(candidate)) { candidate = rawBase + '_' + (seq++) + '.' + ext; }
    this.backend.context.files.write(candidate, code);
    this.notice = '已保存到工作区：' + candidate;
    return candidate;
  }

  removeArtifact(index: number): void {
    if (index < 0 || index >= this.artifacts.length) { return; }
    const removed = this.artifacts[index];
    this.artifacts = this.artifacts.filter((_a: Artifact, i: number) => i !== index);
    const baseTitle = removed.title.endsWith(' · 快照') ? removed.title.slice(0, -' · 快照'.length) : '';
    let parent = removed.sourceId ? this.artifacts.findIndex((a: Artifact) => a.id === removed.sourceId) : -1;
    if (!removed.sourceId && baseTitle) {
      for (let i = index - 1; i >= 0; i--) {
        if (this.artifacts[i].title === baseTitle) { parent = i; break; }
      }
    }
    this.activeArtifactIndex = parent >= 0 ? parent : Math.min(index, this.artifacts.length - 1);
    for (const m of this.chatMessages) {
      for (const n of m.nodes) {
        if (n.artifactIndex === index) { n.artifactIndex = -1; }
        else if (n.artifactIndex > index) { n.artifactIndex--; }
      }
      m.nodes = m.nodes.slice();
    }
    this.persistDialogue();
  }

  addArtifact(url: string, title: string, resolution: string, bounds?: number[], overlayUrl?: string, sourceId?: string): number {
    const artifact: Artifact = { url, title, resolution, bounds: bounds?.slice(), overlayUrl, sourceId };
    this.artifacts = this.artifacts.concat([artifact]);
    this.project(this.artifacts.length - 1, 'artifact');
    if (!this.busy) { this.persistDialogue(); }
    return this.activeArtifactIndex;
  }

  spatialMatrix(): number[] {
    const m = this.matrix;
    return this.spaceMatrix.length === 9 ? this.spaceMatrix : [m[0], m[1], 0, m[2], m[3], 0, 0, 0, 1];
  }
  setSpatialMatrix(values: number[]): void {
    if (values.length !== 9 || !values.every(Number.isFinite)) { throw new Error('请输入九个有限数值。'); }
    this.spaceMatrix = values.slice();
    this.persistDialogue();
  }
  saveAlignment(): void {
    const artifact = this.artifacts[this.activeArtifactIndex];
    if (artifact) { artifact.alignment = this.alignment.slice(); this.persistDialogue(); }
  }
  project(index: number, mode: string): void {
    this.closeLab();
    if (index >= 0 && index < this.artifacts.length) { this.activeArtifactIndex = index; }
    this.stageMode = mode;
    if (mode === 'overlay') {
      this.dimensionMode = '2D';
      this.alignment = this.artifacts[this.activeArtifactIndex]?.alignment?.slice() ?? [0, 0, 1];
    }
  }
  runner(code: string, language: string): void { this.liveRunnerCode = code; this.liveRunnerLang = language; this.liveRunnerOpen = true; }
  setAccess(level: string): void {
    this.backend.engine.setAccessLevel(level === 'ask' ? 'confirm' : level === 'readonly' ? 'readonly' : 'full');
    this.accessLevel = level;
  }
  addImage(url: string): void {
    if (this.attachments.length >= 3 || attachmentBytes(url) > 4 * 1024 * 1024) {
      throw new Error('最多可附 3 张图片，单张上限为 4 MiB。');
    }
    this.attachments = this.attachments.concat([url]);
  }
  respond(allowed: boolean): void {
    const resolve = this.approvalResolver;
    this.approvalResolver = undefined;
    resolve?.(allowed);
  }
  abort(forSteer: boolean = false): void {
    if (this.turnId) {
      this.steerPending = forSteer;
      this.cancelRequested = true;
      this.backend.engine.abort(this.turnId);
      this.respond(false);
    }
  }
  clearChat(): void {
    this.abort();
    this.queuedTurns = [];
    this.chatMessages = [];
    this.webMode='off';this.lastDeepSeek='';
    this.active.frames = [];
    this.messages = [];
    this.updateContextMeter();
    this.persistDialogue();
  }

  citeToDraft(snippet: string): void {
    const clean = snippet.trim();
    if (!clean) { return; }
    this.draft = this.draft ? this.draft.trimEnd() + '\n' + clean + ' ' : clean + ' ';
  }

  private routeFor(query:string,images:string[],web:string='off'):DeepRoute | undefined {
    const selected=this.backend.context.client.config;
    if(this.credentialsWarning && isHosted(selected.providerId)){this.notice=this.credentialsWarning;return undefined;}
    try{
      const route=deepSeekTurn(selected.providerId,selected.modelId,query,images.length>0,this.smartSelection,
        web,this.reasoningEffort,this.lastDeepSeek);
      if(web!=='off' && (route.web!==web || web==='read' && !/https?:\/\/[^\s/?#]+/i.test(query))) {
        throw new Error('请在提问里提供需要阅读的网页链接。');
      }
      if(images.length && !this.deepSeekActive){
        if(this.hostedModel && !ModelCatalog.supportsVision(selected)){throw new Error(hostedMessage('TEXT_ONLY')+'。');}
        route.model=ModelCatalog.imageModel(selected);
      }
      return route;
    }catch(err){this.notice=(err as Error).message;return undefined;}
  }
  sendDraft():void {
    const route=this.routeFor(this.draft,this.attachments,this.webMode);
    if(route){this.submit(this.draft,this.attachments,route);}
  }
  enqueueTurn(query: string = this.draft, images: string[] = this.attachments,selected?:DeepRoute): void {
    const q = query.trim();
    if (!q && !images.length) { return; }
    const route=selected??this.routeFor(q,images,this.webMode);
    if(!route){return;}
    this.webMode='off';
    const item: QueuedTurn = { id: 'q-' + Date.now() + '-' + (++this.serial), query: q, images: images.slice(), createdAt: Date.now(), route:route };
    this.queuedTurns = this.queuedTurns.concat([item]);
    if (query === this.draft) { this.draft = ''; }
    if (images === this.attachments) { this.attachments = []; }
    this.notice = '已加入待发队列（共 ' + this.queuedTurns.length + ' 条），可在上方队列卡片一键插队或编辑。';
  }

  steerTurn(query: string = this.draft, images: string[] = this.attachments,selected?:DeepRoute): void {
    const q = query.trim();
    if (!q && !images.length) { return; }
    const route=selected??this.routeFor(q,images,this.webMode);
    if(!route){return;}
    this.webMode='off';
    const item: QueuedTurn = { id: 'q-' + Date.now() + '-' + (++this.serial), query: q, images: images.slice(), createdAt: Date.now(), route:route };
    this.queuedTurns = [item].concat(this.queuedTurns);
    if (query === this.draft) { this.draft = ''; }
    if (images === this.attachments) { this.attachments = []; }
    this.abort(true);
  }

  removeQueued(id: string): void {
    this.queuedTurns = this.queuedTurns.filter((q: QueuedTurn) => q.id !== id);
  }
  editQueued(id: string): void {
    const found = this.queuedTurns.find((q: QueuedTurn) => q.id === id);
    if (!found) { return; }
    this.queuedTurns = this.queuedTurns.filter((q: QueuedTurn) => q.id !== id);
    this.draft = found.query;
    this.attachments = found.images.slice();this.webMode=found.route.web;
  }
  sendQueuedNow(id: string): void {
    const found = this.queuedTurns.find((q: QueuedTurn) => q.id === id);
    if (!found) { return; }
    this.queuedTurns = this.queuedTurns.filter((q: QueuedTurn) => q.id !== id);
    if (this.busy) {
      this.queuedTurns = [found].concat(this.queuedTurns);
      this.abort(true);
    } else {
      this.submit(found.query, found.images,found.route);
    }
  }

  compactConversationNow(): void {
    const m = this.readMatrix(), sm = this.spatialMatrix();
    const anchor = '2D=' + JSON.stringify(m) + ' 3D=' + JSON.stringify(sm);
    const before = this.backend.compactor.estimateTokens(this.messages);
    this.messages = this.backend.compactor.compact(this.messages, { budgetTokens: 1, keepRecentTurns: 3, algebraicState: anchor });
    this.updateContextMeter();
    this.persistDialogue();
    this.notice = '已压缩上下文：约 ' + before + ' → ' + this.contextTokens + ' tokens';
  }

  private expandMentions(raw: string): string {
    const notes: string[] = [];
    if (/@2D矩阵/.test(raw)) {
      const m = this.readMatrix(), f = analyze(m);
      notes.push('[引用 2D矩阵 A=' + JSON.stringify([m.slice(0, 2), m.slice(2)]) + ', det=' + compact(f.det) + ', rank=' + f.rank + ']');
    }
    if (/@3D矩阵/.test(raw)) {
      const sm = this.spatialMatrix();
      notes.push('[引用 3D空间矩阵=' + JSON.stringify([sm.slice(0, 3), sm.slice(3, 6), sm.slice(6, 9)]) + ', det₃=' + compact(determinant3(sm)) + ']');
    }
    if (/@探针向量/.test(raw)) {
      notes.push('[引用 探针向量 x=[' + compact(this.probeX[0]) + ', ' + compact(this.probeX[1]) + ']]');
    }
    if (/@当前画幅/.test(raw) && this.activeArtifactIndex >= 0 && this.activeArtifactIndex < this.artifacts.length) {
      const art = this.artifacts[this.activeArtifactIndex];
      const snippet = art.code ? art.code.slice(0, 800) : art.resolution;
      notes.push('[引用画幅 ' + art.title + ' (' + (art.language || 'image') + '): ' + snippet + ']');
    }
    const fileRe = /@文件:([^\s]+)/g;
    let fm: RegExpExecArray | null;
    while ((fm = fileRe.exec(raw)) !== null) {
      try {
        const content = this.backend.context.files.read(fm[1]);
        notes.push('[引用工作区文件 ' + fm[1] + ']\n' + content.slice(0, 1200));
      } catch { /* Ignore missing file tag */ }
    }
    return notes.length ? raw + '\n\n' + notes.join('\n') : raw;
  }

  private runSlashCommand(raw: string): boolean {
    const trimmed = raw.trim();
    if (!trimmed.startsWith('/')) { return false; }
    const spaceIdx = trimmed.search(/\s/);
    const cmd = (spaceIdx < 0 ? trimmed : trimmed.slice(0, spaceIdx)).toLowerCase();
    const rest = spaceIdx < 0 ? '' : trimmed.slice(spaceIdx + 1).trim();
    switch (cmd) {
      case '/direct':
        this.setPechdtStage('DECONSTRUCT');
        this.notice = '已切至自由直答模式（PECHDT 门禁已跳过）。';
        return true;
      case '/guide':
        this.setPechdtStage('IDLE');
        this.notice = '已恢复 PECHDT 探究阶段引导。';
        return true;
      case '/compact':
        this.compactConversationNow();
        return true;
      case '/new':
        this.newSession(rest);
        return true;
      case '/branch':
        if (this.chatMessages.length) { this.forkSessionFromMessage(this.chatMessages[this.chatMessages.length - 1].id); }
        else { this.notice = '当前会话尚无消息可分叉。'; }
        return true;
      case '/2d':
        this.dimensionMode = '2D'; this.stageMode = 'canvas'; this.closeLab();
        return true;
      case '/3d':
        this.dimensionMode = '3D'; this.stageMode = 'canvas'; this.closeLab();
        return true;
      case '/clear-ink':
        this.clearInk();
        this.notice = '已清空画板手写墨迹。';
        return true;
      case '/verify': {
        const f = analyze(this.readMatrix()), d3 = determinant3(this.spatialMatrix());
        this.notice = '内核校验：2D det=' + compact(f.det) + ', rank=' + f.rank + ', nullity=' + f.nullity + ' | 3D det₃=' + compact(d3);
        return true;
      }
      default:
        return false;
    }
  }

  regenerate(messageId: string): void {
    if (this.busy) { this.notice = '请等待当前推演结束。'; return; }
    const idx = this.chatMessages.findIndex((m: StudioMessage) => m.id === messageId);
    if (idx < 0) { return; }
    const target = this.chatMessages[idx];
    const cut = idx > 0 && this.chatMessages[idx - 1].role === 'user' ? idx - 1 : idx;
    const query = target.query || (cut < idx ? this.chatMessages[cut].text : '');
    const images = target.images.slice();
    if (!query.trim() && !images.length) { return; }
    const route=this.routeFor(query,images);
    if(!route){return;}
    this.chatMessages = this.chatMessages.slice(0, cut);
    this.messages = [];
    for (const row of this.chatMessages) {
      if (row.mode !== 'unavailable' && row.mode !== 'aborted' && row.mode !== 'pechdt_gate') {
        this.messages.push({ role: row.role, content: row.text });
      }
    }
    this.persistDialogue();
    this.submit(query, images,route);
  }
  async consumeQuestion(): Promise<void> {
    if (this.question && !this.busy) {
      const q = this.question;
      this.question = '';
      await this.submit(q, []);
    }
  }

  private boardSummary():string {
    if(this.labBook.open && !this.labGallery) {
      const e=this.experiment,spec=specFor(e.id);
      let details='';
      if(!spec.control) {
        const obs=equationReading(e);
        details='A = '+JSON.stringify(obs.a)+'，b = '+JSON.stringify(obs.b)+'。';
      } else {details=labReading(e).ask;}
      return '内置实验 '+labTag(e)+'，experiment='+e.id+'，scene_revision='+this.labRevision+'。'+spec.question+' '+details+
        ' 该实验与通用矩阵画板的参数独立。优先依据实验回答；仅在用户明确要求时切换画板。';
    }
    return this.activeArtifactIndex >= 0 && this.activeArtifactIndex < this.artifacts.length
      ? this.artifacts[this.activeArtifactIndex].title + ' (' + (this.artifacts[this.activeArtifactIndex].language || 'image') + ')'
      : '';
  }
  async submit(query: string = this.draft, images: string[] = this.attachments,chosen?:DeepRoute): Promise<void> {
    if (!images.length && this.runSlashCommand(query)) {
      if (query === this.draft) { this.draft = ''; }
      return;
    }
    const route=chosen??this.routeFor(query,images);
    if(!route){return;}
    if (this.busy) {
      this.enqueueTurn(query, images,route);
      return;
    }
    const fsm = this.backend.fsm;
    if (!fsm.transition('SUBMIT_TRIGGERED', { text: query, attachments: images })) {
      this.notice = '请输入问题或添加图片。';
      return;
    }
    fsm.transition('VALIDATION_PASSED');
    this.busy = true;
    this.cancelRequested = false;
    this.steerPending = false;
    const web=route.web!=='off';
    if(chosen && query===this.draft){this.webMode='off';}
    const expandedQuery = web?query:this.expandMentions(query);
    const id = 'turn-' + Date.now() + '-' + (++this.serial), start = Date.now(), initial = this.readMatrix();
    this.turnId = id;this.successfulLabOps.clear();
    const user = new StudioMessage(id + 'u', 'user', query, images);
    const reply = new StudioMessage(id, 'assistant', query, images);
    this.captureFrame(user);
    reply.running = true;
    this.chatMessages = this.chatMessages.concat([user, reply]);
    const cfg = this.backend.context.client.config, turnModel=route.model;
    let actualModel=turnModel;
    if (images === this.attachments) { this.attachments = []; }
    if (query === this.draft) { this.draft = ''; }
    this.persistDialogue();
    const visionLabel = ModelCatalog.imageTransportModel(cfg, turnModel);
    if (images.length) { reply.banner = '视觉推演 · ' + visionLabel; }
    if(web){reply.banner=browseLabel(route.web)+'中，等待网页结果…';}
    let reasoning = '', content = '', usageText = '';
    const timer = setInterval(() => {
      reply.elapsed = (Date.now() - start) / 1000;
      if (reasoning) { reply.reasoning += reasoning; reasoning = ''; }
      if (content) { reply.text += content; content = ''; }
    }, 120);
    try {
      const toolArgsMap = new Map<string, ToolArgs>();
      const artSummary = web?'':this.boardSummary();
      const turn: AgentTurn = {
        requestId: id, query: expandedQuery, modelId: turnModel, images,
        outputLimit:route.maxTokens,webMode:route.web,onModel:(name:string)=>{actualModel=name;},
        matrix: initial, spaceMatrix: this.spatialMatrix(), dimensionMode: this.dimensionMode,
        activeArtifactSummary: artSummary, probe: this.probeX.slice(), history: this.messages,
        accessLevel: this.accessLevel === 'ask' ? 'confirm' : this.accessLevel === 'readonly' ? 'readonly' : 'full',
        reasoningEffort: this.reasoningEffort,
        confirm: (name: string, args: ToolArgs): Promise<boolean> => new Promise<boolean>((resolve) => {
          reply.approval = name;
          reply.parameters = toolSummary(args).replace(/\s*·\s*正在执行…$|^正在执行…$/, '');
          this.approvalResolver = (allow: boolean) => { reply.approval = ''; resolve(allow); };
        }),
        onUsage: (summary:string) => { usageText=summary; },
        onDelta: (kind: string, delta: string) => {
          if(kind==='provider'){reply.banner='正在切换至 '+delta;return;}
          fsm.transition('STREAM_CHUNK');
          if (kind === 'reasoning') { reasoning += delta; }
          else if (kind === 'content') { content += delta; }
        },
        onArtifact: (code: string, language: string) => {
          if (this.chatMessages.includes(reply)) { this.projectCode(code, language); }
        },
        onToolArgs: (toolId: string, name: string, json: string) => {
          let args: ToolArgs = {};
          if (json) { try { args = JSON.parse(json) as ToolArgs; } catch { args = {}; } }
          toolArgsMap.set(toolId, args);
          if (!reply.nodes.some((n: ToolNode) => n.id === toolId)) {
            const created: ToolNode = {
              id: toolId, name, state: 'started', args: safeSummary(json), result: '',
              code: args?.code ?? '', language: args?.language ?? 'javascript', artifactIndex: -1
            };
            reply.nodes = reply.nodes.concat([created]);
          }
        },
        onTool: (toolId: string, name: string, state: string, result?: ToolOutcome) => {
          const args = toolArgsMap.get(toolId) ?? {};
          let node = reply.nodes.find((n: ToolNode) => n.id === toolId);
          if (!node) {
            node = {
              id: toolId, name, state, args: '', result: '', code: args?.code ?? '',
              language: args?.language ?? 'javascript', artifactIndex: -1
            };
          }
          node.summary = toolSummary(args, result);
          node.state = state;
          node.result = result ? safeSummary(JSON.stringify(result, null, 2)) : '';
          if(state==='completed' && name==='render_interactive_artifact' && !args.solid_type && this.stageMode==='artifact'){
            node.artifactIndex=this.activeArtifactIndex;
          }
          if (state === 'completed' && name === 'render_canvas_graphics' && this.customGraphics.length) {
            const title = args.title || '几何图形';
            node.artifactIndex = this.projectCode(geometrySvg(this.customGraphics, title), 'svg', title);
          }
          if (state === 'completed' && name === 'generate_visual_illustration') {
            const urls = this.backend.context.images;
            if (urls.length) {
              node.artifactIndex = this.addArtifact(urls[urls.length - 1], args.prompt ?? '生成图像', args.image_size ?? '');
            }
          }
          reply.nodes = reply.nodes.filter((n: ToolNode) => n.id !== toolId).concat([node]);
        }
      };
      const answer = await this.backend.engine.run(turn);
      reply.text = answer.content;
      reply.reasoning = answer.reasoning;
      reply.mode = answer.mode;
      if (answer.mode === 'model' && cfg === this.backend.context.client.config && (!images.length || visionLabel === cfg.modelId)) {
        this.modelContact = 'ok';
      }
      const supportsTools = ModelCatalog.modelSupportsTools(cfg.modelId, cfg.providerId, cfg.baseURL);
      reply.banner = answer.banner ?? (supportsTools ? '云端推演' : '当前模型未启用工具');
      if (images.length) { reply.banner = '视觉推演 · ' + visionLabel + ' · ' + reply.banner; }
      if(answer.mode==='model' && this.deepSeekActive && deepSeekPair(cfg.providerId,actualModel)) {
        this.lastDeepSeek=actualModel;
        if(!images.length){reply.banner=ModelCatalog.modelDisplayName(cfg.baseURL,actualModel)+'  ·  '+reply.banner;}
      }
      if (!web && turn.accessLevel==='full' && this.chatMessages.includes(reply)) {
        const toolProjected = reply.nodes.some((n: ToolNode) => n.artifactIndex >= 0);
        for (const block of messageBlocks(reply.text)) {
          const jsCanvas = block.language === 'javascript' && /\b(?:document|window|HTMLCanvasElement|requestAnimationFrame)\b/.test(block.body);
          if (!toolProjected && block.kind === 'code' && runnable(block.language) &&
            (['svg', 'html', 'canvas'].includes(block.language) || jsCanvas || /artifact|画幅|绘图|画图|绘制|plot|render/i.test(query))) {
            this.projectCode(block.body, block.language);
          }
        }
      }
      if (this.chatMessages.includes(reply)) {
        if (answer.messages.length > 1) {
          this.messages = this.sanitizeHistoryMessages(answer.messages.slice(1));
        } else {
          this.messages = this.messages.concat([{ role: 'user', content: expandedQuery }, { role: 'assistant', content: reply.text }]);
        }
      }
      fsm.transition('STREAM_COMPLETED');
    } catch (error) {
      reply.reasoning += reasoning;
      reply.text += content;
      reply.mode = this.cancelRequested ? 'aborted' : 'unavailable';
      if (!reply.text && !reply.reasoning && !this.cancelRequested && !this.draft.trim() && query) { this.draft = query; }
      if (!this.cancelRequested && cfg === this.backend.context.client.config && (!images.length || visionLabel === cfg.modelId)) {
        this.modelContact = 'failed';
      }
      reply.banner = this.cancelRequested ? (this.steerPending ? '已中断并切换至纠偏指令' : '推演已中止') :
        (images.length ? '视觉推演 · ' + visionLabel + ' · ' : '') + userError((error as ServiceError).code ?? 'LOCAL_ERROR', safeSummary((error as Error).message));
      fsm.transition('STREAM_ERROR', { error: reply.banner });
    } finally {
      clearInterval(timer);
      if(usageText){reply.banner+=(reply.banner?'  ·  ':'')+usageText;}
      this.respond(false);
      reply.running = false;
      reply.elapsed = (Date.now() - start) / 1000;
      this.busy = false;
      this.turnId = '';
      this.updateContextMeter();
      try {
        if (this.chatMessages.includes(reply)) { this.captureFrame(reply); }
        this.backend.trajectory.recordSession({
          trace_id: id, query, has_image: images.length > 0, initial_matrix: initial,
          final_matrix: this.readMatrix(), duration_seconds: reply.elapsed, steps_count: reply.nodes.length,
          steps: reply.nodes, answer_text: reply.text, model_name: actualModel!==turnModel?actualModel:images.length ? visionLabel : turnModel,
          pechdt_stage: this.pechdtStage
        });
      } catch (err) { this.notice = (err as Error).message; }
      if (this.chatMessages.includes(reply)) { this.persistDialogue(); }
      if (this.currentRoute === 'studio' && this.question) {
        await this.consumeQuestion();
      } else if (this.queuedTurns.length > 0 && (!this.cancelRequested || this.steerPending)) {
        this.steerPending = false;
        const nextTurn = this.queuedTurns[0];
        this.queuedTurns = this.queuedTurns.slice(1);
        await this.submit(nextTurn.query, nextTurn.images,nextTurn.route);
      } else {
        this.steerPending = false;
      }
    }
  }

  undo(): void { this.restore(this.backend.trajectory.undo()); }
  redo(): void { this.restore(this.backend.trajectory.redo()); }
  private restore(snapshot: Snapshot | null, save: boolean = true): void {
    if (!snapshot) { return; }
    const state = snapshot.matrixState;
    if (state) {
      this.matrix = state.elements ? state.elements[0].concat(state.elements[1]) :
        [state.a as number, state.b as number, state.c as number, state.d as number];
    }
    this.animation++;
    if (snapshot.canvasView?.pan?.length === 2) { this.panX = snapshot.canvasView.pan[0]; this.panY = snapshot.canvasView.pan[1]; }
    if (snapshot.canvasView?.zoom && Number.isFinite(snapshot.canvasView.zoom)) { this.studioZoom = clamp(snapshot.canvasView.zoom, 0.32, 3); }
    this.customGraphics = snapshot.canvasView?.customShapes?.slice() ?? [];
    this.index = this.backend.trajectory.currentIndex;
    this.count = this.backend.trajectory.snapshotCount;
    this.reference = snapshot.referenceMatrix?.slice() ?? [];
    const timeline = this.backend.trajectory;
    this.canUndo = timeline.currentIndex > 0;
    this.canRedo = timeline.currentIndex < timeline.snapshotCount - 1;
    if (save) { this.persistDialogue(); }
  }
}
export function appState(): AppState {
  if (!activeState) { throw new Error('应用状态尚未初始化'); }
  return activeState;
}
