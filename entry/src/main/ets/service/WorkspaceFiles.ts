import type { PersistencePort } from "../model/Types.ts";

const initialFiles: string[][] = [
  [
    "diamond.py",
    "def print_diamond(size=5):\n    \"\"\"绘制字符几何菱形\"\"\"\n    for i in range(size):\n        print(' ' * (size - i - 1) + '*' * (2 * i + 1))\n    for i in range(size - 2, -1, -1):\n        print(' ' * (size - i - 1) + '*' * (2 * i + 1))\n\nprint_diamond(5)\n"
  ],
  [
    "linear_kernel.js",
    "// 矩阵零空间求解快速脚本\nfunction solveKernel(a, b, c, d) {\n  const det = a * d - b * c;\n  console.log('行列式 det = ' + det);\n  if (Math.abs(det) < 1e-4) {\n    console.log('矩阵奇异降维，存在非平凡一维核空间 Null(A)');\n    return [-b, a];\n  }\n  return [0, 0];\n}\nconsole.log('特征核向量: ', solveKernel(2, 1, 1, 0.5));\n"
  ]
];

export interface FileEntry { path: string; size: number; lines: number; }
export class WorkspaceFiles {
  private files: Map<string,string> = new Map();
  private storage?: PersistencePort;
  constructor(storage?: PersistencePort) {
    this.storage=storage;
    const raw=storage?.getItem('wenju_workspace_files');
    if (raw) {
      const parsed=JSON.parse(raw) as Object;
      if (!parsed || typeof parsed!=='object' || Array.isArray(parsed)) { throw new Error('工作区归档格式无效'); }
      for (const pair of Object.entries(parsed)) {
        if (typeof pair[1]!=='string') { throw new Error('文件内容无效'); }
        this.files.set(pair[0],pair[1] as string);
      }
    } else {
      initialFiles.forEach((pair: string[])=>this.files.set(pair[0],pair[1]));
    }
  }
  list(): FileEntry[] {
    const result: FileEntry[]=[];
    this.files.forEach((value:string,path:string)=>result.push({path,size:value.length,lines:value.split(/\r?\n/).length}));
    return result;
  }
  read(path: string): string {
    const value=this.files.get(path);
    if (value===undefined) { throw new Error('工作区文件不存在'); }
    return value;
  }
  write(path: string, value: string): void {
    if (!path.trim() || /(^|\/)\.\.?(\/|$)|^\/|[:\\\x00]/.test(path)) { throw new Error('需要工作区相对路径'); }
    const next=new Map(this.files);
    next.set(path,value); this.commit(next);
  }
  delete(path: string): void {
    const next=new Map(this.files);
    if (!next.delete(path)) { throw new Error('工作区文件不存在'); }
    this.commit(next);
  }
  exportJSON(): string { return JSON.stringify(Object.fromEntries(this.files)); }
  private commit(next: Map<string,string>): void {
    this.storage?.setItem('wenju_workspace_files',JSON.stringify(Object.fromEntries(next)));
    this.files=next;
  }
}
