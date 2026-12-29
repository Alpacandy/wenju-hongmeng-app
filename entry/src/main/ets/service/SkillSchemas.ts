export interface SchemaFields {
  matrix_b?:JsonSchema;claim?:JsonSchema;mode?:JsonSchema;
  solid_type?:JsonSchema;kind?:JsonSchema;reproducible_ref?:JsonSchema;
  matrix_elements?: JsonSchema;
  target_property?: JsonSchema;
  matrix_a?: JsonSchema;
  auto_perturb?: JsonSchema;
  preset?: JsonSchema;
  target_basis?: JsonSchema;
  matrix_3x3?: JsonSchema;
  preset_3d?: JsonSchema;
  a?: JsonSchema;
  b?: JsonSchema;
  c?: JsonSchema;
  d?: JsonSchema;
  highlight_subspace?: JsonSchema;
  duration_ms?: JsonSchema;
  shapes?: JsonSchema;
  type?: JsonSchema;
  centerX?: JsonSchema;
  centerY?: JsonSchema;
  width?: JsonSchema;
  height?: JsonSchema;
  vertices?: JsonSchema;
  radius?: JsonSchema;
  expression?: JsonSchema;
  domain?: JsonSchema;
  fillColor?: JsonSchema;
  strokeColor?: JsonSchema;
  glowColor?: JsonSchema;
  label?: JsonSchema;
  clear?: JsonSchema;
  title?: JsonSchema;
  vector_b?: JsonSchema;
  student_query?: JsonSchema;
  target_stage?: JsonSchema;
  check_spoiler?: JsonSchema;
  node_id?: JsonSchema;
  current_mastery_list?: JsonSchema;
  code?: JsonSchema;
  language?: JsonSchema;
  timeout_ms?: JsonSchema;
  image_data?: JsonSchema;
  target_engine?: JsonSchema;
  extraction_focus?: JsonSchema;
  text?: JsonSchema;
  target_language?: JsonSchema;
  source_language?: JsonSchema;
  prompt?: JsonSchema;
  image_size?: JsonSchema;
  scene_id?:JsonSchema;experiment?:JsonSchema;A?:JsonSchema;B?:JsonSchema;u?:JsonSchema;v?:JsonSchema;
  alpha?:JsonSchema;beta?:JsonSchema;step?:JsonSchema;t?:JsonSchema;tick?:JsonSchema;scene_revision?:JsonSchema;
  version_id?:JsonSchema;artifact_id?:JsonSchema;operation_id?:JsonSchema;
  action?: JsonSchema;
  filepath?: JsonSchema;
  content?: JsonSchema;
}
export interface JsonSchema {type?: string; description?: string; properties?: SchemaFields; items?: JsonSchema; required?: string[]; enum?: string[]; minItems?: number; maxItems?: number; default?: boolean | number | string;anyOf?:JsonSchema[];pattern?:string;maxLength?:number;}
export interface SkillSchema {name: string; description: string; parameters: JsonSchema;}

export const skillSchemas: SkillSchema[] = [
  {
    "name": "solve_matrix_kernel_sympy",
    "description": "数值计算二阶矩阵的秩、行列式、零度与核空间基向量。消去误差按归一化乘积绝对值之和的 16 倍机器精度判定。",
    "parameters": {
      "type": "object",
      "properties": {
        "matrix_elements": {
          "type": "array",
          "description": "二阶实数矩阵按行展开的二维数组，如 [[a, b], [c, d]]",
          "items": {
            "type": "array",
            "items": {
              "type": "number"
            }
          }
        }
      },
      "required": [
        "matrix_elements"
      ]
    }
  },
  {
    "name": "construct_counterexample_matrix",
    "description": "针对经典概念误解（如零因子误解、交换律误解、行列式线性误解、逆矩阵顺序、秩乘积），构造严格满足数学断言的反例矩阵并给出代数证明。",
    "parameters": {
      "type": "object",
      "properties": {
        "target_property": {
          "type": "string",
          "enum": [
            "AB_ZERO",
            "NON_COMMUTATIVE",
            "DET_ADDITION_NONLINEAR",
            "INVERSE_ORDER",
            "RANK_INEQUALITY"
          ],
          "description": "反例构造目标性质：AB_ZERO(零乘反例), NON_COMMUTATIVE(非对易李括号), DET_ADDITION_NONLINEAR(行列式非加性), INVERSE_ORDER(逆矩阵穿脱袜顺序), RANK_INEQUALITY(西尔维斯特秩不等式)"
        },
        "matrix_elements": {
          "type": "array",
          "items": {
            "type": "array",
            "items": {
              "type": "number"
            },
            "minItems": 2,
            "maxItems": 2
          },
          "minItems": 2,
          "maxItems": 2,
          "description": "二阶方阵 A 的数值分量 [[a, b], [c, d]]"
        },
        "matrix_a": {
          "type": "array",
          "description": "向前兼容别名：矩阵 A 的元素 [[a, b], [c, d]]"
        },
        "auto_perturb": {
          "type": "boolean",
          "default": false,
          "description": "若矩阵满秩且要求零乘反例，是否自动计算最近奇异降维摄动矩阵"
        }
      },
      "required": [
        "target_property"
      ]
    }
  },
  {
    "name": "drive_canvas_affine_transform",
    "description": "驱动几何实验画板执行连续仿射变换补间动画，更新基向量并高亮目标流形或子空间。",
    "parameters": {
      "type": "object",
      "properties": {
        "preset": {
          "type": "string",
          "enum": [
            "singular",
            "shear",
            "cubist",
            "identity"
          ],
          "description": "几何形态预设: singular(奇异降维临界态), shear(剪切态), cubist(毕加索晶体姿态), identity(单位标准基)"
        },
        "target_basis": {
          "type": "object",
          "properties": {
            "a": {
              "type": "number"
            },
            "b": {
              "type": "number"
            },
            "c": {
              "type": "number"
            },
            "d": {
              "type": "number"
            }
          },
          "description": "自定义目标矩阵分量 [ [a, b], [c, d] ]"
        },
        "highlight_subspace": {
          "type": "string",
          "enum": [
            "kernel",
            "column",
            "none"
          ],
          "description": "高亮目标子空间: kernel(荧光洋红零空间射线), column(列空间投影线), none(无)"
        },
        "duration_ms": {
          "type": "number",
          "description": "补间动画时长 (毫秒)，默认 600ms"
        }
      }
    }
  },
  {
    "name": "render_canvas_graphics",
    "description": "在左侧工作区交互画布上绘制高质感物理矢量图元（支持菱形 diamond、多边形 polygon、圆形 circle、矩形 rectangle、函数曲线 function_curve 等），可定制顶点、跨度、发光配色与几何标签。",
    "parameters": {
      "type": "object",
      "properties": {
        "shapes": {
          "type": "array",
          "description": "待绘制的矢量图元定义列表",
          "items": {
            "type": "object",
            "properties": {
              "type": {
                "type": "string",
                "enum": [
                  "diamond",
                  "polygon",
                  "circle",
                  "rectangle",
                  "function_curve"
                ],
                "description": "图元类型：diamond(菱形), polygon(任意多边形), circle(圆), rectangle(矩形), function_curve(函数曲线)"
              },
              "centerX": {
                "type": "number",
                "description": "图形中心数学坐标 X (默认 0)"
              },
              "centerY": {
                "type": "number",
                "description": "图形中心数学坐标 Y (默认 0)"
              },
              "width": {
                "type": "number",
                "description": "图形水平跨度 (适用于 diamond, rectangle)"
              },
              "height": {
                "type": "number",
                "description": "图形垂直跨度 (适用于 diamond, rectangle)"
              },
              "vertices": {
                "type": "array",
                "description": "多边形顶点坐标列表 [[x0, y0], [x1, y1], ...]",
                "items": {
                  "type": "array",
                  "items": {
                    "type": "number"
                  }
                }
              },
              "radius": {
                "type": "number",
                "description": "圆半径 (适用于 circle)"
              },
              "expression": {
                "type": "string",
                "description": "函数表达式 (适用于 function_curve，如 \"Math.sin(x)\" 或 \"x*x - 1\")"
              },
              "domain": {
                "type": "array",
                "description": "函数定义域区间 [minX, maxX] (适用于 function_curve，默认 [-4, 4])",
                "items": {
                  "type": "number"
                }
              },
              "fillColor": {
                "type": "string",
                "description": "半透明填充颜色 (如 \"rgba(56, 189, 248, 0.22)\")"
              },
              "strokeColor": {
                "type": "string",
                "description": "边框描边颜色 (如 \"#38bdf8\")"
              },
              "glowColor": {
                "type": "string",
                "description": "外发光霓虹颜色 (如 \"#38bdf8\")"
              },
              "label": {
                "type": "string",
                "description": "几何标签文字标注 (如 \"菱形 ABCD\")"
              }
            },
            "required": [
              "type"
            ]
          }
        },
        "clear": {
          "type": "boolean",
          "description": "是否替换本场景的几何图元（默认 true）。false 仅可追加到当前执行轮的同一 scene_id，跨问题追加会被拒绝。",
          "default": true
        },
        "title": {
          "type": "string",
          "description": "本次绘图任务描述标题"
        },
        "scene_id": {
          "type": "string",
          "description": "可选场景标识。Agent 执行时由当前任务提供，不能引用其他问题的场景。"
        }
      },
      "required": [
        "shapes"
      ]
    }
  },
  {
    "name": "solve_linear_system",
    "description": "数值求解二阶线性方程组 Ax = b，使用与矩阵秩相同的相对容差，输出解的类型、特解与齐次零空间基。",
    "parameters": {
      "type": "object",
      "properties": {
        "matrix_a": {
          "type": "array",
          "items": {
            "type": "array",
            "items": {
              "type": "number"
            },
            "minItems": 2,
            "maxItems": 2
          },
          "minItems": 2,
          "maxItems": 2,
          "description": "系数矩阵 A 的 2x2 数组 [[a, b], [c, d]]"
        },
        "vector_b": {
          "type": "array",
          "items": {
            "type": "number"
          },
          "minItems": 2,
          "maxItems": 2,
          "description": "非齐次常数向量 b [b1, b2]"
        }
      },
      "required": [
        "matrix_a",
        "vector_b"
      ]
    }
  },
  {
    "name": "evaluate_pedagogical_scaffold",
    "description": "基于运筹规划排产模型评估认知阶段，调控推理算力配额与脚手架干预等级，执行硬性防剧透门禁。",
    "parameters": {
      "type": "object",
      "properties": {
        "student_query": {
          "type": "string",
          "description": "学生当前提问或陈述"
        },
        "target_stage": {
          "type": "string",
          "enum": [
            "PERCEIVE",
            "ENGAGE",
            "CHALLENGE",
            "DECONSTRUCT"
          ],
          "description": "期望引导迁移的认知阶段"
        },
        "check_spoiler": {
          "type": "boolean",
          "description": "是否检测并拦截学生索要直接答案的意图"
        }
      },
      "required": [
        "student_query"
      ]
    }
  },
  {
    "name": "query_knowledge_graph",
    "description": "查询学科概念认知图谱拓扑依赖，检查前置概念门禁并获取下一步自适应探究路径推荐。",
    "parameters": {
      "type": "object",
      "properties": {
        "node_id": {
          "type": "string",
          "description": "目标概念节点 ID (如 nullspace, det, eigen 等)，若为空则返回全图拓扑与全局推荐"
        },
        "current_mastery_list": {
          "type": "array",
          "items": {
            "type": "string"
          },
          "description": "当前学生已掌握的节点 ID 列表（可选，默认从实时档案自动获取）"
        }
      }
    }
  },
  {
    "name": "execute_code_sandbox",
    "description": "在安全沙箱环境中执行 Python 或 JavaScript 代码与算法逻辑（自适应语言识别），即时捕获终端输出 (stdout)、计算结果与执行耗时。",
    "parameters": {
      "type": "object",
      "properties": {
        "code": {
          "type": "string",
          "description": "待执行的 Python 或 JavaScript 代码脚本"
        },
        "language": {
          "type": "string",
          "enum": [
            "auto",
            "python",
            "javascript"
          ],
          "description": "编程语言类型：auto (自动检测识别), python, javascript。默认 auto",
          "default": "auto"
        },
        "timeout_ms": {
          "type": "number",
          "description": "最大执行超时时间(毫秒)，默认 3000ms",
          "default": 3000
        }
      },
      "required": [
        "code"
      ]
    }
  },
  {
    "name": "multimodal_ocr_document_parser",
    "description": "利用多模态视觉模型 (DeepSeek-OCR / PaddleOCR-VL-1.5) 深度解析图片、手写几何草图或教材截图中的文字、公式与图表结构。",
    "parameters": {
      "type": "object",
      "properties": {
        "image_data": {
          "type": "string",
          "description": "待识别图片的 Base64 编码字符串或 Data URL"
        },
        "target_engine": {
          "type": "string",
          "enum": [
            "deepseek-ai/DeepSeek-OCR",
            "PaddlePaddle/PaddleOCR-VL-1.5"
          ],
          "default": "deepseek-ai/DeepSeek-OCR",
          "description": "指定调用的视觉大模型引擎"
        },
        "extraction_focus": {
          "type": "string",
          "description": "结构化提取侧重点 (如: \"公式与矩阵\", \"手绘坐标系几何参数\", \"完整Markdown表格\")",
          "default": "全部文字、公式与Markdown"
        }
      },
      "required": [
        "image_data"
      ]
    }
  },
  {
    "name": "translate_technical_text",
    "description": "利用腾讯混元机器翻译大模型 (Hunyuan-MT-7B)，对技术文档、代码注释、数学论文或用户提问进行术语级高精度双语互译。",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string",
          "description": "待翻译的源文本内容"
        },
        "target_language": {
          "type": "string",
          "description": "目标语言，如 \"中文\", \"英文\", \"日语\", \"德语\"",
          "default": "中文"
        },
        "source_language": {
          "type": "string",
          "description": "源语言，如 \"英文\", \"中文\"",
          "default": "英文"
        }
      },
      "required": [
        "text"
      ]
    }
  },
  {
    "name": "generate_visual_illustration",
    "description": "利用快手可图文生图大模型 (Kwai-Kolors/Kolors)，根据自然语言提示词生成高精度概念示意图、算法插画或几何物理示意图。",
    "parameters": {
      "type": "object",
      "properties": {
        "prompt": {
          "type": "string",
          "description": "图像生成提示词，建议包含主体、构图风格与细节要求"
        },
        "image_size": {
          "type": "string",
          "enum": [
            "1024x1024",
            "768x1024",
            "1024x768"
          ],
          "default": "1024x1024",
          "description": "生成画幅分辨率规格"
        }
      },
      "required": [
        "prompt"
      ]
    }
  },
  {
    "name": "manage_workspace_file",
    "description": "管理工作区虚拟代码文件系统（对标 ZCode 代码工作台），支持创建与编辑代码文件(write)、读取文件(read)、列出文件清单(list)以及删除文件(delete)。",
    "parameters": {
      "type": "object",
      "properties": {
        "action": {
          "type": "string",
          "enum": [
            "write",
            "read",
            "list",
            "delete"
          ],
          "description": "操作类型：write(新建/保存文件), read(读取文件内容), list(枚举工作区文件清单), delete(删除文件)"
        },
        "filepath": {
          "type": "string",
          "description": "相对文件路径，例如 \"diamond.py\" 或 \"algorithms/matrix.js\""
        },
        "content": {
          "type": "string",
          "description": "待写入的代码文件文本内容 (action 为 write 时必填)"
        }
      },
      "required": [
        "action"
      ]
    }
  }
];

const smallMatrix:JsonSchema={type:'array',minItems:1,maxItems:6,items:{type:'array',minItems:1,maxItems:6,items:{type:'number'}}};
const squareTable:JsonSchema={type:'array',minItems:2,maxItems:6,items:{type:'array',minItems:2,maxItems:6,items:{type:'number'}}};
const claimTable:JsonSchema={type:'array',minItems:1,maxItems:6,items:{type:'array',minItems:1,maxItems:6,items:{
  anyOf:[{type:'number'},{type:'string',maxLength:43,pattern:'^[+-]?[0-9]{1,20}/[+-]?[0-9]{1,20}$'}]}}};
const matrixParameter:JsonSchema={type:'array',minItems:4,maxItems:9,items:{type:'number'},description:'矩阵元素按行排成一维数组，各项均在 −20 至 20 之间。'};
const vectorParameter:JsonSchema={type:'array',minItems:2,maxItems:3,items:{type:'number'}};
export const extendedSkillSchemas: SkillSchema[] = [
  {
    "name": "drive_spatial_3d_transform",
    "description": "操控 3D 空间坐标系矩阵，实时变换三维单位立方体与空间基底并计算 3×3 行列式 det₃ 与手性/坍缩状态。",
    "parameters": {
      "type": "object",
      "properties": {
        "matrix_3x3": {
          "type": "array",
          "description": "3×3 实数矩阵按行展开的二维数组，如 [[1,0,0],[0,1,0],[0,0,1]]",
          "minItems": 3,
          "maxItems": 3,
          "items": {
            "type": "array",
            "minItems": 3,
            "maxItems": 3,
            "items": { "type": "number" }
          }
        },
        "preset_3d": {
          "type": "string",
          "enum": ["unit", "shear", "mirror", "project"],
          "description": "可选三维空间预设变换（当未显式传入 matrix_3x3 时生效）"
        }
      }
    }
  },
  {
    name:'math_experiment',
    description:'打开、读取或调整学生正在使用的原生内置实验。只观察时用 read 或 verify。修改前先 read，使用返回的 sceneRevision 传入 scene_revision，防止覆盖手动修改。open 打开实验，未传参数沿用上次状态。update 更新部分参数。seek 用 t（0 至 1）或整数 tick，play/pause、next/previous、undo/redo、reset、fit_view 控制演示。compare 返回当前实验的对照数据。数值示例不构成一般证明。',
    parameters:{type:'object',required:['action'],properties:{
      action:{type:'string',enum:['open','update','read','seek','play','pause','next','previous','reset','compare','verify','undo','redo','fit_view']},
      experiment:{type:'string',enum:['linear-map','composition','linear-map-3d','system','eigen','svd','rref-steps','projection-lsq','map','order','linear3d',
        'rank','mirror','walk','harbor','basis','mountain','shear','kernel-image','linearity','cube','sphere','projection','fit','exact3','exact32','exact23']},
      A:matrixParameter,B:matrixParameter,v:vectorParameter,b:vectorParameter,u:{type:'array',minItems:2,maxItems:2,items:{type:'number'}},
      alpha:{type:'number'},beta:{type:'number'},step:{type:'string',enum:['basis','transform','spaces','linearity']},
      t:{type:'number'},tick:{type:'integer',description:'滑杆整数刻度，先 read 确认当前范围。'},
      scene_revision:{type:'integer'},operation_id:{type:'string'},version_id:{type:'string'},artifact_id:{type:'string'}
    }}
  },
  {name:'compute_rref_steps',description:'对 1 至 6 行、1 至 6 列的数值矩阵进行带主元选择的行化简，给出秩、主元列和行变换步骤。',
    parameters:{type:'object',required:['matrix_elements'],properties:{matrix_elements:smallMatrix}}},
  {name:'compute_svd_geometry',description:'对 1 至 6 行、1 至 6 列数值矩阵做薄奇异值分解，给出 U、奇异值、V 转置、数值秩、条件数及重建误差。条件数为 null 表示秩亏。',
    parameters:{type:'object',required:['matrix_elements'],properties:{matrix_elements:smallMatrix}}},
  {name:'compute_projection_and_least_squares',description:'求 1 至 6 行、1 至 6 列数值矩阵的最小范数最小二乘解、正交投影及残差，验证正规方程。',
    parameters:{type:'object',required:['matrix_a','vector_b'],properties:{matrix_a:smallMatrix,vector_b:{type:'array',minItems:1,maxItems:6,items:{type:'number'}}}}},
  {name:'verify_math_claim',description:'用精确分数核验具体输入。支持 rank_nullity、det_additive、upper_triangular_eigenvalues、ab_commutes、orthogonal_subspaces。后两矩阵相关的命题未给输入时可构造反例。单例成立不能证明普遍命题。',
    parameters:{type:'object',required:['claim'],properties:{claim:{type:'string',maxLength:96},matrix_elements:claimTable,matrix_a:claimTable,matrix_b:claimTable}}},
  {name:'analyze_plu_and_quadratic_form',description:'二阶至六阶方阵。计算 PA=LU、行列式及残差，或对相应对称部分计算二次型的顺序主子式、惯性指数、正定性和 Cholesky 因子。',
    parameters:{type:'object',required:['matrix_elements'],properties:{matrix_elements:squareTable,mode:{type:'string',enum:['both','plu','quadratic_form']}}}},
  {name:'analyze_eigen_and_diagonalize',description:'二阶至六阶方阵的实数或复数特征值、单位特征向量、残差，以及实数域与复数域的可对角化性。浮点核验不能替代一般证明。',
    parameters:{type:'object',required:['matrix_elements'],properties:{matrix_elements:squareTable}}},
  {name:'inspect_workspace',description:'只读查看当前显示的画板、实验版本、参数、作品标题及预览状态。修改前先读，不能访问对话、密钥、文件或作品源码。',
    parameters:{type:'object',properties:{},required:[]}},
  {name:'render_interactive_artifact',description:'在离线隔离预览中打开自包含 HTML 或 SVG，需同时提供 kind 和 content。也可仅用 solid_type 打开原生立体模型。修订同一作品时传回上一次返回的 artifact_id 与 version_id。作品已保存不代表预览已成功运行，请再用 inspect_workspace 检查。',
    parameters:{type:'object',properties:{solid_type:{type:'string',enum:['cube','sphere']},kind:{type:'string',enum:['html','svg','interactive']},
      content:{type:'string',maxLength:240000},title:{type:'string',maxLength:96},artifact_id:{type:'string',maxLength:96},
      version_id:{type:'string',maxLength:128},reproducible_ref:{type:'string',maxLength:2048}},
      anyOf:[{required:['kind','content']},{required:['solid_type']}]}}
];
