# ai-chat-and-then-show 3.0

尝试使用AI模型思考学生想要搜索什么，集成化专门性AI工具

自然语言分子搜索。模型推荐已知化学分子并解释匹配原因，PubChem 提供结构和计算属性。首页展示匹配结果和二维缩略图。点击候选进入详情页，可以查看三维构象和计算属性。常规搜索需要兼容 OpenAI Chat Completions 的模型 API，课堂示例无需密钥。

3.0 的详情页默认用路易斯图显示二维结构。路易斯图和 3D 共用原子及化学键的选择状态，用蓝圈标记选中对象。依次选择两个、三个或四个原子，分别查看距离、以第二个原子为顶点的键角、以中间两个原子为轴的二面角。点选一条键可查看键类型和长度。

## 本地体验

建议使用 Python 3.10 或更新版本。在项目目录运行以下命令。

```sh
python -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
MOLECULE_SEARCH_DEMO=1 python -m flask --app app run --port 8003
```

Windows PowerShell 可以使用以下命令。

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
$env:MOLECULE_SEARCH_DEMO = '1'
.\.venv\Scripts\python.exe -m flask --app app run --port 8003
```

打开 [分子探索](http://127.0.0.1:8003/)，试试「显示水分子」或「找含苯环和羟基的小分子」。课堂示例读取随项目打包的结构记录。

## 接入模型 API

将 `.env.example` 复制到 `.env`，在本地填入密钥。示例使用 [DeepSeek 官方接口](https://api-docs.deepseek.com/)和 `deepseek-flash`。部署时在服务端环境变量中填写同样的配置。

| 环境变量 | 用途 |
| --- | --- |
| `MOLECULE_AI_API_KEY` | 模型 API 密钥，默认 OpenAI 地址也支持 `OPENAI_API_KEY`。 |
| `MOLECULE_AI_BASE_URL` | DeepSeek 使用 `https://api.deepseek.com`。未设置时使用 `https://api.openai.com/v1`。接口须支持 `/chat/completions` 和 JSON 对象模式。 |
| `MOLECULE_AI_MODEL` | DeepSeek 默认使用 `deepseek-flash`，OpenAI 默认使用 `gpt-4.1-mini`。 |
| `MOLECULE_SEARCH_DEMO` | 设为 `1` 使用内置示例，设为 `0` 使用真实模型 API。 |

本地用 Flask CLI 启动时会读取 `.env`。如果 Windows PowerShell 还保留课堂示例的环境变量，先清除它再启动。

```powershell
Remove-Item Env:MOLECULE_SEARCH_DEMO -ErrorAction SilentlyContinue
.\.venv\Scripts\python.exe -m flask --app app run --port 8003
```

在 Linux 或 macOS 上用 Gunicorn 本地运行时，先加载 `.env`。

```sh
set -a
. ./.env
set +a
python -m gunicorn app:app --bind 127.0.0.1:8003 --timeout 60
```

页面通过 `POST /api/molecule-search` 提交 JSON 描述，例如 `{"query":"哪些有机酸容易溶于水？"}`。服务端使用上面的环境变量调用模型。开发服务的示例端口为 `8003`，可通过启动命令中的端口参数调整。

## 发布到 Cloudflare Workers

需要 Node.js 和 uv。先在项目根目录用装有 Flask 的 Python 运行 `python build_cloudflare.py`，从现有模板生成静态页面并复制 Worker 所需源码。然后进入 `cloudflare` 目录运行 `uv run pywrangler deploy`。Wrangler 会显示 `workers.dev` 网址。

在 Cloudflare 控制台打开该 Worker 的 **Settings → Variables and Secrets**，添加类型为 **Secret** 的 `MOLECULE_AI_API_KEY`。接入使用 DeepSeek 官方接口，搜索端点按访客设置每分钟 8 次请求的限额。页面、结构详情和三维模型可以单独展示。

## 结构与许可

二维结构由 RDKit 渲染。在线搜索优先使用 PubChem 构象，缺失时尝试匹配 NIST Chemistry WebBook 的同一分子记录。计算属性由 PubChem 提供。

三维部分改编自 Shihab Ahmed 的 [Molecule Viewer](https://github.com/sahmed73/molecule-viewer)，支持球棍、棍状和空间填充模型。自动旋转有独立的速率控件，可一键回到 1×。旋转动画可设起止角、单向或往返以及时长，预览结束或停止后恢复原视角。课堂示例中的水和甲烷使用其仓库中的 RDKit 计算构象。相关授权见 [Molecule Viewer 的 MIT 许可证](assets/LICENSE-Molecule-Viewer.txt)和 [3Dmol.js 的 BSD 许可证](assets/LICENSE-3Dmol.txt)。其余依赖授权见 [assets](assets/)。

路易斯图的孤对电子布局、选取状态和几何公式改编自 [Valence](https://github.com/CommonLab-App/Valence)，保留其 [MIT 许可证](assets/LICENSE-Valence.txt)。RDKit 为当前分子生成显式氢和二维坐标，芳香结构使用一组交替键表示。对常见主族原子按键级、形式电荷和未成对电子推导孤对电子。3D 的「显示路易斯电子对」按价层电子对几何确定点对方向，适用的原子以点对示意。空间测量使用当前构象的坐标，页面标注坐标来源。缺少三维坐标时仍可绘制路易斯结构。
