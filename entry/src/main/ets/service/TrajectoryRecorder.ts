import { analyze } from '../model/Matrix.ts';
import type { Graphic, MatrixElements, PersistencePort } from '../model/Types.ts';

export interface MatrixState { elements?: number[][]; a?: number; b?: number; c?: number; d?: number; }
export interface MatrixHUD extends MatrixElements {elements: number[][]; det: number; rank: number; isSingular: boolean; nullBasis: number[][]; colBasis: number[][];}
export interface CanvasView {zoom?: number; pan?: number[]; activeVectors?: Object[]; customShapes?: Graphic[];}
export interface Scaffolding {stageId?: string; scaffoldLevel?: number; tokenQuota?: number; masteredNodes?: string[];}
export interface Snapshot {snapshotId?: string; timestamp?: number; stepIndex?: number; matrixState?: MatrixState; referenceMatrix?: number[]; canvasView?: CanvasView; scaffoldingState?: Scaffolding; dialogueDelta?: Object;}
export interface AuditRecord {trace_id: string; query: string; timestamp?: string; has_image?: boolean; initial_matrix?: Object;
  final_matrix?: Object; thought_text?: string; duration_seconds?: number; steps_count?: number; steps?: Object[];
  answer_text?: string; model_name?: string; pechdt_stage?: string;}
export interface Command {event_type: string; payload: Object; aggregate_id?: string; timestamp?: number;}
export interface DomainEvent extends Command {version: number; aggregate_id: string; timestamp: number;}
export interface Projection {version: number; matrixHUD: MatrixHUD; canvasGraphics: CanvasView; cognitiveMastery: Scaffolding; sessionAuditList: AuditRecord[];}
interface ArchiveData {version: string; exportedAt: number; snapshots: Snapshot[]; currentIndex: number; eventStore: DomainEvent[];}

function copy<T>(value: T): T { return JSON.parse(JSON.stringify(value)) as T; }
function matrixHUD(state: MatrixState): MatrixHUD {
  const rows=state.elements || [[state.a as number,state.b as number],[state.c as number,state.d as number]];
  if (!Array.isArray(rows) || rows.length!==2 || !rows.every((r:number[])=>Array.isArray(r) && r.length===2)) {
    throw new Error('矩阵快照维数无效');
  }
  const m=rows[0].concat(rows[1]), facts=analyze(m);
  return {elements:copy(rows),a:m[0],b:m[1],c:m[2],d:m[3],det:facts.det,rank:facts.rank,
    isSingular:facts.isSingular,nullBasis:facts.nullBasis,colBasis:facts.colBasis};
}
function validateSnapshot(s: Snapshot): void {
  if (!s || typeof s!=='object' || Array.isArray(s)) { throw new Error('快照格式无效'); }
  if (s.matrixState) { matrixHUD(s.matrixState); }
  if (s.referenceMatrix !== undefined && (!Array.isArray(s.referenceMatrix) ||
      (s.referenceMatrix.length !== 0 && s.referenceMatrix.length !== 4) || !s.referenceMatrix.every(Number.isFinite))) {
    throw new Error('参考矩阵快照无效');
  }
  if (s.canvasView) {
    const v=s.canvasView;
    if ((v.zoom!==undefined && !(Number.isFinite(v.zoom) && v.zoom>0)) ||
      (v.pan!==undefined && !(Array.isArray(v.pan) && v.pan.length===2 && v.pan.every(Number.isFinite))) ||
      (v.activeVectors!==undefined && !Array.isArray(v.activeVectors)) ||
      (v.customShapes!==undefined && !Array.isArray(v.customShapes))) { throw new Error('画布快照无效'); }
  }
  if (s.scaffoldingState) {
    const v=s.scaffoldingState;
    if ((v.stageId!==undefined && typeof v.stageId!=='string') ||
      (v.scaffoldLevel!==undefined && !Number.isFinite(v.scaffoldLevel)) ||
      (v.tokenQuota!==undefined && !Number.isFinite(v.tokenQuota)) ||
      (v.masteredNodes!==undefined && !(Array.isArray(v.masteredNodes) && v.masteredNodes.every((id:string)=>typeof id==='string')))) {
      throw new Error('认知快照无效');
    }
  }
}

export class EventProjector {
  private view: Projection={version:-1,matrixHUD:matrixHUD({elements:[[1,0],[0,1]]}),
    canvasGraphics:{zoom:1,pan:[0,0],activeVectors:[],customShapes:[]},
    cognitiveMastery:{stageId:'PERCEIVE',scaffoldLevel:1,tokenQuota:450,masteredNodes:[]},sessionAuditList:[]};

  project(event: DomainEvent): void {
    const p=event.payload as Snapshot;
    if (!p || typeof p!=='object' || Array.isArray(p)) {throw new Error('事件载荷无效');}
    const update: Snapshot={};
    switch (event.event_type) {
      case 'SNAPSHOT_RECORDED': Object.assign(update,p); break;
      case 'MATRIX_TRANSFORMED':
      case 'BASIS_DRAGGED': update.matrixState=p.matrixState || p as MatrixState; break;
      case 'CANVAS_VIEWPORT_CHANGED': update.canvasView=p.canvasView || p as CanvasView; break;
      case 'COGNITIVE_STAGE_ADVANCED': update.scaffoldingState=p.scaffoldingState || p as Scaffolding; break;
      case 'SESSION_RECORDED': {
        const record=event.payload as AuditRecord;
        if (typeof record.trace_id!=='string' || typeof record.query!=='string') {throw new Error('会话审计格式无效');}
        this.view.sessionAuditList.unshift(copy(record)); break;
      }
    }
    validateSnapshot(update);
    if (update.matrixState) {this.view.matrixHUD=matrixHUD(update.matrixState);}
    if (update.canvasView) {Object.assign(this.view.canvasGraphics,copy(update.canvasView));}
    if (update.scaffoldingState) {Object.assign(this.view.cognitiveMastery,copy(update.scaffoldingState));}
    this.view.version=event.version;
  }
  snapshot(): Projection {return copy(this.view);}
}

export class TrajectoryRecorder {
  private events: DomainEvent[]=[];
  private snapshots: Snapshot[]=[];
  private index: number=-1;
  private projector: EventProjector=new EventProjector();
  private storage?: PersistencePort;
  private cachedEventsJson: string='[';
  constructor(storage?: PersistencePort) {
    this.storage=storage;
    const raw=storage?.getItem('wenju_trajectory_archive');
    if (raw) {
      const data=JSON.parse(raw) as ArchiveData;
      // The earlier desktop archive stored the cursor and snapshots without an envelope version.
      if (data.version===undefined && Array.isArray(data.snapshots)) {
        data.version='3.0.0';
        data.eventStore=(data.eventStore || []).map((e:DomainEvent,i:number)=>{e.version=i;return e;});
      }
      this.load(data);
    }
  }
  get currentIndex(): number {return this.index;}
  current(): Snapshot | null { return this.index < 0 ? null : copy(this.snapshots[this.index]); }
  get snapshotCount(): number {return this.snapshots.length;}
  getEvents(from: number=0): DomainEvent[] {return copy(this.events.slice(from));}
  getState(): Projection {return this.projector.snapshot();}
  rebuildStateAtVersion(v: number): Projection {
    if (!Number.isInteger(v) || v< -1 || v>=this.events.length) {throw new Error('事件版本超出范围');}
    const projection=new EventProjector();
    for (let i=0;i<=v;i++) {projection.project(this.events[i]);}
    return projection.snapshot();
  }
  private commit(command: Command, snapshots: Snapshot[], index: number): DomainEvent {
    if (!command.event_type || !command.payload) {throw new Error('事件缺少类型或载荷');}
    const e: DomainEvent={aggregate_id:command.aggregate_id || 'workspace_matrix_2d',event_type:command.event_type,
      timestamp:command.timestamp ?? Date.now(),version:this.events.length,payload:copy(command.payload)};
    const test=new EventProjector();
    test.project(e);
    if (this.storage) {
      const nextJson=(this.cachedEventsJson==='[' ? '[' : this.cachedEventsJson+',')+JSON.stringify(e);
      this.storage.setItem('wenju_trajectory_archive',this.serializeWithEvents(index,snapshots,nextJson+']'));
      this.cachedEventsJson=nextJson;
    } else {
      this.cachedEventsJson=(this.cachedEventsJson==='[' ? '[' : this.cachedEventsJson+',')+JSON.stringify(e);
    }
    this.events.push(e); this.projector.project(e); this.snapshots=snapshots; this.index=index;
    return copy(e);
  }
  appendEvent(command: Command): DomainEvent {return this.commit(command,this.snapshots,this.index);}
  record(payload: Snapshot): Snapshot {
    validateSnapshot(payload);
    const snap=copy(payload);
    snap.stepIndex=this.index+1; snap.timestamp=Date.now(); snap.snapshotId='snap_'+snap.timestamp+'_'+this.events.length;
    const next=this.snapshots.slice(0,this.index+1).concat([snap]);
    this.commit({event_type:'SNAPSHOT_RECORDED',payload:snap},next,next.length-1);
    return copy(snap);
  }
  scrubTo(index: number): Snapshot | null {
    if (!Number.isInteger(index) || index<0 || index>=this.snapshots.length) {return null;}
    if (this.storage) {this.storage.setItem('wenju_trajectory_archive',this.serialize(index));}
    this.index=index; return copy(this.snapshots[index]);
  }
  undo(): Snapshot | null {return this.scrubTo(this.index-1);}
  redo(): Snapshot | null {return this.scrubTo(this.index+1);}
  recordSession(record: AuditRecord): void {
    this.appendEvent({aggregate_id:record.trace_id,event_type:'SESSION_RECORDED',payload:record});
  }
  exportToJSONL(): string {return this.getState().sessionAuditList.map((s:AuditRecord)=>JSON.stringify(s)).join('\n');}
  private serializeWithEvents(index: number, snapshots: Snapshot[], eventStoreJson: string): string {
    return '{"version":"3.0.0","exportedAt":'+Date.now()+',"currentIndex":'+index+',"snapshots":'+JSON.stringify(snapshots)+',"eventStore":'+eventStoreJson+'}';
  }
  private serialize(index: number): string {
    return this.serializeWithEvents(index,this.snapshots,this.cachedEventsJson+']');
  }
  exportJSON(): string {return this.serialize(this.index);}
  private load(data: ArchiveData, persist: boolean=false): void {
    if (!data || data.version!=='3.0.0' || !Array.isArray(data.snapshots) || !Array.isArray(data.eventStore) ||
      !Number.isInteger(data.currentIndex) || data.currentIndex<(data.snapshots.length ? 0 : -1) ||
      data.currentIndex>=data.snapshots.length) {throw new Error('轨迹归档版本或游标无效');}
    data.snapshots.forEach(validateSnapshot);
    const projector=new EventProjector();
    data.eventStore.forEach((e:DomainEvent,i:number)=>{
      if (!e || e.version!==i || !Number.isFinite(e.timestamp) || typeof e.aggregate_id!=='string' ||
          typeof e.event_type!=='string' || !e.event_type) {throw new Error('事件版本或字段无效');}
      projector.project(e);
    });
    if (persist) {this.storage?.setItem('wenju_trajectory_archive',JSON.stringify(data));}
    this.events=data.eventStore; this.snapshots=data.snapshots; this.index=data.currentIndex; this.projector=projector;
    this.cachedEventsJson=this.events.length ? '['+this.events.map((e:DomainEvent)=>JSON.stringify(e)).join(',') : '[';
  }
  importJSON(raw: string): boolean {
    let data: ArchiveData;
    try {data=JSON.parse(raw) as ArchiveData;} catch {return false;}
    try {this.load(data,true);} catch {return false;}
    return true;
  }
}
