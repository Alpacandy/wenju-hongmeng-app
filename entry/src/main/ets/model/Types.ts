import type { Evidence } from './DeepSeek.ts';
export interface PersistencePort {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface NetInput { id: string; endpoint: string; credential: string; body: string; method?: string; hostedProvider?:string; }
export interface NetOutput { kind: string; id: string; data?: string; status?: number; rates?:string; backup?:string; providerStatus?:string; }
export interface TransportPort {
  send(input: NetInput, emit: (event: NetOutput) => void): Promise<void>;
  cancel(id: string): void;
}

export interface MatrixElements { a: number; b: number; c: number; d: number; }
export interface Graphic {
  type: string; centerX?: number; centerY?: number; width?: number; height?: number; vertices?: number[][];
  radius?: number; expression?: string; domain?: number[]; fillColor?: string; strokeColor?: string;
  url?: string; glowColor?: string; label?: string; explicitLabelOrigin?:boolean;
}
export interface CanvasPort {
  readMatrix(): number[];
  readReference(): number[] | null;
  readSpaceMatrix?(): number[];
  setSpaceMatrix?(matrix: number[]): Promise<void>;
  setObservation(matrix: number[], nullBasis: number[][], reference: number[] | null): Promise<void>;
  transform(matrix: number[], duration: number, highlight: string): Promise<void>;
  graphics(shapes: Graphic[], clear: boolean, title: string): Promise<void>;
  experimentCommand?(args:ToolArgs):ToolOutcome;
  inspectWorkspace?():ToolOutcome;
  renderArtifact?(args:ToolArgs):ToolOutcome;
}
export interface ArtifactVersion { code: string; language: string; title: string; createdAt: number; summary?: string; }
export interface SandboxPort { runJavaScript(code: string, timeoutMs: number): Promise<string[]>; }
export interface ToolArgs {
  matrix_b?:(number|string)[][]; claim?:string; mode?:string;
  solid_type?:string; kind?:string; reproducible_ref?:string;
  matrix_elements?: number[][]; matrix_a?: number[][]; vector_b?: number[]; target_property?: string; auto_perturb?: boolean;
  preset?: string; target_basis?: MatrixElements; highlight_subspace?: string; duration_ms?: number;
  matrix_3x3?: number[][]; preset_3d?: string;
  scene_id?:string; experiment?:string; A?:number[];B?:number[];b?:number[];v?:number[];u?:number[];
  alpha?:number;beta?:number;step?:string;t?:number;tick?:number;scene_revision?:number;
  operation_id?:string;version_id?:string;artifact_id?:string;
  shapes?: Graphic[]; clear?: boolean; title?: string; student_query?: string; target_stage?: string; check_spoiler?: boolean;
  node_id?: string; current_mastery_list?: string[]; code?: string; language?: string; timeout_ms?: number;
  image_data?: string; target_engine?: string; extraction_focus?: string; text?: string; target_language?: string;
  source_language?: string; prompt?: string; image_size?: string; action?: string; filepath?: string; content?: string;
}
export interface ToolOutcome { status: string; detail: string; code?: string; }
export function failure(code: string, detail: string = code): ToolOutcome { return {status:'error', code, detail}; }
export function success(data: Object, detail: string = ''): ToolOutcome {
  const base: ToolOutcome = {status:'success', detail};
  return Object.assign(base, data);
}
export class ServiceError extends Error {
  code: string;
  status: number;
  constructor(code: string, message: string = code, status: number = 0) {
    super(message);
    this.code = code;
    this.status = status;
  }
}
export interface ToolFunction { name: string; arguments: string; }
export interface ToolCall { id: string; type: string; function: ToolFunction; }
export interface ImageURL { url: string; }
export interface MessagePart { type: string; text?: string; image_url?: ImageURL; }
export interface Message {
  role: string; content: string | MessagePart[]; reasoning_content?: string; name?: string; tool_calls?: ToolCall[]; tool_call_id?: string;
}
export interface Completion { content: string; reasoning: string; tool_calls: ToolCall[]; webResult?: Evidence; }
export type DeltaListener = (kind: string, text: string) => void;
