import type { LabBook } from '../model/Labs.ts';
import type { Artifact, ToolNode } from '../model/StudioGeometry.ts';
import type { Graphic, Message, PersistencePort } from '../model/Types.ts';
import { TrajectoryRecorder } from '../service/TrajectoryRecorder.ts';

export interface SavedTurn {
  id?: string; role: string; content: string; query?: string; images?: string[]; reasoning?: string; mode?: string;
  banner?: string; elapsed?: number; nodes?: ToolNode[]; frameIndex?: number;
}

export interface SessionFrame {
  matrix: number[];
  spaceMatrix: number[];
  dimensionMode: string;
  reference?: number[];
  artifacts: Artifact[];
  activeArtifact: number;
  stageMode: string;
  customGraphics?: Graphic[];
  ink?: number[][][];
  view?: number[];
  probe?: number[];
  graphicsTitle?: string;
  pechdtStage?: string;
  harborTick?: number;
  harborOpen?: boolean;
  labBook?: LabBook;
}

export interface WorkspaceSession extends SessionFrame {
  id: string;
  title: string;
  updatedAt: number;
  parentSessionId?: string;
  forkTurnIndex?: number;
  turns: SavedTurn[];
  historyMessages?: Message[];
  trajectory?: string;
  frames?: SessionFrame[];
  draft?: string;
  attachments?: string[];
  importedFrom?: string;
}

export interface SessionEntry {
  id: string; title: string; updatedAt: number; turnCount: number; importedFrom?: string;
}

interface SessionIndex { activeId: string; items: SessionEntry[]; }
interface LegacyIndex { activeId: string; items: WorkspaceSession[]; }
interface LegacyDialogue { turns: SavedTurn[]; artifacts: Artifact[]; active: number; stage: string; }
interface StoredItem { key: string; value: string; }
interface SessionStorage extends PersistencePort { writeBatch(items: StoredItem[], remove: string[]): void; }

const INDEX = 'wenju_session_index_v2';
const LEGACY_KEYS = ['wenju_sessions_v1', 'wenju_dialogue', 'wenju_trajectory_archive', 'wenju_space_matrix', 'wenju_canvas_ink_v1'];

function contentKey(id: string): string {
  if (typeof id !== 'string' || !/^[a-zA-Z0-9._-]{1,120}$/.test(id)) { throw new Error('实验标识无效'); }
  return 'wenju_session_v2_' + id;
}

function summary(session: WorkspaceSession): SessionEntry {
  return { id: session.id, title: session.title, updatedAt: session.updatedAt, turnCount: session.turns.length,
    importedFrom: session.importedFrom };
}

export function blankSession(id: string, title: string): WorkspaceSession {
  return { id, title, updatedAt: Date.now(), turns: [], artifacts: [], activeArtifact: -1,
    stageMode: 'canvas', matrix: [1, 0, 0, 1], spaceMatrix: [], dimensionMode: '2D' };
}

export function sessionTimeline(frame: SessionFrame, raw?: string): TrajectoryRecorder {
  const timeline = new TrajectoryRecorder();
  if (raw && !timeline.importJSON(raw)) { throw new Error('实验回放数据损坏，原记录已保留。'); }
  if (timeline.currentIndex < 0) {
    timeline.record({ matrixState: { elements: [frame.matrix.slice(0, 2), frame.matrix.slice(2)] },
      referenceMatrix: frame.reference, canvasView: { customShapes: frame.customGraphics,
        pan: frame.view?.slice(0, 2), zoom: frame.view?.[2] } });
  }
  return timeline;
}

function fromDialogue(data: string): WorkspaceSession {
  const session = blankSession('default', '主探究实验');
  const parsed = JSON.parse(data) as LegacyDialogue | SavedTurn[];
  if (Array.isArray(parsed)) {
    session.turns = parsed as SavedTurn[];
  } else {
    const dialogue = parsed as LegacyDialogue;
    if (!Array.isArray(dialogue.turns)) { throw new Error('旧对话格式无效'); }
    session.turns = dialogue.turns;
    session.artifacts = dialogue.artifacts ?? [];
    session.activeArtifact = dialogue.active ?? -1;
    session.stageMode = dialogue.stage || 'canvas';
  }
  return session;
}

function restoreLegacyBoard(session: WorkspaceSession, timeline: TrajectoryRecorder): void {
  const snap = timeline.current();
  const state = snap?.matrixState;
  if (state) {
    session.matrix = state.elements ? state.elements[0].concat(state.elements[1]) :
      [state.a as number, state.b as number, state.c as number, state.d as number];
  }
  session.reference = snap?.referenceMatrix ?? [];
  session.customGraphics = snap?.canvasView?.customShapes ?? session.customGraphics;
  if (snap?.canvasView) {
    const pan = snap.canvasView.pan ?? [0, 0];
    session.view = [pan[0], pan[1], snap.canvasView.zoom ?? 1, -0.42, 0.65];
  }
  session.trajectory = timeline.exportJSON();
}

export class SessionRepository {
  private storage: SessionStorage;
  entries: SessionEntry[] = [];
  activeId: string = '';

  constructor(storage: SessionStorage) { this.storage = storage; }

  open(): WorkspaceSession {
    const raw = this.storage.getItem(INDEX);
    if (!raw) { return this.migrate(); }
    const index = JSON.parse(raw) as SessionIndex;
    if (!Array.isArray(index.items) || !index.items.some((s: SessionEntry) => s.id === index.activeId)) {
      throw new Error('实验目录损坏，原记录已保留。');
    }
    const active = this.read(index.activeId);
    this.entries = index.items;
    this.activeId = index.activeId;
    return active;
  }

  private migrate(): WorkspaceSession {
    const raw = this.storage.getItem('wenju_sessions_v1');
    const dialogue = this.storage.getItem('wenju_dialogue');
    let all: WorkspaceSession[] = [];
    let id = '';
    if (raw) {
      const parsed = JSON.parse(raw) as LegacyIndex | WorkspaceSession[];
      if (Array.isArray(parsed)) { all = parsed as WorkspaceSession[]; }
      else { all = (parsed as LegacyIndex).items; id = (parsed as LegacyIndex).activeId; }
      if (!Array.isArray(all)) { throw new Error('旧实验目录无效，未改动原记录。'); }
    }
    if (!all.length) { all.push(dialogue ? fromDialogue(dialogue) : blankSession('default', '主探究实验')); }
    const active = all.find((s: WorkspaceSession) => s.id === id) ?? all[0];
    if (dialogue && raw) {
      const backup = fromDialogue(dialogue);
      if ((backup.turns.length || backup.artifacts.length) && !all.some((s: WorkspaceSession) =>
        JSON.stringify(s.turns) === JSON.stringify(backup.turns) && JSON.stringify(s.artifacts) === JSON.stringify(backup.artifacts))) {
        backup.id = 'recovered-' + Date.now();
        backup.title = '恢复的旧版对话';
        all.push(backup);
      }
    }
    const ink = this.storage.getItem('wenju_canvas_ink_v1');
    const space = this.storage.getItem('wenju_space_matrix');
    if (ink) { active.ink = JSON.parse(ink) as number[][][]; }
    if (space) {
      const saved = JSON.parse(space) as number[];
      if (!Array.isArray(saved) || saved.length !== 9 || !saved.every(Number.isFinite)) { throw new Error('旧版三维数据无效'); }
      if (!active.spaceMatrix?.length) { active.spaceMatrix = saved; }
      else if (!all.some((s: WorkspaceSession) => JSON.stringify(s.spaceMatrix) === JSON.stringify(saved))) {
        const extra = blankSession('space-' + Date.now(), '恢复的三维实验');
        extra.spaceMatrix = saved;
        extra.dimensionMode = '3D';
        all.push(extra);
      }
    }
    const timeline = new TrajectoryRecorder(this.storage);
    if (timeline.snapshotCount > 0 || timeline.getEvents().length > 0) {
      const board = blankSession('legacy-' + Date.now(), '旧版公共回放');
      restoreLegacyBoard(board, timeline);
      // A shared legacy timeline may belong to a different experiment. Keep both when ownership is ambiguous.
      if (raw && timeline.snapshotCount > 0 && board.matrix.some((n: number, i: number) => n !== active.matrix[i])) { all.push(board); }
      else { restoreLegacyBoard(active, timeline); }
    }
    const ids = new Set<string>();
    for (const session of all) {
      if (ids.has(session.id) || !Array.isArray(session.turns) || !Array.isArray(session.artifacts)) {
        throw new Error('旧实验数据不完整，未改动原记录。');
      }
      ids.add(session.id);
      if (!session.spaceMatrix) { session.spaceMatrix = []; }
      if (!session.trajectory) { session.trajectory = sessionTimeline(session).exportJSON(); }
    }
    this.commit(all, active.id, '', LEGACY_KEYS);
    return active;
  }

  read(id: string): WorkspaceSession {
    const body = this.storage.getItem(contentKey(id));
    if (!body) { throw new Error('找不到该实验的本地记录。'); }
    const result = JSON.parse(body) as WorkspaceSession;
    if (result.id !== id || !Array.isArray(result.turns) || !Array.isArray(result.artifacts)) {
      throw new Error('实验内容不完整，原记录已保留。');
    }
    return result;
  }

  // Update the directory last, publishing the new in-memory selection only after the database commits.
  commit(changed: WorkspaceSession[], activeId: string, deletedId: string = '', remove: string[] = []): void {
    const entries = this.entries.filter((item: SessionEntry) => item.id !== deletedId);
    const writes: StoredItem[] = [];
    for (const session of changed) {
      const pos = entries.findIndex((entry: SessionEntry) => entry.id === session.id);
      if (pos >= 0) { entries[pos] = summary(session); }
      else if (remove.length) { entries.push(summary(session)); }
      else { entries.unshift(summary(session)); }
      writes.push({ key: contentKey(session.id), value: JSON.stringify(session) });
    }
    if (!entries.some((entry: SessionEntry) => entry.id === activeId)) { throw new Error('请选择有效的实验。'); }
    const directory: SessionIndex = { activeId, items: entries };
    writes.push({ key: INDEX, value: JSON.stringify(directory) });
    this.storage.writeBatch(writes, deletedId ? [contentKey(deletedId)] : remove);
    this.entries = entries;
    this.activeId = activeId;
  }
}
