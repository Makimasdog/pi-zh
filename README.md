# pi 汉化包（pi 1.10.0）

对 `@earendil-works/pi-coding-agent`（命令 `pi`）的交互界面做简体中文汉化。官方包本体不动，汉化产物在仓库内的 `package/` 里生成。

## 用法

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
4. **PTY 验收**：`pty-test/check.mjs` 起真终端，跑首页 / `/settings` / `/hotkeys` / `/model` / `/` 补全 / `/name`，11 条中文断言 + 5 条英文残留断言。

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
