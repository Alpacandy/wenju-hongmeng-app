import type { Artifact } from '../model/StudioGeometry.ts';
import type { Graphic, ArtifactVersion } from '../model/Types.ts';
import { cleanLabs } from '../model/Labs.ts';
import { analyze } from '../model/Matrix.ts';
import type { Snapshot, DomainEvent } from '../service/TrajectoryRecorder.ts';
import { blankSession, sessionTimeline } from './SessionRepository.ts';
import type { SavedTurn, SessionFrame, WorkspaceSession } from './SessionRepository.ts';

interface PackTimeline {
  version: string;
  snapshots: Snapshot[];
  currentIndex: number;
  eventStore: DomainEvent[];
}
interface Pack {
  format: string;
  title: string;
  board: SessionFrame;
  turns: SavedTurn[];
  frames: SessionFrame[];
  replay: PackTimeline;
}
const FORMAT = 'wenju-experiment/1';
const MAX_BYTES = 32 * 1024 * 1024;
function check(valid: boolean, field: string): void {
  if (!valid) { throw new Error('实验包无效，请检查' + field + '。'); }
}
function sizeLimit(raw: string): void {
  let bytes = 0;
  for (let i = 0; i < raw.length; i++) {
    const c = raw.charCodeAt(i);
    bytes += c <= 127 ? 1 : c <= 2047 ? 2 : 3;
    if (c >= 0xd800 && c <= 0xdbff && raw.charCodeAt(i + 1) >= 0xdc00 && raw.charCodeAt(i + 1) <= 0xdfff) {
      bytes++; i++;
    }
    if (bytes > MAX_BYTES) { throw new Error('实验包超过 32 MiB，请减少附件或单独导出轨迹。'); }
  }
}
function vector(v: number[], n: number): boolean {
  return Array.isArray(v) && v.length === n && v.every(Number.isFinite);
}
function picture(url: string): void {
  if (typeof url !== 'string' || !/^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(url)) {
    throw new Error('实验包只支持内嵌的 PNG、JPEG、GIF 或 WebP。请先把外部图片保存并导入。');
  }
  const start = url.indexOf(',') + 1;
  check((url.length - start) % 4 === 0 && (url.startsWith('iVBORw0KGgo',start) || url.startsWith('/9j/',start) ||
    url.startsWith('R0lGOD', start) || url.startsWith('UklGR', start)), '图片内容');
}
function graphics(shapes: Graphic[]): void {
  check(Array.isArray(shapes), '画布图形');
  for (const shape of shapes) {
    check(!!shape && typeof shape.type === 'string', '图形类型');
    if (shape.url !== undefined && shape.url !== '') { picture(shape.url); }
    if (shape.vertices !== undefined) {
      check(Array.isArray(shape.vertices) && shape.vertices.every((v: number[]) => vector(v,2) || vector(v,3)), '图形顶点');
    }
    if (shape.domain !== undefined) { check(vector(shape.domain, 2), '图形定义域'); }
    for (const n of [shape.centerX,shape.centerY,shape.width,shape.height,shape.radius]) {
      check(n === undefined || Number.isFinite(n), '图形坐标');
    }
    for (const s of [shape.label,shape.fillColor,shape.strokeColor,shape.glowColor,shape.expression]) {
      check(s === undefined || typeof s === 'string', '图形说明');
    }
  }
}
function artwork(a: Artifact): void {
  check(!!a && typeof a.title === 'string' && typeof a.resolution === 'string' && typeof a.url === 'string', '作品');
  if (a.url) { picture(a.url); }
  if (a.overlayUrl !== undefined && a.overlayUrl !== '') { picture(a.overlayUrl); }
  if (a.code !== undefined) { check(typeof a.code === 'string' && typeof a.language === 'string', '作品代码'); }
  if (a.bounds !== undefined) { check(vector(a.bounds,4), '作品范围'); }
  if (a.alignment !== undefined) { check(vector(a.alignment,3), '作品对齐'); }
  if (a.versions !== undefined) {
    check(Array.isArray(a.versions) && a.versions.every((v: ArtifactVersion) =>
      !!v && typeof v.code === 'string' && typeof v.language === 'string' && typeof v.title === 'string' && Number.isFinite(v.createdAt)), '作品版本');
    const index = a.activeVersion ?? 0;
    check(Number.isInteger(index) && index >= 0 && index < a.versions.length, '当前作品版本');
  }
}
function board(f: SessionFrame): SessionFrame {
  check(!!f && vector(f.matrix,4) && (vector(f.spaceMatrix,0) || vector(f.spaceMatrix,9)), '矩阵');
  analyze(f.matrix);
  if (f.reference !== undefined && !vector(f.reference,0)) { analyze(f.reference); }
  check(['2D','3D'].includes(f.dimensionMode) && ['canvas','artifact','overlay'].includes(f.stageMode), '画布模式');
  if (f.pechdtStage !== undefined) { check(['IDLE','PERCEIVE','ENGAGE','CHALLENGE','DECONSTRUCT','CONFLICT'].includes(f.pechdtStage), '探究阶段'); }
  check(Array.isArray(f.artifacts) && Number.isInteger(f.activeArtifact) &&
    f.activeArtifact >= -1 && f.activeArtifact < f.artifacts.length, '作品序号');
  f.artifacts.forEach(artwork);
  if (f.ink !== undefined) {
    check(Array.isArray(f.ink) && f.ink.every((stroke: number[][]) => Array.isArray(stroke) && stroke.length > 0 &&
      stroke.every((point: number[]) => vector(point, 2))), '画笔笔迹');
  }
  if (f.view !== undefined) { check(vector(f.view, 5) && f.view[2] > 0, '视角'); }
  if (f.probe !== undefined) { check(vector(f.probe, 2), '探针'); }
  if (f.harborTick !== undefined) { check(Number.isInteger(f.harborTick) && Math.abs(f.harborTick) <= 40, '靠岸位置'); }
  if (f.harborOpen !== undefined) { check(typeof f.harborOpen === 'boolean', '航线视图'); }
  if (f.graphicsTitle !== undefined) { check(typeof f.graphicsTitle === 'string', '图形标题'); }
  if (f.customGraphics !== undefined) { graphics(f.customGraphics); }
  // Only the shareable board is copied, never the session's model history or unsent draft.
  return {matrix:f.matrix, reference:f.reference, spaceMatrix:f.spaceMatrix, dimensionMode:f.dimensionMode,
    artifacts:f.artifacts, activeArtifact:f.activeArtifact, stageMode:f.stageMode, ink:f.ink, view:f.view,
    labBook:f.labBook!==undefined?cleanLabs(f.labBook):undefined,
    probe:f.probe, harborTick:f.harborTick, harborOpen:f.harborOpen, customGraphics:f.customGraphics,
    graphicsTitle:f.graphicsTitle, pechdtStage:f.pechdtStage};
}
function visibleTurn(t: SavedTurn, frameCount: number): SavedTurn {
  check(!!t && ['user','assistant'].includes(t.role) && typeof t.content === 'string', '对话');
  for (const v of [t.query, t.mode, t.id]) { check(v === undefined || typeof v === 'string', '消息内容'); }
  if (t.frameIndex !== undefined) {
    check(Number.isInteger(t.frameIndex) && t.frameIndex >= 0 && t.frameIndex < frameCount, '消息对应的画布');
  }
  if (t.images !== undefined) { check(Array.isArray(t.images) && t.images.length <= 3, '消息附图'); t.images.forEach(picture); }
  return {id:t.id, role:t.role, content:t.content, query:t.query, images:t.images, mode:t.mode, frameIndex:t.frameIndex};
}
function replay(data: PackTimeline): PackTimeline {
  check(!!data && data.version === '3.0.0' && Array.isArray(data.snapshots) && data.snapshots.length>0 &&
    Array.isArray(data.eventStore), '回放轨迹');
  for (const s of data.snapshots) {
    check(!!s && !!s.matrixState, '回放快照');
    if (s.canvasView?.customShapes !== undefined) { graphics(s.canvasView.customShapes); }
  }
  const events: DomainEvent[] = [];
  data.snapshots.forEach((s: Snapshot, i: number) => {
    events.push({event_type:'SNAPSHOT_RECORDED', version:i, aggregate_id:'workspace_matrix_2d', timestamp:s.timestamp ?? 0, payload:s});
  });
  return {version:'3.0.0', snapshots:data.snapshots, currentIndex:data.currentIndex, eventStore:events};
}

export function encodeExperiment(s: WorkspaceSession): string {
  if (!s.trajectory) { throw new Error('当前实验没有回放数据。'); }
  const frames = (s.frames ?? []).map(board);
  const pack: Pack = {format:FORMAT, title:s.title, board:board(s), frames,
    turns:s.turns.map((t: SavedTurn) => visibleTurn(t, frames.length)), replay:replay(JSON.parse(s.trajectory) as PackTimeline)};
  const raw = JSON.stringify(pack);
  sizeLimit(raw);
  return raw;
}

// A content tag identifies repeated copies of the same local file. It is not an authentication check.
function importTag(raw: string): string {
  let value = 2166136261;
  for (let i=0; i<raw.length; i++) { value = Math.imul(value ^ raw.charCodeAt(i), 16777619); }
  return 'pack1-' + raw.length + '-' + (value >>> 0).toString(16);
}
export function decodeExperiment(raw: string, id: string): WorkspaceSession {
  sizeLimit(raw);
  const data = JSON.parse(raw) as Pack;
  check(!!data && data.format === FORMAT && typeof data.title === 'string' && !!data.title.trim() &&
    Array.isArray(data.turns) && Array.isArray(data.frames), '问矩实验包版本和目录');
  const frame = board(data.board);
  const s = blankSession(id, data.title);
  s.matrix = frame.matrix; s.spaceMatrix = frame.spaceMatrix; s.reference = frame.reference;
  s.dimensionMode = frame.dimensionMode; s.ink = frame.ink; s.view = frame.view; s.probe = frame.probe;
  s.labBook = frame.labBook;
  s.harborTick = frame.harborTick; s.harborOpen = frame.harborOpen; s.graphicsTitle = frame.graphicsTitle;
  s.customGraphics = frame.customGraphics; s.pechdtStage = frame.pechdtStage;
  s.artifacts = frame.artifacts; s.activeArtifact = frame.activeArtifact;
  // Opening a transferred experiment must never automatically run a shared code artifact.
  s.stageMode = 'canvas';
  s.frames = data.frames.map(board);
  s.turns = data.turns.map((t: SavedTurn, i: number) => {
    const turn = visibleTurn(t, data.frames.length);
    turn.id = id + '-m' + i;
    return turn;
  });
  const timeline = sessionTimeline(s, JSON.stringify(replay(data.replay)));
  const state = timeline.current()?.matrixState;
  const current = state?.elements ? state.elements[0].concat(state.elements[1]) : [state?.a,state?.b,state?.c,state?.d];
  check(s.matrix.every((n: number, i: number) => n === current[i]), '回放位置与当前矩阵');
  s.trajectory = timeline.exportJSON();
  s.importedFrom = importTag(JSON.stringify(data));
  return s;
}
