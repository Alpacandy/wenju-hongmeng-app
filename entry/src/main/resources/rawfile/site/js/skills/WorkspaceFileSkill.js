/**
 * 问矩 · 工作区代码文件管理技能 (WorkspaceFileSkill v1.0)
 * 深度对标 ZCode / DeepSeek Harness 代码文件生成与工作台管理
 * 职责：赋予 Agent 在工作区创建、编辑、读取与枚举代码文件的能力，支持多语言脚本持久化
 */

let BaseSkillFile;
if (typeof require !== 'undefined') {
  try { BaseSkillFile = require('./BaseSkill.js').BaseSkill; } catch (e) {}
}
if (!BaseSkillFile && typeof window !== 'undefined') {
  BaseSkillFile = window.BaseSkill;
}
if (!BaseSkillFile) {
  BaseSkillFile = class { constructor(n, d) { this.name = n; this.description = d; } };
}

class WorkspaceFileSkill extends BaseSkillFile {
  constructor() {
    super(
      'manage_workspace_file',
      '管理工作区虚拟代码文件系统（对标 ZCode 代码工作台），支持创建与编辑代码文件(write)、读取文件(read)、列出文件清单(list)以及删除文件(delete)。'
    );
    // B3 / N3：是否必须有画布（registry metadata，不进 schema、不发给模型 API）
    this.requiresCanvas = false;
    this.storageKey = 'wenju_workspace_files';
    this.memoryFiles = new Map();
    this.initDefaultFiles();
  }

  initDefaultFiles() {
    // 默认内置参考脚本
    const defaultFiles = {
      'diamond.py': `def print_diamond(size=5):
    """绘制字符几何菱形"""
    for i in range(size):
        print(' ' * (size - i - 1) + '*' * (2 * i + 1))
    for i in range(size - 2, -1, -1):
        print(' ' * (size - i - 1) + '*' * (2 * i + 1))

print_diamond(5)
`,
      'linear_kernel.js': `// 矩阵零空间求解快速脚本
function solveKernel(a, b, c, d) {
  const det = a * d - b * c;
  console.log('行列式 det = ' + det);
  if (Math.abs(det) < 1e-4) {
    console.log('矩阵奇异降维，存在非平凡一维核空间 Null(A)');
    return [-b, a];
  }
  return [0, 0];
}
console.log('特征核向量: ', solveKernel(2, 1, 1, 0.5));
`
    };

    try {
      if (typeof localStorage !== 'undefined') {
        const saved = Desktop.storage.getItem(this.storageKey);
        if (!saved) {
          Desktop.storage.setItem(this.storageKey, JSON.stringify(defaultFiles));
          for (const [k, v] of Object.entries(defaultFiles)) this.memoryFiles.set(k, v);
        } else {
          const parsed = JSON.parse(saved);
          for (const [k, v] of Object.entries(parsed)) this.memoryFiles.set(k, v);
        }
      } else {
        for (const [k, v] of Object.entries(defaultFiles)) this.memoryFiles.set(k, v);
      }
    } catch (e) {
      for (const [k, v] of Object.entries(defaultFiles)) this.memoryFiles.set(k, v);
    }
  }

  getSchema() {
    return {
      name: this.name,
      description: this.description,
      parameters: {
        type: 'object',
        properties: {
          action: {
            type: 'string',
            enum: ['write', 'read', 'list', 'delete'],
            description: '操作类型：write(新建/保存文件), read(读取文件内容), list(枚举工作区文件清单), delete(删除文件)'
          },
          filepath: {
            type: 'string',
            description: '相对文件路径，例如 "diamond.py" 或 "algorithms/matrix.js"'
          },
          content: {
            type: 'string',
            description: '待写入的代码文件文本内容 (action 为 write 时必填)'
          }
        },
        required: ['action']
      }
    };
  }

  _persist() {
    if (typeof Desktop !== 'undefined') {
      Desktop.storage.setItem(this.storageKey, JSON.stringify(Object.fromEntries(this.memoryFiles)));
    }
  }

  async execute(args, context = {}) {
    if (typeof Desktop !== 'undefined') {
      const stored = Desktop.storage.getItem(this.storageKey);
      if (stored) this.memoryFiles = new Map(Object.entries(JSON.parse(stored)));
    }
    const action = (args.action || 'list').toLowerCase();
    const filepath = (args.filepath || '').trim();
    const content = args.content ?? '';

    if (action === 'list') {
      const files = Array.from(this.memoryFiles.entries()).map(([path, text]) => ({
        path,
        size: text.length,
        lines: text.split(/\r?\n/).length,
        ext: path.split('.').pop() || 'txt'
      }));
      return {
        status: 'success',
        action: 'list',
        totalFiles: files.length,
        files
      };
    }

    if (action === 'write') {
      if (typeof content !== 'string') return { status: 'error', error: '文件内容需要文本' };
      if (!filepath) {
        return { status: 'error', error: '写入文件时 filepath 不能为空' };
      }
      this.memoryFiles.set(filepath, content);
      this._persist();
      const lines = content.split(/\r?\n/).length;
      return {
        status: 'success',
        action: 'write',
        filepath,
        size: content.length,
        lines,
        summary: `已成功在工作区创建/更新文件: ${filepath} (${lines} 行, ${content.length} 字节)`
      };
    }

    if (action === 'read') {
      if (!filepath) {
        return { status: 'error', error: '读取文件时 filepath 不能为空' };
      }
      if (!this.memoryFiles.has(filepath)) {
        return {
          status: 'error',
          error: `工作区文件不存在: ${filepath}`,
          availableFiles: Array.from(this.memoryFiles.keys())
        };
      }
      const text = this.memoryFiles.get(filepath);
      return {
        status: 'success',
        action: 'read',
        filepath,
        content: text,
        size: text.length,
        lines: text.split(/\r?\n/).length
      };
    }

    if (action === 'delete') {
      if (!filepath) {
        return { status: 'error', error: '删除文件时 filepath 不能为空' };
      }
      const existed = this.memoryFiles.delete(filepath);
      this._persist();
      return {
        status: 'success',
        action: 'delete',
        filepath,
        deleted: existed
      };
    }

    return { status: 'error', error: `未知的文件操作指令: ${action}` };
  }
}

if (typeof window !== 'undefined') {
  window.WorkspaceFileSkill = WorkspaceFileSkill;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { WorkspaceFileSkill };
}
