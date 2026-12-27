# pi 汉化包

## 两种入口（官方 PI 1.12.0）

先安装官方 PI 和 Node 24，在本仓库执行 `npm ci --ignore-scripts`。两种入口可以共存。

- **官方 `pi` + 原生扩展**　执行 `node tools/deploy-extension.mjs`，重启 `pi` 后输入 `/zh status` 和 `/zh settings`。扩展从本地仓库加载管理面板和词典，请保留仓库与依赖。原生模式不改写已加载的官方界面。
- **中文 CLI**　运行 `.\pi-zh.cmd`，启动时在内存里应用界面翻译。原生扩展检测到运行时后会跳过重复注册。`pi-zh-runtime.cmd` 仍可用。

更新仓库后执行 `node tools/deploy-extension.mjs --refresh`，用 `--check` 检查，用 `--uninstall` 卸载原生扩展。两个入口共用 `~/.pi-zh` 下的设置和翻译缓存。`/zh reload` 重新读取本地数据，`/zh missing` 查看待译项，`/zh update` 在原生模式刷新本地部署，在运行时模式重建扫描索引。它不会从网络下载新版本。

## 运行时版（Node 24，已验证官方 PI 1.12.0）

在仓库根目录执行以下命令。已有依赖时可以跳过第一行。

```powershell
npm ci --ignore-scripts
node .\runtime\cli.mjs --help
node .\runtime\cli.mjs --offline
node .\runtime\cli.mjs
```

在其他项目中可用 `node "<本仓库绝对路径>\runtime\cli.mjs" --continue`。启动器按 `%APPDATA%\npm\node_modules` 和 Node 安装位置查找全局官方 `@earendil-works/pi-coding-agent`。自定义 npm 前缀可先执行 `$env:PI_ZH_PACKAGE = Join-Path (npm root -g) '@earendil-works/pi-coding-agent'`。只支持提供独立 `dist/cli.js` 和各 UI 模块的可信 npm 安装。

启动器先注册 Node `registerHooks`，再动态加载官方入口。它只在内存里处理指定的 PI 与 pi-tui 模块，沿用 `dict/`、`scoped/` 和两份片段表。无需运行 `install.ps1`，也无需把扩展装到 PI 配置目录。正常启动仍由官方 PI 管理登录和会话。官方 `pi` 命令保持原样，`pi-zh.cmd` 现在启动运行时版。

### 在交互界面输入 `/zh`

| 命令 | 效果 |
| --- | --- |
| `/zh` 或 `/zh status` | 显示上游版本、开关、翻译模型、本轮重扫文件数、失败数、缓存及待译数量 |
| `/zh scan` | 强制重新扫描本次启动定位到的文件，纯本地操作 |
| `/zh off`、`/zh on` | 停用或恢复汉化，重启后全部生效。关闭期间也停用翻译 |
| `/zh model` | 从 PI 已配置模型中选择翻译模型 |
| `/zh model provider/id`、`/zh model current` | 指定模型或跟随当前会话模型，不改变聊天模型 |
| `/zh auto on`、`/zh auto off` | 保存自动翻译授权或关闭后续请求。默认关闭 |
| `/zh translate` | 授权后立即翻译一批，重启后已加载模块使用新译文 |

**费用与隐私**　`/zh auto on` 后，下次交互启动有待译项时会调用一次 PI 模型，可能计费。每批最多 16 条，剩余条目可再次执行 `/zh translate`。`--offline` 或 `PI_OFFLINE=1` 禁止此扩展请求模型。启动器通过显式 `-e` 加载 `/zh`，因此 `--no-extensions` 仍保留它。需要完全绕开运行时可直接启动官方 `pi`。

翻译通过 `ctx.modelRegistry.complete` 构造独立请求，只传翻译指令与官方静态 UI 候选文本。模板表达式替换为 `{0}`、`{1}` 等编号，不传表达式、代码文件、会话、工具或运行时数据。响应须为等长 JSON 数组，逐条校验中文、长度、控制符、模板特殊字符与占位符顺序。无模型、离线、异常响应或模块解析失败时保留可用的本地译文或原文。

**升级与缓存**　升级官方 PI 后重启。每次启动读取版本与文件摘要，只重新提取内容变动的文件，词典或提取规则变化时重建索引。模块载入仍会解析实际源码。默认目录 `~/.pi-zh` 可通过 `PI_ZH_HOME` 改到其他私有目录。`settings.json` 保存开关及模型，`index.json` 保存扫描索引，`translations.json` 按英文原文复用译文。关闭进程后可移走单个文件重建。切换模型不会重译已有缓存。

自动提取仅覆盖标签、描述、标题、输入提示和特定显示调用中的短英文句子。比较值、命令及选项标识等不作为模型翻译目标。上游布局或帮助模板变化时可能保留英文，模型译文也可能需要人工修订。

### 验证新入口

```powershell
npm test                       # 模拟模型与增量缓存
node tools/check-help.mjs      # 8 组官方帮助
npm install --prefix pty-test  # 首次安装终端测试依赖
node pty-test/check.mjs        # 真实终端与 /zh status
```

帮助与终端测试使用临时 PI 目录和离线模式，PTY 使用无效测试密钥展示模型选择器。可设置 `NODE_PATH` 复用已有 `pty-test/node_modules`。

## 旧版快照用法（pi 1.10.0）

旧版把汉化产物生成到仓库内的 `package/`。以下安装、部署和快照维护步骤仅供旧版使用。

```powershell
git clone https://github.com/Makimasdog/pi-zh.git
cd pi-zh
pwsh ./install.ps1      # 从 npm 全局目录复制官方包 -> 生成快照 -> 打补丁
.\pi-zh.cmd             # 启动中文版，参数与 pi 完全一致
```

没有 pwsh 7 也能用 Windows PowerShell：`powershell -ExecutionPolicy Bypass -File ./install.ps1`（脚本是纯 ASCII，PS 5.1 不会因 cp936 解码报错）。

`pi-zh.cmd` 把参数原样透传，例如 `pi-zh.cmd --continue`、`pi-zh.cmd -p "..."`。汉化版与官方版共用 `~/.pi` 的登录、会话与配置。

想在任意目录直接敲 `pi-zh`，装一个全局启动器（写一个 shim 到 PATH 目录，默认 `D:\Programs\bin`）：

```powershell
pwsh ./install.ps1 -SkipCopy -InstallLauncher
# 或指定目录： pwsh ./install.ps1 -SkipCopy -InstallLauncher -LauncherDir "C:\some\bin"
pi-zh --version
```

shim 只是转发到本仓库的 `package/dist/cli.js`，所以**别挪动这个仓库目录**。PATH 是终端启动时读取的，装完发现 `pi-zh` 还不认识就新开一个终端（这也是 `claude`/`codex` 那批 PATH 问题的同一个原因）。

前置条件：本机已用 `npm i -g @earendil-works/pi-coding-agent` 装过官方 pi（脚本从这里取包），以及有 `node` 在 PATH。

`pty-test/check.mjs` 需要它自己的依赖，仓库未带 `node_modules`：`cd pty-test; npm i @lydell/node-pty`。

## 汉化范围

- 设置界面：全部 32 个设置项的名称、描述、选项名（含主题、思考等级、模型选择等子菜单）
- 启动页：logo 旁的快捷提示、`ctrl+o` 展开后的完整键位表、onboarding 文案
- `/` 命令补全：24 条内置斜杠命令的描述
- 各类选择器与对话框：模型选择、会话恢复、会话树、思考等级、登录/登出、项目信任、配置资源、分支摘要、外部编辑器
- `/hotkeys` 键位表、状态栏提示、错误与状态消息
- CLI 帮助：`pi --help` 与 `install / remove / config / update / list / auth / mcp --help` 的全部说明（选项、示例、环境变量、内置工具名）
- CLI 参数错误、鉴权提示

规模：**480 处字面量 + 203 处片段替换**（含 8 段整块帮助模板），共 46 个文件。

保持英文（有意不译）：

- 设置项的**取值**（`true`/`false`、`auto`、`one-at-a-time` 等）——它们会写进 `settings.json`，翻译即破坏语义
- 模型名、服务商名、主题名、协议名、命令名、路径
- `/bug` 报障流程里的按钮标签——`bug-report.js` 用标签原文做分支判断（`delivery === "Upload Report"`），翻译会改坏逻辑，整个文件排除在补丁外
- LaTeX 命令表（pi-tui `latex.js`）、主题 JSON schema 说明、调试输出
- `--help` 里的示例命令本身（`pi install npm:@foo/bar` 这类），只译了示例的注释与说明

## 原理

走的是官方包的 **unbundled 产物**：`package/dist/cli.js` → `dist/main.js` → `dist/modes/interactive/*.js`，而不是 `dist/bundle/`（bundle 是压缩后的 chunk，改起来又脆又难维护）。

bundle 里唯一的真实差别是 `enableCompileCache()`（启动加速）；官方入口用 node 执行，node 读 UTF-8 没问题，所以**不需要** oh-my-pi 汉化包那套 `Bun.Transpiler` 转译步骤。

`@earendil-works/pi-tui` 是 pi 的 TUI 依赖，部分界面文案（设置列表底部提示、keybinding 说明）在它里面。仓库里的 `package/` 是**完整复制**（含 `node_modules`），所以改 pi-tui 不会污染本机全局安装。

## 工具链

| 文件 | 作用 |
| --- | --- |
| `tools/lib/scanner.mjs` | 手写 JS 词法扫描器，拿到每个字符串字面量的精确区间、引号类型、是否含插值 |
| `tools/extract.mjs` | 扫描目标文件，导出 `ui-strings.json` 待译清单（按文件聚合出 `ui-preview.txt`） |
| `tools/list-templates.mjs` | 列出「含插值模板」里的英文片段——词典覆盖不到、必须走片段补丁的部分 |
| `tools/snapshot.mjs` | 把待改的 `.js` 原文件快照到 `orig/`，保证补丁可重复执行 |
| `tools/apply-zh.mjs` | 打补丁主脚本：还原基线 → 字面量替换 → 片段替换 → 语法校验 |
| `tools/check-risky.mjs` | 独立体检：找出「同时参与 `===`/`!==`/`case` 比较」的文案 |
| `tools/help-lines.mjs` | `--help` 专用：`dump` 把各命令帮助的源模板按行导出到 `help/en/`，`build` 用 `help/zh/` 逐行对照生成 `fragments-help.json` |
| `tools/check-help.mjs` | 逐个跑 8 个 `--help`，断言中文出现、关键英文消失 |
| `dict/*.json` | 英中词典（全局精确匹配） |
| `scoped/*.json` | 按文件生效的词典（如 `Yes`/`No` 只在图片选择器里翻译） |
| `fragments.json` | 原文片段替换（模板拼接、markdown 表格行、标签前缀） |
| `help/en`, `help/zh` | 帮助文本的英中逐行对照（行数必须严格相等，写 `@@KEEP@@` 表示保留原行） |
| `fragments-help.json` | 由 `help-lines.mjs build` 生成的帮助整块替换片段 |
| `pty-test/check.mjs` | 真实 ConPTY 里逐屏截图 + 断言（中文出现、关键英文消失） |

### 安全机制

1. **比较串拦截**：`apply-zh.mjs` 先扫描目标文件，凡是出现在 `=== "x"` / `!== "x"` / `case "x"` 里的文案，全局词典直接拒绝；`scoped` 条目只在该文件不参与比较时才放行。被拒绝的条目会写进 `patch-report.json` 的 `rejectedRisky`。
2. **键位置跳过**：字面量后面紧跟 `:` 的当作对象键，不改。
3. **语法校验**：改过的每个文件都用 `node --check` 复检，报错就整体失败（曾因片段 `Model:` 命中 `currentModel:` 把对象键改坏，就是这一步抓出来的）。
4. **PTY 验收**：`pty-test/check.mjs` 起真终端，跑首页 / `/settings` / `/hotkeys` / `/model` / `/` 补全 / `/name`，以及 `/zh status`，共 12 条中文断言和 5 条英文残留断言。当前 PTY 和帮助脚本均验证运行时入口。

## 复现与自己改词条

```powershell
node tools/snapshot.mjs       # 只在换版本后需要跑一次
node tools/apply-zh.mjs       # 改完 dict/ 或 fragments.json 后重跑
node tools/extract.mjs        # 换版本后重新出待译清单
node tools/help-lines.mjs dump    # 重新导出 --help 原文到 help/en/
node tools/help-lines.mjs build   # 按 help/zh/ 生成 fragments-help.json
node tools/check-help.mjs         # 8 个 --help 的中英文断言
cd pty-test; node check.mjs   # 真实终端验收
```

`apply-zh.mjs` 每次都从 `orig/` 重新读原文再打补丁，所以「改词条 → 重跑」不会叠加，也不会把上一版漏掉的英文固化进产物。

## 上游更新后重新汉化

1. `pwsh ./install.ps1`（重新复制包 + 重建快照 + 打补丁）
2. 看 `patch-report.json`：
   - `missingFragments` 非空 → 上游改了那句文案，去 `fragments.json` 更正 `find`
   - `unusedDict` 非空 → 词典条目在新版本里消失了，可删可留
   - `rejectedRisky` 非空 → 新版把某句文案拿去做比较了，需要改走 `scoped`
3. `node tools/extract.mjs`，对照 `ui-preview.txt` 补译新增文案
4. `node tools/help-lines.mjs dump`：看 `help/en/*.txt` 有没有多行；多了就同步 `help/zh/*.txt`（行数不等构建会直接失败，不会静默错位），再 `build`
5. `pty-test/check.mjs` 与 `tools/check-help.mjs` 必须全绿

## 目录

```
package/      官方 pi 包副本（含 node_modules），汉化产物写在这里   [gitignored]
orig/         待改文件的原文快照，补丁的可重复来源                  [gitignored]
dict/         全局词典
scoped/       按文件生效的词典
fragments.json 片段补丁
fragments-help.json  --help 整块替换片段（由 help/zh 生成）
help/en, help/zh     帮助文本逐行对照
tools/        扫描 / 提取 / 快照 / 打补丁 / 体检
pty-test/     真终端验收脚本
```

## 许可

MIT。汉化文本是对上游界面文案的翻译；补丁脚本、词典与工具为本仓库内容。
