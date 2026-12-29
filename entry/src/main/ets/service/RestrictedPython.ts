// Safe numeric, matrix, list, control-flow, and math-library Python subset interpreter.
// Cooperates cleanly with ArkUI via frame-stepped async yielding; has zero host/filesystem access.
export class PyList {
  items: PyValue[];
  constructor(items: PyValue[] = []) { this.items = items; }
}
export class PyFraction {
  num: number;
  den: number;
  constructor(num: number = 0, den: number = 1) {
    if (!Number.isSafeInteger(num) || !Number.isSafeInteger(den)) { throw new Error('Fraction 分子分母需为整数'); }
    if (den === 0) { throw new Error('Fraction 分母不能为零'); }
    let n = num, d = den;
    if (d < 0) { n = -n; d = -d; }
    const g = intGcd(Math.abs(n), d);
    this.num = n === 0 ? 0 : n / g;
    this.den = n === 0 ? 1 : d / g;
  }
}
export class PyNone {}
export type PyValue = number | string | boolean | PyList | PyFraction | PyNone;

function intGcd(a: number, b: number): number {
  let x = Math.abs(a), y = Math.abs(b);
  while (y !== 0) { const t = x % y; x = y; y = t; }
  return x || 1;
}

function parseFractionArgs(args: PyValue[]): PyFraction {
  if (args.length === 0) { return new PyFraction(0, 1); }
  if (args.length === 1) {
    const v = args[0];
    if (v instanceof PyFraction) { return new PyFraction(v.num, v.den); }
    if (typeof v === 'number') {
      if (Number.isSafeInteger(v)) { return new PyFraction(v, 1); }
      const s = v.toString();
      const dot = s.indexOf('.');
      if (dot >= 0 && s.indexOf('e') < 0 && s.indexOf('E') < 0) {
        const dec = Math.min(9, s.length - dot - 1);
        const den = Math.pow(10, dec);
        return new PyFraction(Math.round(v * den), den);
      }
      throw new Error('不支持无理或超限浮点直接构造 Fraction');
    }
    if (typeof v === 'string') {
      const s = v.trim();
      const slash = s.indexOf('/');
      if (slash >= 0) {
        const a = Number(s.slice(0, slash).trim()), b = Number(s.slice(slash + 1).trim());
        return new PyFraction(a, b);
      }
      if (/^[+-]?\d+$/.test(s)) { return new PyFraction(Number(s), 1); }
      const dot = /^([+-]?\d*)\.(\d+)$/.exec(s);
      if (dot) {
        const scale = Math.pow(10, Math.min(9, dot[2].length));
        return new PyFraction(Math.round(Number(s) * scale), scale);
      }
    }
    throw new Error('Fraction 参数格式无效');
  }
  if (args.length === 2) {
    const a = args[0], b = args[1];
    if (a instanceof PyFraction || b instanceof PyFraction) {
      const fa = a instanceof PyFraction ? a : new PyFraction(toInt(a), 1);
      const fb = b instanceof PyFraction ? b : new PyFraction(toInt(b), 1);
      return new PyFraction(fa.num * fb.den, fa.den * fb.num);
    }
    return new PyFraction(toInt(a), toInt(b));
  }
  throw new Error('Fraction 最多接受 2 个参数');
}

function asExactFrac(v: PyValue): PyFraction | null {
  if (v instanceof PyFraction) { return v; }
  if (typeof v === 'number' && Number.isSafeInteger(v)) { return new PyFraction(v, 1); }
  if (typeof v === 'boolean') { return new PyFraction(v ? 1 : 0, 1); }
  return null;
}

const PY_NONE: PyNone = new PyNone();
const LIMIT = 65536;
const MAX_STEPS = 250000;
const YIELD_EVERY = 2048;

interface StmtLine { indent: number; text: string; }
interface ParamSpec { name: string; fallback?: string; }
interface Procedure { params: ParamSpec[]; first: number; end: number; }
interface Token { kind: string; value: string; }

function stripCommentsAndDocstrings(source: string): StmtLine[] {
  const rawLines = source.split(/\r?\n/);
  const cleaned: StmtLine[] = [];
  let docQuote: string = '';
  for (const raw of rawLines) {
    let i = 0;
    let inQuote: string = '';
    let out = '';
    while (i < raw.length) {
      if (docQuote) {
        if (raw.slice(i, i + 3) === docQuote) { docQuote = ''; i += 3; }
        else { i++; }
        continue;
      }
      const ch = raw[i];
      if (!inQuote && (raw.slice(i, i + 3) === '"""' || raw.slice(i, i + 3) === "'''")) {
        const tri = raw.slice(i, i + 3);
        const close = raw.indexOf(tri, i + 3);
        if (close >= 0) {
          i = close + 3;
          continue;
        }
        docQuote = tri;
        i += 3;
        continue;
      }
      if (inQuote) {
        out += ch;
        if (ch === '\\' && i + 1 < raw.length) { out += raw[i + 1]; i += 2; continue; }
        if (ch === inQuote) { inQuote = ''; }
        i++;
        continue;
      }
      if (ch === '"' || ch === "'") {
        inQuote = ch;
        out += ch;
        i++;
        continue;
      }
      if (ch === '#') { break; }
      out += ch;
      i++;
    }
    const text = out.trim();
    if (text) {
      cleaned.push({ indent: raw.length - raw.trimStart().length, text });
    }
  }
  const logical: StmtLine[] = [];
  let buf = '';
  let bufIndent = 0;
  let depth = 0;
  for (const item of cleaned) {
    const lineDepth = bracketDelta(item.text);
    if (!buf) {
      buf = item.text;
      bufIndent = item.indent;
      depth = lineDepth;
    } else {
      buf += ' ' + item.text;
      depth += lineDepth;
    }
    if (depth <= 0) {
      logical.push({ indent: bufIndent, text: buf.trim() });
      buf = '';
      depth = 0;
    }
  }
  if (buf) { throw new Error('括号未闭合'); }
  return logical;
}

function bracketDelta(text: string): number {
  let d = 0;
  let q = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '\\') { i++; }
      else if (ch === q) { q = ''; }
      continue;
    }
    if (ch === '"' || ch === "'") { q = ch; continue; }
    if (ch === '(' || ch === '[') { d++; }
    else if (ch === ')' || ch === ']') { d--; }
  }
  return d;
}

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    if (ch === ' ' || ch === '\t') { i++; continue; }
    if ((ch === 'f' || ch === 'F') && i + 1 < source.length && (source[i + 1] === '"' || source[i + 1] === "'")) {
      const q = source[i + 1];
      let j = i + 2;
      while (j < source.length && source[j] !== q) {
        if (source[j] === '\\') { j += 2; }
        else { j++; }
      }
      if (j >= source.length) { throw new Error('字符串未闭合'); }
      tokens.push({ kind: 'fstr', value: source.slice(i + 2, j) });
      i = j + 1;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const q = ch;
      let j = i + 1;
      let s = '';
      while (j < source.length && source[j] !== q) {
        if (source[j] === '\\' && j + 1 < source.length) {
          const esc = source[j + 1];
          s += esc === 'n' ? '\n' : esc === 't' ? '\t' : esc;
          j += 2;
        } else {
          s += source[j];
          j++;
        }
      }
      if (j >= source.length) { throw new Error('字符串未闭合'); }
      tokens.push({ kind: 'str', value: s });
      i = j + 1;
      continue;
    }
    const two = source.slice(i, i + 2);
    if (['**', '//', '==', '!=', '<=', '>='].includes(two)) {
      tokens.push({ kind: 'op', value: two });
      i += 2;
      continue;
    }
    if ('+-*/%()<>[],.:'.includes(ch)) {
      tokens.push({ kind: 'op', value: ch });
      i++;
      continue;
    }
    if (/[0-9]/.test(ch) || (ch === '.' && i + 1 < source.length && /[0-9]/.test(source[i + 1]))) {
      const m = /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/.exec(source.slice(i));
      if (!m) { throw new Error('数字格式无效'); }
      tokens.push({ kind: 'num', value: m[0] });
      i += m[0].length;
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      const m = /^[A-Za-z_]\w*/.exec(source.slice(i));
      if (!m) { throw new Error('标识符无效'); }
      tokens.push({ kind: 'id', value: m[0] });
      i += m[0].length;
      continue;
    }
    throw new Error('不支持的字符 ' + ch);
  }
  if (tokens.length > 2048) { throw new Error('表达式过长'); }
  return tokens;
}

function isTruthy(v: PyValue): boolean {
  if (typeof v === 'boolean') { return v; }
  if (typeof v === 'number') { return v !== 0; }
  if (typeof v === 'string') { return v.length > 0; }
  if (v instanceof PyList) { return v.items.length > 0; }
  return false;
}

function reprVal(v: PyValue): string {
  if (v instanceof PyNone) { return 'None'; }
  if (v instanceof PyFraction) { return 'Fraction(' + v.num + ', ' + v.den + ')'; }
  if (typeof v === 'boolean') { return v ? 'True' : 'False'; }
  if (typeof v === 'number') { return Object.is(v, -0) ? '0' : String(v); }
  if (typeof v === 'string') { return "'" + v.replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'"; }
  return '[' + v.items.map(reprVal).join(', ') + ']';
}

export function formatPy(v: PyValue): string {
  if (typeof v === 'string') { return v; }
  if (v instanceof PyFraction) { return v.den === 1 ? String(v.num) : v.num + '/' + v.den; }
  return reprVal(v);
}

function pyEquals(a: PyValue, b: PyValue): boolean {
  if (a instanceof PyNone || b instanceof PyNone) { return (a instanceof PyNone) && (b instanceof PyNone); }
  if (a instanceof PyFraction || b instanceof PyFraction) {
    const fa = asExactFrac(a), fb = asExactFrac(b);
    if (fa && fb) { return fa.num === fb.num && fa.den === fb.den; }
    return toNum(a) === toNum(b);
  }
  if (typeof a === 'number' && typeof b === 'number') { return a === b; }
  if (typeof a === 'boolean' && typeof b === 'boolean') { return a === b; }
  if (typeof a === 'boolean' && typeof b === 'number') { return (a ? 1 : 0) === b; }
  if (typeof a === 'number' && typeof b === 'boolean') { return a === (b ? 1 : 0); }
  if (typeof a === 'string' && typeof b === 'string') { return a === b; }
  if (a instanceof PyList && b instanceof PyList) {
    if (a.items.length !== b.items.length) { return false; }
    for (let i = 0; i < a.items.length; i++) {
      if (!pyEquals(a.items[i], b.items[i])) { return false; }
    }
    return true;
  }
  return false;
}

function toNum(v: PyValue): number {
  if (v instanceof PyFraction) { return v.num / v.den; }
  if (typeof v === 'number') { return v; }
  if (typeof v === 'boolean') { return v ? 1 : 0; }
  throw new Error('需要数值操作数');
}

function toInt(v: PyValue): number {
  const n = toNum(v);
  if (!Number.isSafeInteger(n)) { throw new Error('需要整数索引或参数'); }
  return n;
}

function deepCopyPy(v: PyValue): PyValue {
  if (v instanceof PyList) { return new PyList(v.items.map(deepCopyPy)); }
  return v;
}

function resolveIndex(idx: number, len: number): number {
  const actual = idx < 0 ? idx + len : idx;
  if (actual < 0 || actual >= len) { throw new Error('索引越界'); }
  return actual;
}

function makeRange(args: PyValue[]): number[] {
  if (!args.length || args.length > 3) { throw new Error('range 参数无效'); }
  const nums: number[] = args.map(toInt);
  const first = nums.length === 1 ? 0 : nums[0];
  const stop = nums.length === 1 ? nums[0] : nums[1];
  const step = nums.length === 3 ? nums[2] : 1;
  if (step === 0) { throw new Error('range 步长为零'); }
  const out: number[] = [];
  for (let n = first; step > 0 ? n < stop : n > stop; n += step) {
    out.push(n);
    if (out.length > 10000) { throw new Error('range 长度超过安全上限'); }
  }
  return out;
}

interface ExecFrame {
  kind: string;
  pc: number;
  end: number;
  expectedIndent?: number;
  vars: Map<string, PyValue>;
  depth: number;
  iterItems?: PyValue[];
  iterIdx?: number;
  targets?: string[];
  bodyStart?: number;
  bodyEnd?: number;
  condExpr?: string;
}

class ControlBreak {
  kind: string;
  value?: PyValue;
  constructor(kind: string, value?: PyValue) { this.kind = kind; this.value = value; }
}

class PyInterpreter {
  lines: StmtLine[];
  deadline: number;
  steps: number = 0;
  outputSize: number = 0;
  output: string[] = [];
  functions: Map<string, Procedure> = new Map();
  globals: Map<string, PyValue> = new Map();
  stack: ExecFrame[] = [];
  mathAllowed: boolean = false;
  fractionsAllowed: boolean = false;
  itertoolsAllowed: boolean = false;
  moduleAliases: Map<string, string> = new Map();
  exportedNames: Map<string, string> = new Map();

  constructor(lines: StmtLine[], timeoutMs: number) {
    this.lines = lines;
    this.deadline = Date.now() + timeoutMs;
    this.stack.push({ kind: 'module', pc: 0, end: lines.length, expectedIndent: lines.length ? lines[0].indent : undefined, vars: this.globals, depth: 0 });
  }

  private tick(): void {
    if (++this.steps > MAX_STEPS || Date.now() >= this.deadline) {
      throw new Error('Python 计算超时');
    }
  }

  evalExpr(exprSource: string, vars: Map<string, PyValue>, depth: number): PyValue {
    const parser = new PyExpr(tokenize(exprSource), vars, this, depth);
    const val = parser.parseOr();
    if (!parser.isAtEnd()) { throw new Error('表达式语法错误'); }
    return val;
  }

  evalTupleOrExpr(exprSource: string, vars: Map<string, PyValue>, depth: number): PyValue {
    const parser = new PyExpr(tokenize(exprSource), vars, this, depth);
    const first = parser.parseOr();
    if (parser.isAtEnd()) { return first; }
    const items: PyValue[] = [first];
    while (!parser.isAtEnd()) {
      if (parser.peekValue() !== ',') { throw new Error('表达式语法错误'); }
      parser.advance();
      if (parser.isAtEnd()) { break; }
      items.push(parser.parseOr());
    }
    return new PyList(items);
  }

  evalValues(exprSource: string, vars: Map<string, PyValue>, depth: number): PyValue[] {
    const parser = new PyExpr(tokenize(exprSource), vars, this, depth);
    const items: PyValue[] = [];
    while (!parser.isAtEnd()) {
      items.push(parser.parseOr());
      if (!parser.isAtEnd()) {
        if (parser.peekValue() !== ',') { throw new Error('表达式语法错误'); }
        parser.advance();
      }
    }
    return items;
  }

  callBuiltinOrFn(name: string, args: PyValue[], vars: Map<string, PyValue>, depth: number): PyValue {
    if (name === 'print') {
      const s = args.map(formatPy).join(' ');
      this.outputSize += s.length + 1;
      if (this.outputSize > LIMIT) { throw new Error('输出过长'); }
      this.output.push(s);
      return PY_NONE;
    }
    if (['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'abs', 'fabs', 'exp', 'log', 'log10', 'sqrt', 'floor', 'ceil'].includes(name)) {
      if (args.length !== 1) { throw new Error(name + ' 需要 1 个参数'); }
      const x = toNum(args[0]);
      let r: number;
      switch (name) {
        case 'sin': r = Math.sin(x); break;
        case 'cos': r = Math.cos(x); break;
        case 'tan': r = Math.tan(x); break;
        case 'asin': r = Math.asin(x); break;
        case 'acos': r = Math.acos(x); break;
        case 'atan': r = Math.atan(x); break;
        case 'abs':
        case 'fabs': r = Math.abs(x); break;
        case 'exp': r = Math.exp(x); break;
        case 'log': r = Math.log(x); break;
        case 'log10': r = Math.log10(x); break;
        case 'sqrt': r = Math.sqrt(x); break;
        case 'floor': r = Math.floor(x); break;
        default: r = Math.ceil(x); break;
      }
      if (!Number.isFinite(r)) { throw new Error('计算结果不是有限实数'); }
      return r;
    }
    if (name === 'atan2' || name === 'pow' || name === 'hypot') {
      if (args.length !== 2) { throw new Error(name + ' 需要 2 个参数'); }
      const a = toNum(args[0]), b = toNum(args[1]);
      const r = name === 'atan2' ? Math.atan2(a, b) : name === 'hypot' ? Math.hypot(a, b) : Math.pow(a, b);
      if (!Number.isFinite(r)) { throw new Error('计算结果不是有限实数'); }
      return r;
    }
    if (name === 'isqrt') {
      if (args.length !== 1) { throw new Error('isqrt 需要 1 个参数'); }
      const x = toInt(args[0]);
      if (x < 0) { throw new Error('isqrt 参数必须非负'); }
      return Math.floor(Math.sqrt(x));
    }
    if (name === 'gcd') {
      if (args.length !== 2) { throw new Error('gcd 需要 2 个参数'); }
      let a = Math.abs(toInt(args[0])), b = Math.abs(toInt(args[1]));
      while (b !== 0) { const t = a % b; a = b; b = t; }
      return a;
    }
    if (name === 'round') {
      if (args.length < 1 || args.length > 2) { throw new Error('round 参数无效'); }
      const x = toNum(args[0]);
      const digits = args.length === 2 ? toInt(args[1]) : 0;
      const scale = Math.pow(10, digits);
      return digits === 0 ? Math.round(x) : Math.round(x * scale) / scale;
    }
    if (name === 'len') {
      if (args.length !== 1) { throw new Error('len 需要 1 个参数'); }
      if (args[0] instanceof PyList) { return (args[0] as PyList).items.length; }
      if (typeof args[0] === 'string') { return (args[0] as string).length; }
      throw new Error('对象不支持 len');
    }
    if (name === 'range') {
      return new PyList(makeRange(args));
    }
    if (name === 'list') {
      if (args.length === 0) { return new PyList([]); }
      if (args.length === 1 && args[0] instanceof PyList) { return new PyList((args[0] as PyList).items.slice()); }
      if (args.length === 1 && typeof args[0] === 'string') {
        const chars: PyValue[] = [];
        for (const ch of (args[0] as string)) { chars.push(ch); }
        return new PyList(chars);
      }
      throw new Error('list 参数无效');
    }
    if (name === 'sum') {
      if (args.length < 1 || !(args[0] instanceof PyList)) { throw new Error('sum 需要列表参数'); }
      let acc = args.length >= 2 ? toNum(args[1]) : 0;
      for (const it of (args[0] as PyList).items) { acc += toNum(it); }
      return acc;
    }
    if (name === 'min' || name === 'max') {
      let arr: PyValue[] = [];
      if (args.length === 1 && args[0] instanceof PyList) { arr = (args[0] as PyList).items; }
      else { arr = args; }
      if (!arr.length) { throw new Error(name + ' 参数为空'); }
      let best = toNum(arr[0]);
      for (let i = 1; i < arr.length; i++) {
        const cur = toNum(arr[i]);
        best = name === 'min' ? Math.min(best, cur) : Math.max(best, cur);
      }
      return best;
    }
    if (name === 'int') {
      if (args.length !== 1) { throw new Error('int 需要 1 个参数'); }
      const v = args[0];
      if (typeof v === 'number') { return Math.trunc(v); }
      if (typeof v === 'boolean') { return v ? 1 : 0; }
      if (typeof v === 'string') { const n = parseInt(v, 10); if (!Number.isFinite(n)) { throw new Error('无法转换为整数'); } return n; }
      throw new Error('无法转换为整数');
    }
    if (name === 'float') {
      if (args.length !== 1) { throw new Error('float 需要 1 个参数'); }
      const v = args[0];
      if (typeof v === 'number') { return v; }
      if (typeof v === 'boolean') { return v ? 1.0 : 0.0; }
      if (typeof v === 'string') { const n = Number(v); if (!Number.isFinite(n)) { throw new Error('无法转换为浮点数'); } return n; }
      throw new Error('无法转换为浮点数');
    }
    if (name === 'str') { return args.length === 0 ? '' : formatPy(args[0]); }
    if (name === 'bool') { return args.length === 0 ? false : isTruthy(args[0]); }
    if (name === 'enumerate') {
      if (args.length < 1 || !(args[0] instanceof PyList)) { throw new Error('enumerate 需要列表参数'); }
      const start = args.length >= 2 ? toInt(args[1]) : 0;
      const out: PyValue[] = [];
      const src = (args[0] as PyList).items;
      for (let i = 0; i < src.length; i++) { out.push(new PyList([start + i, src[i]])); }
      return new PyList(out);
    }
    if (name === 'zip') {
      if (!args.length || args.some((a: PyValue) => !(a instanceof PyList))) { throw new Error('zip 需要列表参数'); }
      let n = Infinity;
      for (const a of args) { n = Math.min(n, (a as PyList).items.length); }
      const out: PyValue[] = [];
      for (let i = 0; i < n; i++) {
        const tuple: PyValue[] = [];
        for (const a of args) { tuple.push((a as PyList).items[i]); }
        out.push(new PyList(tuple));
      }
      return new PyList(out);
    }
    if (name === 'sorted' || name === 'reversed') {
      if (args.length !== 1 || !(args[0] instanceof PyList)) { throw new Error(name + ' 需要列表参数'); }
      const cp = (args[0] as PyList).items.slice();
      if (name === 'reversed') { cp.reverse(); return new PyList(cp); }
      cp.sort((a: PyValue, b: PyValue) => toNum(a) - toNum(b));
      return new PyList(cp);
    }
    if (name === 'any' || name === 'all') {
      if (args.length !== 1 || !(args[0] instanceof PyList)) { throw new Error(name + ' 需要列表参数'); }
      const items = (args[0] as PyList).items;
      return name === 'any' ? items.some(isTruthy) : items.every(isTruthy);
    }
    if (name === 'Fraction' || name === '__frac__') {
      return parseFractionArgs(args);
    }
    if (name === '__it_product__') {
      const lists = args.map((a: PyValue) => {
        if (a instanceof PyList) { return a.items; }
        throw new Error('product 需要列表/range 参数');
      });
      let acc: PyValue[][] = [[]];
      for (const pool of lists) {
        const next: PyValue[][] = [];
        for (const prefix of acc) {
          for (const item of pool) {
            next.push(prefix.concat([item]));
            if (next.length > LIMIT) { throw new Error('组合数量超出安全上限'); }
          }
        }
        acc = next;
      }
      return new PyList(acc.map((row: PyValue[]) => new PyList(row)));
    }
    if (name === '__it_permutations__') {
      if (!args.length || args.length > 2 || !(args[0] instanceof PyList)) { throw new Error('permutations 参数无效'); }
      const src = (args[0] as PyList).items;
      const r = args.length === 2 ? toInt(args[1]) : src.length;
      if (r < 0 || r > src.length) { return new PyList([]); }
      const out: PyValue[] = [];
      const used: boolean[] = src.map(() => false);
      const cur: PyValue[] = [];
      const dfs = (): void => {
        if (cur.length === r) {
          out.push(new PyList(cur.slice()));
          if (out.length > LIMIT) { throw new Error('排列数量超出安全上限'); }
          return;
        }
        for (let i = 0; i < src.length; i++) {
          if (used[i]) { continue; }
          used[i] = true; cur.push(src[i]); dfs(); cur.pop(); used[i] = false;
        }
      };
      dfs();
      return new PyList(out);
    }
    if (name === '__it_combinations__') {
      if (args.length !== 2 || !(args[0] instanceof PyList)) { throw new Error('combinations 参数无效'); }
      const src = (args[0] as PyList).items;
      const r = toInt(args[1]);
      if (r < 0 || r > src.length) { return new PyList([]); }
      const out: PyValue[] = [];
      const cur: PyValue[] = [];
      const dfs = (startIdx: number): void => {
        if (cur.length === r) {
          out.push(new PyList(cur.slice()));
          if (out.length > LIMIT) { throw new Error('组合数量超出安全上限'); }
          return;
        }
        for (let i = startIdx; i < src.length; i++) {
          cur.push(src[i]); dfs(i + 1); cur.pop();
        }
      };
      dfs(0);
      return new PyList(out);
    }
    if (name === '__it_chain__') {
      const out: PyValue[] = [];
      for (const a of args) {
        if (!(a instanceof PyList)) { throw new Error('chain 需要列表参数'); }
        for (const item of (a as PyList).items) {
          out.push(item);
          if (out.length > LIMIT) { throw new Error('列表长度超出安全上限'); }
        }
      }
      return new PyList(out);
    }
    if (name === '__it_repeat__') {
      if (args.length !== 2) { throw new Error('repeat 需要指定重复次数 repeat(val, times)'); }
      const count = toInt(args[1]);
      if (count < 0 || count > LIMIT) { throw new Error('repeat 次数超出安全上限'); }
      const out: PyValue[] = [];
      for (let i = 0; i < count; i++) { out.push(deepCopyPy(args[0])); }
      return new PyList(out);
    }
    const mapped = this.exportedNames.get(name);
    if (mapped) { return this.callBuiltinOrFn(mapped, args, vars, depth); }
    const proc = this.functions.get(name);
    if (!proc) { throw new Error('不支持的函数 ' + name); }
    if (depth >= 32) { throw new Error('调用嵌套过深'); }
    if (args.length > proc.params.length) { throw new Error(name + ' 参数过多'); }
    const local = new Map<string, PyValue>(this.globals);
    for (let i = 0; i < proc.params.length; i++) {
      const p = proc.params[i];
      if (i < args.length) { local.set(p.name, args[i]); }
      else if (p.fallback !== undefined) { local.set(p.name, this.evalExpr(p.fallback, vars, depth + 1)); }
      else { throw new Error(name + ' 缺少参数 ' + p.name); }
    }
    return this.runFunctionBody(proc.first, proc.end, local, depth + 1);
  }

  private runFunctionBody(first: number, end: number, vars: Map<string, PyValue>, depth: number): PyValue {
    const savedLength = this.stack.length;
    this.stack.push({ kind: 'fn', pc: first, end, expectedIndent: this.lines[first].indent, vars, depth });
    try {
      while (this.stack.length > savedLength) {
        this.step();
      }
      return PY_NONE;
    } catch (sig) {
      while (this.stack.length > savedLength) { this.stack.pop(); }
      if (sig instanceof ControlBreak && sig.kind === 'return') {
        return sig.value === undefined ? PY_NONE : sig.value;
      }
      throw sig as Error;
    }
  }

  step(): boolean {
    if (!this.stack.length) { return false; }
    this.tick();
    const frame = this.stack[this.stack.length - 1];
    if (frame.kind === 'for') {
      const items = frame.iterItems as PyValue[];
      const idx = frame.iterIdx ?? 0;
      if (idx >= items.length) {
        this.stack.pop();
        return this.stack.length > 0;
      }
      frame.iterIdx = idx + 1;
      const targets = frame.targets as string[];
      const cur = items[idx];
      if (targets.length === 1) {
        frame.vars.set(targets[0], cur);
      } else {
        if (!(cur instanceof PyList) || cur.items.length !== targets.length) {
          throw new Error('循环解包元素数量不匹配');
        }
        for (let k = 0; k < targets.length; k++) { frame.vars.set(targets[k], cur.items[k]); }
      }
      this.stack.push({
        kind: 'loop_body',
        pc: frame.bodyStart as number,
        end: frame.bodyEnd as number,
        expectedIndent: this.lines[frame.bodyStart as number].indent,
        vars: frame.vars,
        depth: frame.depth
      });
      return true;
    }
    if (frame.kind === 'while') {
      const ok = isTruthy(this.evalExpr(frame.condExpr as string, frame.vars, frame.depth));
      if (!ok) {
        this.stack.pop();
        return this.stack.length > 0;
      }
      this.stack.push({
        kind: 'loop_body',
        pc: frame.bodyStart as number,
        end: frame.bodyEnd as number,
        expectedIndent: this.lines[frame.bodyStart as number].indent,
        vars: frame.vars,
        depth: frame.depth
      });
      return true;
    }
    if (frame.pc >= frame.end) {
      this.stack.pop();
      return this.stack.length > 0;
    }

    const i = frame.pc;
    const line = this.lines[i];
    const text = line.text;
    if (frame.expectedIndent !== undefined && line.indent !== frame.expectedIndent) {
      throw new Error('缩进不匹配');
    }

    if (text === 'pass') { frame.pc++; return true; }
    if (text === 'break') {
      while (this.stack.length > 0) {
        const top = this.stack.pop() as ExecFrame;
        if (top.kind === 'for' || top.kind === 'while') { return this.stack.length > 0; }
        if (top.kind === 'fn' || top.kind === 'module') { throw new Error('break 不能用在循环外'); }
      }
      throw new Error('break 不能用在循环外');
    }
    if (text === 'continue') {
      while (this.stack.length > 0) {
        const top = this.stack[this.stack.length - 1];
        if (top.kind === 'for' || top.kind === 'while') { return true; }
        if (top.kind === 'fn' || top.kind === 'module') { throw new Error('continue 不能用在循环外'); }
        this.stack.pop();
      }
      throw new Error('continue 不能用在循环外');
    }
    if (text === 'return' || text.startsWith('return ')) {
      const expr = text === 'return' ? '' : text.slice(7).trim();
      const val = expr ? this.evalTupleOrExpr(expr, frame.vars, frame.depth) : PY_NONE;
      throw new ControlBreak('return', val);
    }

    const impAs = /^import\s+([A-Za-z_]\w*)(?:\s+as\s+([A-Za-z_]\w*))?$/.exec(text);
    const fromImp = /^from\s+([A-Za-z_]\w*)\s+import\s+(.+)$/.exec(text);
    if (impAs || fromImp) {
      const mod = impAs ? impAs[1] : (fromImp as RegExpExecArray)[1];
      if (!['math', 'fractions', 'itertools'].includes(mod)) {
        throw new Error('出于沙箱安全限制，仅允许导入 math、fractions 与 itertools 模块');
      }
      if (mod === 'math') {
        this.mathAllowed = true;
        if (impAs && impAs[2]) { this.moduleAliases.set(impAs[2], '__math__'); }
        if (/\bpi\b/.test(text)) { this.globals.set('pi', Math.PI); }
        if (/\be\b/.test(text)) { this.globals.set('e', Math.E); }
        if (/\btau\b/.test(text)) { this.globals.set('tau', 2 * Math.PI); }
      } else if (mod === 'fractions') {
        this.fractionsAllowed = true;
        if (impAs && impAs[2]) { this.moduleAliases.set(impAs[2], '__fractions__'); }
        if (fromImp) {
          for (const rawItem of splitTopCommas(fromImp[2])) {
            const mAlias = /^Fraction(?:\s+as\s+([A-Za-z_]\w*))?$/.exec(rawItem.trim());
            if (mAlias) { this.exportedNames.set(mAlias[1] || 'Fraction', '__frac__'); }
          }
        }
      } else {
        this.itertoolsAllowed = true;
        if (impAs && impAs[2]) { this.moduleAliases.set(impAs[2], '__itertools__'); }
        if (fromImp) {
          for (const rawItem of splitTopCommas(fromImp[2])) {
            const mAlias = /^(product|permutations|combinations|chain|repeat)(?:\s+as\s+([A-Za-z_]\w*))?$/.exec(rawItem.trim());
            if (mAlias) { this.exportedNames.set(mAlias[2] || mAlias[1], '__it_' + mAlias[1] + '__'); }
          }
        }
      }
      frame.pc++;
      return true;
    }

    const fn = /^def\s+([A-Za-z_]\w*)\s*\(([^)]*)\)\s*:$/.exec(text);
    if (fn) {
      const after = this.findBlockEnd(i, frame.end, line.indent);
      if (after === i + 1) { throw new Error('缺少缩进代码块'); }
      const rawParams = fn[2].trim() ? splitTopCommas(fn[2]) : [];
      const params: ParamSpec[] = rawParams.map((p: string) => {
        const eq = p.indexOf('=');
        if (eq >= 0) { return { name: p.slice(0, eq).trim(), fallback: p.slice(eq + 1).trim() }; }
        return { name: p.trim() };
      });
      this.functions.set(fn[1], { params, first: i + 1, end: after });
      frame.pc = after;
      return true;
    }

    const forMatch = /^for\s+([A-Za-z_]\w*(?:\s*,\s*[A-Za-z_]\w*)*)\s+in\s+(.+):$/.exec(text);
    if (forMatch) {
      const after = this.findBlockEnd(i, frame.end, line.indent);
      if (after === i + 1) { throw new Error('缺少缩进代码块'); }
      const iterVal = this.evalExpr(forMatch[2], frame.vars, frame.depth);
      let items: PyValue[];
      if (iterVal instanceof PyList) { items = iterVal.items.slice(); }
      else if (typeof iterVal === 'string') { items = Array.from(iterVal); }
      else { throw new Error('for 循环对象不可迭代'); }
      const targets = forMatch[1].split(',').map((s: string) => s.trim());
      frame.pc = after;
      this.stack.push({
        kind: 'for',
        pc: after,
        end: after,
        vars: frame.vars,
        depth: frame.depth + 1,
        iterItems: items,
        iterIdx: 0,
        targets,
        bodyStart: i + 1,
        bodyEnd: after
      });
      return true;
    }

    const whileMatch = /^while\s+(.+):$/.exec(text);
    if (whileMatch) {
      const after = this.findBlockEnd(i, frame.end, line.indent);
      if (after === i + 1) { throw new Error('缺少缩进代码块'); }
      frame.pc = after;
      this.stack.push({
        kind: 'while',
        pc: after,
        end: after,
        vars: frame.vars,
        depth: frame.depth + 1,
        condExpr: whileMatch[1],
        bodyStart: i + 1,
        bodyEnd: after
      });
      return true;
    }

    const ifMatch = /^if\s+(.+):$/.exec(text);
    if (ifMatch) {
      let chosenStart = -1;
      let chosenEnd = -1;
      let cursor = i;
      let firstBranch = true;
      while (cursor < frame.end && this.lines[cursor].indent === line.indent) {
        const curText = this.lines[cursor].text;
        let condExpr: string | undefined;
        let isElse = false;
        if (firstBranch) {
          condExpr = ifMatch[1];
          firstBranch = false;
        } else {
          const elifMatch = /^elif\s+(.+):$/.exec(curText);
          if (elifMatch) { condExpr = elifMatch[1]; }
          else if (/^else\s*:$/.test(curText)) { isElse = true; }
          else { break; }
        }
        const branchEnd = this.findBlockEnd(cursor, frame.end, line.indent);
        if (branchEnd === cursor + 1) { throw new Error('缺少缩进代码块'); }
        if (chosenStart < 0 && (isElse || isTruthy(this.evalExpr(condExpr as string, frame.vars, frame.depth)))) {
          chosenStart = cursor + 1;
          chosenEnd = branchEnd;
        }
        cursor = branchEnd;
        if (isElse) { break; }
      }
      frame.pc = cursor;
      if (chosenStart >= 0) {
        this.stack.push({ kind: 'block', pc: chosenStart, end: chosenEnd, expectedIndent: this.lines[chosenStart].indent, vars: frame.vars, depth: frame.depth });
      }
      return true;
    }

    frame.pc++;
    this.execSimpleStmt(text, frame.vars, frame.depth);
    return true;
  }

  private findBlockEnd(headerIdx: number, limitIdx: number, headerIndent: number): number {
    let after = headerIdx + 1;
    while (after < limitIdx && this.lines[after].indent > headerIndent) { after++; }
    if (after < limitIdx && this.lines[after].indent < headerIndent) {
      return after;
    }
    return after;
  }

  private execSimpleStmt(text: string, vars: Map<string, PyValue>, depth: number): void {
    const subAssign = parseSubscriptAssignment(text);
    if (subAssign) {
      const container = vars.get(subAssign.root);
      if (!(container instanceof PyList)) { throw new Error('不支持对非列表对象下标赋值'); }
      let cur: PyList = container;
      for (let k = 0; k < subAssign.indices.length - 1; k++) {
        const idx = resolveIndex(toInt(this.evalExpr(subAssign.indices[k], vars, depth)), cur.items.length);
        const child = cur.items[idx];
        if (!(child instanceof PyList)) { throw new Error('嵌套下标不是列表'); }
        cur = child;
      }
      const lastIdx = resolveIndex(toInt(this.evalExpr(subAssign.indices[subAssign.indices.length - 1], vars, depth)), cur.items.length);
      const rhs = this.evalTupleOrExpr(subAssign.rhs, vars, depth);
      cur.items[lastIdx] = applyAssignOp(cur.items[lastIdx], subAssign.op, rhs);
      return;
    }

    const eqPos = findTopAssignment(text);
    if (eqPos.index > 0) {
      const lhs = text.slice(0, eqPos.index).trim();
      const op = eqPos.op;
      const rhsSource = text.slice(eqPos.index + op.length).trim();
      if (op === '=' && lhs.includes(',')) {
        const names = lhs.split(',').map((s: string) => s.trim());
        if (names.some((n: string) => !/^[A-Za-z_]\w*$/.test(n))) { throw new Error('解包变量名无效'); }
        const val = this.evalTupleOrExpr(rhsSource, vars, depth);
        if (!(val instanceof PyList) || val.items.length !== names.length) {
          throw new Error('变量解包长度不匹配');
        }
        for (let k = 0; k < names.length; k++) { vars.set(names[k], val.items[k]); }
        return;
      }
      if (!/^[A-Za-z_]\w*$/.test(lhs)) { throw new Error('赋值目标无效'); }
      const rhs = this.evalTupleOrExpr(rhsSource, vars, depth);
      if (op === '=') {
        vars.set(lhs, rhs);
      } else {
        const prev = vars.get(lhs);
        if (prev === undefined) { throw new Error('未定义变量 ' + lhs); }
        vars.set(lhs, applyAssignOp(prev, op, rhs));
      }
      return;
    }

    this.evalExpr(text, vars, depth);
  }
}

interface SubAssignSpec { root: string; indices: string[]; op: string; rhs: string; }

function parseSubscriptAssignment(text: string): SubAssignSpec | null {
  const m = /^([A-Za-z_]\w*)\[/.exec(text);
  if (!m) { return null; }
  let pos = m[1].length;
  const indices: string[] = [];
  while (pos < text.length && text[pos] === '[') {
    let depth = 0;
    let q = '';
    const start = pos + 1;
    let end = -1;
    for (let i = pos; i < text.length; i++) {
      const ch = text[i];
      if (q) { if (ch === '\\') { i++; } else if (ch === q) { q = ''; } continue; }
      if (ch === '"' || ch === "'") { q = ch; continue; }
      if (ch === '[' || ch === '(') { depth++; }
      else if (ch === ']' || ch === ')') {
        depth--;
        if (depth === 0 && ch === ']') { end = i; break; }
      }
    }
    if (end < 0) { return null; }
    indices.push(text.slice(start, end));
    pos = end + 1;
  }
  if (!indices.length) { return null; }
  const rest = text.slice(pos).trim();
  const opMatch = /^(\+=|-=|\*=|\/=|\/\/=|=(?!=))\s*(.+)$/.exec(rest);
  if (!opMatch) { return null; }
  return { root: m[1], indices, op: opMatch[1], rhs: opMatch[2] };
}

function findTopAssignment(text: string): { index: number; op: string; } {
  let depth = 0;
  let q = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '\\') { i++; } else if (ch === q) { q = ''; } continue; }
    if (ch === '"' || ch === "'") { q = ch; continue; }
    if (ch === '(' || ch === '[') { depth++; continue; }
    if (ch === ')' || ch === ']') { depth--; continue; }
    if (depth === 0) {
      const three = text.slice(i, i + 3);
      if (three === '//=') { return { index: i, op: '//=' }; }
      const two = text.slice(i, i + 2);
      if (['+=', '-=', '*=', '/='].includes(two)) { return { index: i, op: two }; }
      if (ch === '=' && text[i + 1] !== '=' && (i === 0 || !'!<>'.includes(text[i - 1]))) {
        return { index: i, op: '=' };
      }
    }
  }
  return { index: -1, op: '' };
}

function applyAssignOp(lhs: PyValue, op: string, rhs: PyValue): PyValue {
  if (op === '=') { return rhs; }
  if (op === '+=' && typeof lhs === 'string' && typeof rhs === 'string') { return lhs + rhs; }
  if (op === '+=' && lhs instanceof PyList && rhs instanceof PyList) { return new PyList(lhs.items.concat(rhs.items)); }
  const a = toNum(lhs), b = toNum(rhs);
  switch (op) {
    case '+=': return checkFinite(a + b);
    case '-=': return checkFinite(a - b);
    case '*=': return checkFinite(a * b);
    case '/=': return checkFinite(a / b);
    default: return checkFinite(Math.floor(a / b));
  }
}

function checkFinite(n: number): number {
  if (!Number.isFinite(n)) { throw new Error('计算结果不是有限实数'); }
  return n;
}

function splitTopCommas(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let q = '';
  let start = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) { if (ch === '\\') { i++; } else if (ch === q) { q = ''; } continue; }
    if (ch === '"' || ch === "'") { q = ch; continue; }
    if (ch === '(' || ch === '[') { depth++; continue; }
    if (ch === ')' || ch === ']') { depth--; continue; }
    if (ch === ',' && depth === 0) {
      const part = s.slice(start, i).trim();
      if (part) { out.push(part); }
      start = i + 1;
    }
  }
  const tail = s.slice(start).trim();
  if (tail) { out.push(tail); }
  return out;
}

class PyExpr {
  private tokens: Token[];
  private at: number = 0;
  private vars: Map<string, PyValue>;
  private host: PyInterpreter | null;
  private depth: number;

  constructor(tokens: Token[], vars: Map<string, PyValue>, host: PyInterpreter | null, depth: number) {
    this.tokens = tokens;
    this.vars = vars;
    this.host = host;
    this.depth = depth;
  }

  isAtEnd(): boolean { return this.at >= this.tokens.length; }
  peekValue(): string { return this.at < this.tokens.length ? this.tokens[this.at].value : ''; }
  peekKind(): string { return this.at < this.tokens.length ? this.tokens[this.at].kind : ''; }
  advance(): Token { return this.tokens[this.at++]; }

  parseOr(): PyValue {
    let left = this.parseAnd();
    while (this.peekKind() === 'id' && this.peekValue() === 'or') {
      this.advance();
      const right = this.parseAnd();
      left = isTruthy(left) ? left : right;
    }
    return left;
  }

  private parseAnd(): PyValue {
    let left = this.parseNot();
    while (this.peekKind() === 'id' && this.peekValue() === 'and') {
      this.advance();
      const right = this.parseNot();
      left = isTruthy(left) ? right : left;
    }
    return left;
  }

  private parseNot(): PyValue {
    if (this.peekKind() === 'id' && this.peekValue() === 'not') {
      this.advance();
      return !isTruthy(this.parseNot());
    }
    return this.parseCmp();
  }

  private parseCmp(): PyValue {
    let left = this.parseAdd();
    const cmpOps = ['==', '!=', '<', '<=', '>', '>='];
    let chainedResult = true;
    let sawCmp = false;
    while (!this.isAtEnd()) {
      const val = this.peekValue();
      const kind = this.peekKind();
      let op = '';
      if (cmpOps.includes(val)) {
        this.advance();
        op = val;
      } else if (kind === 'id' && val === 'in') {
        this.advance();
        op = 'in';
      } else if (kind === 'id' && val === 'not' && this.at + 1 < this.tokens.length && this.tokens[this.at + 1].value === 'in') {
        this.advance(); this.advance();
        op = 'not in';
      } else {
        break;
      }
      sawCmp = true;
      const right = this.parseAdd();
      let ok = false;
      if (op === '==') { ok = pyEquals(left, right); }
      else if (op === '!=') { ok = !pyEquals(left, right); }
      else if (op === 'in' || op === 'not in') {
        let found = false;
        if (right instanceof PyList) { found = right.items.some((it: PyValue) => pyEquals(left, it)); }
        else if (typeof right === 'string' && typeof left === 'string') { found = right.includes(left); }
        else { throw new Error('in 操作数不可检查'); }
        ok = op === 'in' ? found : !found;
      } else {
        const a = toNum(left), b = toNum(right);
        ok = op === '<' ? a < b : op === '<=' ? a <= b : op === '>' ? a > b : a >= b;
      }
      if (!ok) { chainedResult = false; }
      left = right;
    }
    return sawCmp ? chainedResult : left;
  }

  private parseAdd(): PyValue {
    let left = this.parseMul();
    while (this.peekValue() === '+' || this.peekValue() === '-') {
      const op = this.advance().value;
      const right = this.parseMul();
      if (op === '+' && typeof left === 'string' && typeof right === 'string') {
        const joined: string = left + right;
        if (joined.length > LIMIT) { throw new Error('字符串过长'); }
        left = joined;
      } else if (op === '+' && left instanceof PyList && right instanceof PyList) {
        const merged = left.items.concat(right.items);
        if (merged.length > LIMIT) { throw new Error('列表过长'); }
        left = new PyList(merged);
      } else if (op === '+' || op === '-') {
        const fl = asExactFrac(left), fr = asExactFrac(right);
        if ((left instanceof PyFraction || right instanceof PyFraction) && fl && fr) {
          left = new PyFraction(op === '+' ? fl.num * fr.den + fr.num * fl.den : fl.num * fr.den - fr.num * fl.den, fl.den * fr.den);
        } else {
          const a = toNum(left), b = toNum(right);
          left = checkFinite(op === '+' ? a + b : a - b);
        }
      }
    }
    return left;
  }

  private parseMul(): PyValue {
    let left = this.parseUnary();
    while (['*', '/', '//', '%'].includes(this.peekValue())) {
      const op = this.advance().value;
      const right = this.parseUnary();
      if (op === '*' && (typeof left === 'string' || typeof right === 'string')) {
        const s = typeof left === 'string' ? left : String(right);
        const count = typeof left === 'number' ? left : toInt(right);
        if (typeof left === typeof right || !Number.isSafeInteger(count) || count > LIMIT || s.length * count > LIMIT) {
          throw new Error('字符串重复次数无效');
        }
        left = s.repeat(Math.max(0, count));
      } else if (op === '*' && (left instanceof PyList || right instanceof PyList)) {
        const list = left instanceof PyList ? left : (right as PyList);
        const count = left instanceof PyList ? toInt(right) : toInt(left);
        if (count < 0 || list.items.length * count > LIMIT) { throw new Error('列表重复次数无效'); }
        const out: PyValue[] = [];
        for (let i = 0; i < count; i++) {
          for (const item of list.items) { out.push(deepCopyPy(item)); }
        }
        left = new PyList(out);
      } else {
        const fl = asExactFrac(left), fr = asExactFrac(right);
        if ((left instanceof PyFraction || right instanceof PyFraction) && fl && fr && (op === '*' || op === '/' || op === '//')) {
          if (op === '*') { left = new PyFraction(fl.num * fr.num, fl.den * fr.den); }
          else if (op === '/') { left = new PyFraction(fl.num * fr.den, fl.den * fr.num); }
          else { left = Math.floor((fl.num * fr.den) / (fl.den * fr.num)); }
        } else {
          const a = toNum(left), b = toNum(right);
          switch (op) {
            case '*': left = checkFinite(a * b); break;
            case '/': left = checkFinite(a / b); break;
            case '//': left = checkFinite(Math.floor(a / b)); break;
            default: left = checkFinite(a - Math.floor(a / b) * b); break;
          }
        }
      }
    }
    return left;
  }

  private parseUnary(): PyValue {
    if (this.peekValue() === '+' || this.peekValue() === '-') {
      const op = this.advance().value;
      const raw = this.parseUnary();
      if (raw instanceof PyFraction) {
        return op === '-' ? new PyFraction(-raw.num, raw.den) : raw;
      }
      const v = toNum(raw);
      return op === '-' ? checkFinite(-v) : v;
    }
    return this.parsePower();
  }

  private parsePower(): PyValue {
    const base = this.parsePostfix();
    if (this.peekValue() === '**') {
      this.advance();
      const exp = toNum(this.parseUnary());
      return checkFinite(Math.pow(toNum(base), exp));
    }
    return base;
  }

  private parsePostfix(): PyValue {
    let val = this.parseAtom();
    while (!this.isAtEnd()) {
      const v = this.peekValue();
      if (v === '[') {
        this.advance();
        let startIdx: PyValue | null = null;
        let stopIdx: PyValue | null = null;
        let isSlice = false;
        if (this.peekValue() !== ':') { startIdx = this.parseOr(); }
        if (this.peekValue() === ':') {
          isSlice = true;
          this.advance();
          if (this.peekValue() !== ']') { stopIdx = this.parseOr(); }
        }
        if (this.advance().value !== ']') { throw new Error('下标语法缺少 ]'); }
        if (isSlice) {
          const len = val instanceof PyList ? val.items.length : typeof val === 'string' ? val.length : -1;
          if (len < 0) { throw new Error('对象不支持切片'); }
          let lo = startIdx === null ? 0 : toInt(startIdx);
          let hi = stopIdx === null ? len : toInt(stopIdx);
          if (lo < 0) { lo += len; }
          if (hi < 0) { hi += len; }
          lo = Math.max(0, Math.min(len, lo));
          hi = Math.max(0, Math.min(len, hi));
          if (val instanceof PyList) { val = new PyList(val.items.slice(lo, hi)); }
          else { val = (val as string).slice(lo, hi); }
        } else {
          const idx = toInt(startIdx as PyValue);
          if (val instanceof PyList) { val = val.items[resolveIndex(idx, val.items.length)]; }
          else if (typeof val === 'string') { val = val[resolveIndex(idx, val.length)]; }
          else { throw new Error('对象不支持下标访问'); }
        }
      } else if (v === '.') {
        this.advance();
        const attr = this.advance();
        if (attr.kind !== 'id') { throw new Error('属性名无效'); }
        if (this.peekValue() === '(') {
          const args = this.parseCallArgs();
          val = this.evalMethod(val, attr.value, args);
        } else {
          val = this.evalAttr(val, attr.value);
        }
      } else {
        break;
      }
    }
    return val;
  }

  private evalAttr(target: PyValue, attr: string): PyValue {
    if (target instanceof PyFraction) {
      if (attr === 'numerator') { return target.num; }
      if (attr === 'denominator') { return target.den; }
      throw new Error('Fraction 不支持属性 ' + attr);
    }
    if (target === '__math__') {
      if (attr === 'pi') { return Math.PI; }
      if (attr === 'e') { return Math.E; }
      if (attr === 'tau') { return 2 * Math.PI; }
      throw new Error('不支持的 math 常量 ' + attr);
    }
    throw new Error('不支持的属性 ' + attr);
  }

  private evalMethod(target: PyValue, method: string, args: PyValue[]): PyValue {
    if (target === '__math__') {
      if (!this.host) { throw new Error('当前表达式不支持 math 调用'); }
      return this.host.callBuiltinOrFn(method, args, this.vars, this.depth);
    }
    if (target === '__fractions__') {
      if (!this.host) { throw new Error('当前表达式不支持 fractions 调用'); }
      if (method !== 'Fraction') { throw new Error('fractions 不支持方法 ' + method); }
      return this.host.callBuiltinOrFn('__frac__', args, this.vars, this.depth);
    }
    if (target === '__itertools__') {
      if (!this.host) { throw new Error('当前表达式不支持 itertools 调用'); }
      if (!['product', 'permutations', 'combinations', 'chain', 'repeat'].includes(method)) {
        throw new Error('itertools 不支持方法 ' + method);
      }
      return this.host.callBuiltinOrFn('__it_' + method + '__', args, this.vars, this.depth);
    }
    if (target instanceof PyList) {
      if (method === 'append') {
        if (args.length !== 1) { throw new Error('append 需要 1 个参数'); }
        if (target.items.length >= LIMIT) { throw new Error('列表长度超出上限'); }
        target.items.push(args[0]);
        return PY_NONE;
      }
      if (method === 'pop') {
        if (!target.items.length) { throw new Error('空列表无法 pop'); }
        if (args.length === 0) { return target.items.pop() as PyValue; }
        const idx = resolveIndex(toInt(args[0]), target.items.length);
        return target.items.splice(idx, 1)[0];
      }
      if (method === 'copy') { return new PyList(target.items.slice()); }
      if (method === 'extend' && args.length === 1 && args[0] instanceof PyList) {
        const extra = (args[0] as PyList).items;
        if (target.items.length + extra.length > LIMIT) { throw new Error('列表长度超出上限'); }
        for (const item of extra) { target.items.push(item); }
        return PY_NONE;
      }
    }
    if (typeof target === 'string') {
      if (method === 'strip') { return target.trim(); }
      if (method === 'split') {
        const sep = args.length === 1 ? formatPy(args[0]) : undefined;
        const parts = sep !== undefined ? target.split(sep) : target.trim().split(/\s+/);
        return new PyList(parts);
      }
      if (method === 'join' && args.length === 1 && args[0] instanceof PyList) {
        return (args[0] as PyList).items.map(formatPy).join(target);
      }
    }
    throw new Error('不支持的方法 ' + method);
  }

  private parseCallArgs(): PyValue[] {
    if (this.advance().value !== '(') { throw new Error('需要 ('); }
    const args: PyValue[] = [];
    while (!this.isAtEnd() && this.peekValue() !== ')') {
      args.push(this.parseOr());
      if (this.peekValue() === ',') { this.advance(); }
      else if (this.peekValue() !== ')') { throw new Error('参数分隔符错误'); }
    }
    if (this.advance().value !== ')') { throw new Error('括号未闭合'); }
    return args;
  }

  private parseAtom(): PyValue {
    if (this.isAtEnd()) { throw new Error('表达式意外结束'); }
    const t = this.advance();
    if (t.kind === 'num') { return Number(t.value); }
    if (t.kind === 'str') { return t.value; }
    if (t.kind === 'fstr') { return this.evalFString(t.value); }
    if (t.value === '(') {
      if (this.peekValue() === ')') { this.advance(); return new PyList([]); }
      const first = this.parseOr();
      if (this.peekValue() === ',') {
        const items: PyValue[] = [first];
        while (this.peekValue() === ',') {
          this.advance();
          if (this.peekValue() === ')') { break; }
          items.push(this.parseOr());
        }
        if (this.advance().value !== ')') { throw new Error('括号未闭合'); }
        return new PyList(items);
      }
      if (this.advance().value !== ')') { throw new Error('括号未闭合'); }
      return first;
    }
    if (t.value === '[') { return this.parseListOrComprehension(); }
    if (t.kind === 'id') {
      if (t.value === 'True') { return true; }
      if (t.value === 'False') { return false; }
      if (t.value === 'None') { return PY_NONE; }
      if (this.peekValue() === '.') {
        const modAlias = this.host?.moduleAliases.get(t.value);
        if (modAlias) { return modAlias; }
        if (t.value === 'math') { return '__math__'; }
        if (t.value === 'fractions' && this.host?.fractionsAllowed) { return '__fractions__'; }
        if (t.value === 'itertools' && this.host?.itertoolsAllowed) { return '__itertools__'; }
      }
      if (this.peekValue() === '(') {
        const args = this.parseCallArgs();
        if (this.host) { return this.host.callBuiltinOrFn(t.value, args, this.vars, this.depth); }
        return this.evalCurveBuiltin(t.value, args);
      }
      const bound = this.vars.get(t.value);
      if (bound !== undefined) { return bound; }
      throw new Error('不支持的表达式或未定义变量 ' + t.value);
    }
    throw new Error('不支持的符号 ' + t.value);
  }

  private evalCurveBuiltin(name: string, args: PyValue[]): number {
    if (args.length === 1) {
      const x = toNum(args[0]);
      switch (name) {
        case 'sin': return checkFinite(Math.sin(x));
        case 'cos': return checkFinite(Math.cos(x));
        case 'tan': return checkFinite(Math.tan(x));
        case 'atan': return checkFinite(Math.atan(x));
        case 'abs': return checkFinite(Math.abs(x));
        case 'exp': return checkFinite(Math.exp(x));
        case 'log': return checkFinite(Math.log(x));
        case 'sqrt': return checkFinite(Math.sqrt(x));
        case 'floor': return checkFinite(Math.floor(x));
        case 'ceil': return checkFinite(Math.ceil(x));
      }
    }
    if (name === 'pow' && args.length === 2) { return checkFinite(Math.pow(toNum(args[0]), toNum(args[1]))); }
    if ((name === 'min' || name === 'max') && args.length >= 1) {
      const nums = args.map(toNum);
      return name === 'min' ? Math.min(...nums) : Math.max(...nums);
    }
    throw new Error('不支持的函数 ' + name);
  }

  private evalFString(raw: string): string {
    let out = '';
    let i = 0;
    while (i < raw.length) {
      if (raw[i] === '{' && raw[i + 1] === '{') { out += '{'; i += 2; continue; }
      if (raw[i] === '}' && raw[i + 1] === '}') { out += '}'; i += 2; continue; }
      if (raw[i] === '{') {
        const close = raw.indexOf('}', i + 1);
        if (close < 0) { throw new Error('f-string 占位符未闭合'); }
        const spec = raw.slice(i + 1, close);
        const colon = spec.lastIndexOf(':');
        const exprText = colon >= 0 ? spec.slice(0, colon) : spec;
        const fmt = colon >= 0 ? spec.slice(colon + 1).trim() : '';
        const val = this.host
          ? this.host.evalExpr(exprText, this.vars, this.depth)
          : new PyExpr(tokenize(exprText), this.vars, null, this.depth).parseOr();
        const fixedMatch = /^\.?(\d+)f$/.exec(fmt);
        if (fixedMatch && typeof val === 'number') {
          out += val.toFixed(Number(fixedMatch[1]));
        } else {
          out += formatPy(val);
        }
        i = close + 1;
        continue;
      }
      out += raw[i++];
    }
    return out;
  }

  private parseListOrComprehension(): PyList {
    if (this.peekValue() === ']') { this.advance(); return new PyList([]); }
    const elemTokens: Token[] = [];
    let nested = 0;
    let isComp = false;
    while (!this.isAtEnd()) {
      const tok = this.tokens[this.at];
      if (nested === 0 && tok.kind === 'id' && tok.value === 'for') { isComp = true; break; }
      if (nested === 0 && tok.value === ']') { break; }
      if (tok.value === '[' || tok.value === '(') { nested++; }
      else if (tok.value === ']' || tok.value === ')') { nested--; }
      elemTokens.push(tok);
      this.at++;
    }
    if (!isComp) {
      const items: PyValue[] = [];
      let segStart = 0;
      let d = 0;
      for (let i = 0; i < elemTokens.length; i++) {
        const tk = elemTokens[i];
        if (tk.value === '[' || tk.value === '(') { d++; }
        else if (tk.value === ']' || tk.value === ')') { d--; }
        if (d === 0 && tk.value === ',') {
          const sub = new PyExpr(elemTokens.slice(segStart, i), this.vars, this.host, this.depth);
          items.push(sub.parseOr());
          segStart = i + 1;
        }
      }
      if (segStart < elemTokens.length) {
        const sub = new PyExpr(elemTokens.slice(segStart), this.vars, this.host, this.depth);
        items.push(sub.parseOr());
      }
      if (this.advance().value !== ']') { throw new Error('列表缺少 ]'); }
      return new PyList(items);
    }

    this.advance();
    const targetNames: string[] = [];
    while (!this.isAtEnd()) {
      const idTok = this.advance();
      if (idTok.kind !== 'id') { throw new Error('列表推导变量无效'); }
      targetNames.push(idTok.value);
      if (this.peekValue() === ',') { this.advance(); continue; }
      break;
    }
    if (this.advance().value !== 'in') { throw new Error('列表推导缺少 in'); }
    const iterTokens: Token[] = [];
    const condTokens: Token[] = [];
    let compDepth = 0;
    let readingCond = false;
    while (!this.isAtEnd()) {
      const tok = this.tokens[this.at];
      if (compDepth === 0 && tok.value === ']') { break; }
      if (!readingCond && compDepth === 0 && tok.kind === 'id' && tok.value === 'if') {
        this.at++;
        readingCond = true;
        continue;
      }
      if (tok.value === '[' || tok.value === '(') { compDepth++; }
      else if (tok.value === ']' || tok.value === ')') { compDepth--; }
      if (readingCond) { condTokens.push(tok); }
      else { iterTokens.push(tok); }
      this.at++;
    }
    if (this.advance().value !== ']') { throw new Error('列表推导缺少 ]'); }
    const iterVal = new PyExpr(iterTokens, this.vars, this.host, this.depth).parseOr();
    let seq: PyValue[];
    if (iterVal instanceof PyList) { seq = iterVal.items; }
    else if (typeof iterVal === 'string') { seq = Array.from(iterVal); }
    else { throw new Error('列表推导源不可迭代'); }

    const result: PyValue[] = [];
    const compVars = new Map<string, PyValue>(this.vars);
    for (const entry of seq) {
      if (targetNames.length === 1) {
        compVars.set(targetNames[0], entry);
      } else {
        if (!(entry instanceof PyList) || entry.items.length !== targetNames.length) {
          throw new Error('列表推导解包长度不匹配');
        }
        for (let k = 0; k < targetNames.length; k++) { compVars.set(targetNames[k], entry.items[k]); }
      }
      if (condTokens.length > 0) {
        const cond = new PyExpr(condTokens, compVars, this.host, this.depth).parseOr();
        if (!isTruthy(cond)) { continue; }
      }
      const elem = new PyExpr(elemTokens, compVars, this.host, this.depth).parseOr();
      result.push(elem);
      if (result.length > LIMIT) { throw new Error('列表长度超出上限'); }
    }
    return new PyList(result);
  }
}

export function sampleCurve(expression: string, domain: number[]): number[][] {
  const s = expression.replace(/Math\./g, '').replace(/\^/g, '**');
  const vars = new Map<string, PyValue>();
  vars.set('PI', Math.PI);
  vars.set('pi', Math.PI);
  vars.set('e', Math.E);
  vars.set('E', Math.E);
  const tokens = tokenize(s);
  const points: number[][] = [];
  for (let i = 0; i <= 120; i++) {
    const x = domain[0] + (domain[1] - domain[0]) * i / 120;
    vars.set('x', x);
    try {
      const y = new PyExpr(tokens, vars, null, 0).parseOr();
      points.push([x, typeof y === 'number' && Math.abs(y) < 1e5 ? y : NaN]);
    } catch (err) {
      const msg = (err as Error).message;
      if (msg !== '计算结果不是有限实数') { throw err as Error; }
      points.push([x, NaN]);
    }
  }
  return points;
}

export function runPython(source: string, timeoutMs: number): string[] {
  if (source.length > LIMIT) { throw new Error('脚本过长'); }
  const interpreter = new PyInterpreter(stripCommentsAndDocstrings(source), timeoutMs);
  while (interpreter.step()) {}
  return interpreter.output;
}

export async function runPythonAsync(source: string, timeoutMs: number): Promise<string[]> {
  if (source.length > LIMIT) { throw new Error('脚本过长'); }
  const interpreter = new PyInterpreter(stripCommentsAndDocstrings(source), timeoutMs);
  while (interpreter.step()) {
    if ((interpreter.steps % YIELD_EVERY) === 0) {
      await new Promise<void>((resolve: () => void) => { setTimeout(resolve, 0); });
    }
  }
  return interpreter.output;
}
