export interface TrapCard {
  category: string; preset: string; tag: string; title: string; formula: string;
  explanation: string; theorem: string; matrix: number[]; property: string;
}
export interface GraphNode {
  id: string; label: string; pillar: string; x: number; y: number; formula: string;
  summary: string; misconception: string; preset: string;
}
export const cards: TrapCard[] = [
  {
    "category": "kernel",
    "preset": "singular",
    "tag": "空间核与降维",
    "title": "实数零乘法则泛化误解",
    "formula": "AB = 0  ⇒  A = 0 或 B = 0",
    "explanation": "若 B 的每一列都在 A 的核中，两个非零矩阵的乘积也可以为零。",
    "theorem": "AB = 0  ⇔  Col(B) ⊆ Null(A)",
    "matrix": [
      2,
      1,
      4,
      2
    ],
    "property": "AB_ZERO"
  },
  {
    "category": "commute",
    "preset": "shear",
    "tag": "空间变换复合次序",
    "title": "乘法交换律泛化误解",
    "formula": "AB = BA",
    "explanation": "先剪切再旋转，观察基向量的终点。交换两步的次序，终点通常随之改变。",
    "theorem": "[A, B] = AB − BA",
    "matrix": [
      1,
      2,
      0,
      1
    ],
    "property": "NON_COMMUTATIVE"
  },
  {
    "category": "det",
    "preset": "cubist",
    "tag": "行列式仿射测度",
    "title": "行列式加法线性性假想",
    "formula": "det(A + B) = det A + det B",
    "explanation": "取 A = I、B = −I。两者的行列式都等于 1，而和矩阵的行列式为 0。",
    "theorem": "det(I − I) = 0 ≠ 1 + 1",
    "matrix": [
      1,
      0,
      0,
      1
    ],
    "property": "DET_ADDITION_NONLINEAR"
  },
  {
    "category": "spectrum",
    "preset": "shear",
    "tag": "特征系统与不变流形",
    "title": "所有实矩阵均有实特征值误解",
    "formula": "每个实矩阵都有实特征向量",
    "explanation": "平面旋转 90° 后，每个非零实向量都与自身垂直。",
    "theorem": "R² = −I，λ = ±i",
    "matrix": [
      0,
      -1,
      1,
      0
    ],
    "property": "SPECTRUM"
  },
  {
    "category": "inverse",
    "preset": "cubist",
    "tag": "逆与矩阵代数",
    "title": "求逆运算直接分配误解",
    "formula": "(AB)⁻¹ = A⁻¹B⁻¹",
    "explanation": "要撤销复合变换，先撤销最后作用的变换。可以用乘积检验这一顺序。",
    "theorem": "(AB)(B⁻¹A⁻¹) = I",
    "matrix": [
      2,
      1,
      1,
      1
    ],
    "property": "INVERSE_ORDER"
  },
  {
    "category": "kernel",
    "preset": "singular",
    "tag": "空间核与降维",
    "title": "矩阵乘法保持秩不变误解",
    "formula": "rank(AB) = rank(A)",
    "explanation": "B 的像经过 A 后可能降维。比较乘积的秩与两个因子的秩。",
    "theorem": "rank(AB) ≤ min(rank A, rank B)",
    "matrix": [
      1,
      2,
      2,
      4
    ],
    "property": "RANK_INEQUALITY"
  }
];
export const graphNodes: GraphNode[] = [
  {
    "id": "basis",
    "label": "基底向量与线性组合",
    "pillar": "基底与向量空间",
    "formula": "v=c_1e_1+c_2e_2",
    "summary": "空间网格的离散骨架，任意二维几何向量由基底唯一线性表出。",
    "misconception": "以为换了基底空间向量本身也会改变，混淆坐标表示与客观几何实体。",
    "preset": "identity",
    "x": 80,
    "y": 200
  },
  {
    "id": "linear_indep",
    "label": "线性相关性与空间维数",
    "pillar": "基底与向量空间",
    "formula": "c_1v_1+c_2v_2=0\\implies c_1=c_2=0",
    "summary": "向量共线即为线性相关并导致维度坍缩，极大线性无关组张成全空间。",
    "misconception": "将零向量视作线性无关，忽视零向量与任意向量均线性相关。",
    "preset": "shear",
    "x": 230,
    "y": 100
  },
  {
    "id": "transform",
    "label": "空间仿射映射与矩阵表示",
    "pillar": "仿射变换与行列式",
    "formula": "\\begin{gathered}T(x)=Ax\\\\ A=[\\,T(e_1)\\quad T(e_2)\\,]\\end{gathered}",
    "summary": "保持原点固定与网格平行的线性连续空间变形，矩阵列向量即为基底像。",
    "misconception": "死记矩阵数字表格，割裂矩阵与平面几何拉伸剪切的动力学联系。",
    "preset": "shear",
    "x": 230,
    "y": 300
  },
  {
    "id": "composition",
    "label": "矩阵复合与非对易李括号",
    "pillar": "仿射变换与行列式",
    "formula": "\\begin{gathered}(AB)x=A(Bx)\\\\ [A,B]=AB-BA\\end{gathered}",
    "summary": "连续空间几何操作的不可交换性，矩阵乘法在代数本质上是变换复合。",
    "misconception": "直觉套用数乘交换律误以为 AB=BA，忽视旋转后剪切与先剪切后旋转的几何不对称。",
    "preset": "shear",
    "x": 410,
    "y": 80
  },
  {
    "id": "det",
    "label": "行列式与有向面积测度",
    "pillar": "仿射变换与行列式",
    "formula": "\\det A=ad-bc=\\lambda_1\\lambda_2",
    "summary": "二维单位正方形经仿射变换后的有向面积缩放因子，非零充要空间可逆。",
    "misconception": "以为行列式具有加法线性性 det(A+B)=det(A)+det(B)，忽视其为多重交错张量。",
    "preset": "cubist",
    "x": 410,
    "y": 310
  },
  {
    "id": "nullspace",
    "label": "奇异降维与空间核 Null(A)",
    "pillar": "子空间结构与方程组",
    "formula": "Ax=0\\iff x\\in\\ker A",
    "summary": "秩为 1 的矩阵把平面映到直线，零矩阵把平面映到原点。所有映到原点的向量构成核。",
    "misconception": "以为零乘积 A·B=O 必有 A=O 或 B=O，忽视奇异矩阵零空间的充要正交映射。",
    "preset": "singular",
    "x": 590,
    "y": 70
  },
  {
    "id": "colspace",
    "label": "列空间与秩-零度定理",
    "pillar": "子空间结构与方程组",
    "formula": "\\operatorname{rank} A+\\dim\\ker A=2",
    "summary": "变换后所有输出构成的像空间，维数守恒基石定理。",
    "misconception": "混淆矩阵的行空间与列空间几何方向，误以为奇异矩阵像空间为零维。",
    "preset": "singular",
    "x": 590,
    "y": 190
  },
  {
    "id": "sys_linear_eq",
    "label": "线性方程组解集与仿射流形",
    "pillar": "子空间结构与方程组",
    "formula": "\\begin{gathered}x=x_p+x_h\\\\ Ax_p=b,\\quad x_h\\in\\ker A\\end{gathered}",
    "summary": "非齐次方程组解集为核空间沿特解 x_p 的几何仿射平移，流形几何图景。",
    "misconception": "死记高斯消元初等行变换，无法将解集几何化为一条穿过特解并平行于核的直线。",
    "preset": "singular",
    "x": 590,
    "y": 320
  },
  {
    "id": "eigen",
    "label": "特征系统与不变方向流形",
    "pillar": "谱理论与奇异值分解",
    "formula": "Av=\\lambda v,\\quad v\\ne0",
    "summary": "在几何变换下仅发生长度纯拉伸而不改变方向的不变主轴向量。",
    "misconception": "以为所有矩阵都有实特征向量，忽视纯旋转变换将特征值推入复共轭域。",
    "preset": "shear",
    "x": 780,
    "y": 80
  },
  {
    "id": "diagonal",
    "label": "正交相似对角化",
    "pillar": "谱理论与奇异值分解",
    "formula": "\\begin{gathered}A=QDQ^\\top,\\quad Q^\\top Q=I\\\\ D=\\operatorname{diag}(\\lambda_1,\\lambda_2)\\end{gathered}",
    "summary": "旋转基底至特征主轴，将耦合仿射变换解耦为两个独立对角轴向拉伸。",
    "misconception": "以为任意实对称矩阵与非对称矩阵均可对角化，混淆亏损矩阵与可对角化充要条件。",
    "preset": "identity",
    "x": 780,
    "y": 190
  },
  {
    "id": "ortho",
    "label": "正交投影与最小二乘",
    "pillar": "谱理论与奇异值分解",
    "formula": "\\begin{gathered}\\operatorname{rank}(A)=n\\\\ P=A(A^\\top A)^{-1}A^\\top\\\\ P^2=P=P^\\top\\end{gathered}",
    "summary": "几何投影算子与 Gram-Schmidt 正交化，将任意高维向量垂直到列空间。",
    "misconception": "误将非正交投影当作正交投影，忽略投影算子的对称幂等几何性质。",
    "preset": "cubist",
    "x": 780,
    "y": 310
  },
  {
    "id": "svd",
    "label": "奇异值分解 (SVD)",
    "pillar": "谱理论与奇异值分解",
    "formula": "\\begin{gathered}A=U\\Sigma V^\\top\\\\ \\sigma_i^2=\\lambda_i(A^\\top A),\\quad \\sigma_i\\ge0\\end{gathered}",
    "summary": "旋转-拉伸-旋转三阶段几何分解，正交主轴与奇异值空间几何最佳低秩逼近。",
    "misconception": "混淆特征值与奇异值，将 SVD 局限在方阵而忽视其对任意非齐次长方矩阵的普适性。",
    "preset": "cubist",
    "x": 970,
    "y": 190
  }
];
export function presetMatrix(name: string): number[] {
  switch (name) {
    case 'singular': return [2,1,1,.5];
    case 'shear': return [1,1.5,0,1];
    case 'cubist': return [1,2.6,2.5,.9];
    default: return [1,0,0,1];
  }
}
