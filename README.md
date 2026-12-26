# Music Birds · 音乐飞鸟

[![License](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](./LICENSE)

基于 **Vue 3 + TypeScript + Vite + PixiJS (WebGL)** 构建的节奏向 Flappy Bird 音游（不支持 WebGL 时自动降级至 Canvas 2D），融合《冰与火之舞》(ADOFAI) 风格的轨道计时、精准判定、动态海拔场景与镜头演出体验。

## 特性

- **PixiJS WebGL 渲染管线（Canvas 2D 自动降级）**：基于 PixiJS v8 WebGL 硬件渲染，相机缩放/旋转/平移由 GPU 矩阵直接驱动，配合预烘焙纹理、零分配 Sprite 对象池与精确视口边界计算（任意视角/横竖屏无白边穿帮）；无 WebGL 环境自动无缝回退至 Canvas 2D。
- **红蓝伴飞小鸟、动态拖尾与拍点文字**：红/蓝迷你伴飞小鸟环绕主角振翅旋转并在移动时生成真实动态红蓝拖尾，搭配主题色砖块式飞行路径、拍点锁相中心线（折点零抽搐）与已过拍点判定色点；曲谱支持通过 `beatTexts` 在命中指定拍子时于 `Perfect!` 等判定浮字下一行同步显示自定义文字（如逐字歌词）；长前奏曲目自动平飞巡航并以标准抛物线接入第一拍。
- **全键盘监听、五档判定与分曲目 10,000 分制**：游玩中除暂停（`Esc` / `P`）与重开（`R`）外，全键盘任意按键或触屏点击均可触发拍点；支持 `Perfect! / EPerfect! / LPerfect! / Early! / Late!` 五档判定、`P / S / A / B / C / D` 评级与固定 **10,000 分** 总分制（达到 `2500` 分解锁黄金小鸟彩蛋），**每首曲目独立记录最高分与通关成绩**。
- **宽松 / 严格模式与检查点云朵**：宽松模式具备 `95–165 ms` 过早宽容消耗窗与密集段最近拍自动对齐，错拍后也能立刻接回节奏；远离拍点的空挥不破坏飞行轨迹（连续 3 次空挥触发过载失败）。每 32 拍自动生成发光**特殊检查点云朵**，失误后可带 3 秒音频预导续关。
- **TAS 纠错与 AUTO 自动演示分离**：
  - **TAS 纠错**：保留与无 TAS 完全一致的 `±95 ms` 手动判定轴，仅在真正漏拍后自动兜底保命；自动补拍计 `0` 分，手动命中同标准计分，**开启/关闭 TAS 得分完全可比**。
  - **AUTO 自动演示**：全程 `0 ms` 精准自动敲击并**实时计分**（可累加至 `10000` 分并触发黄金小鸟），同时屏蔽手动误触，专门用于观演运镜、听谱与欣赏特效；不覆盖手动游玩的最高分与曲目记录。
- **设置页曲目独立换谱、换音频与试听**：歌曲列表支持为每首曲目单独更换 `.json` 谱子（自动保留原音频）、单独替换本地音频、一键还原默认，以及直接点击 **▶ 试听 / ■ 停止**（与静音、BGM 音量联动）。
- **Web Audio 同源时钟与实时早晚判定条**：BGM 优先预解码为 Web Audio `AudioBuffer` 与点击音效共用同一硬件时钟，暂停/继续恢复倒计时直接锁定音频时钟消除累积漂移；游玩时画面底部实时显示 **Early ← 0 → Late 偏差条**，配合设置页 **120 BPM 实时听拍校准器** 与结算页一键偏移建议。
- **动态海拔场景、夜间星空光源与观星彩蛋**：根据乐谱轨迹上下限实时映射海拔——低空呈现草地、旋转风车、飘烟小屋、树木与木栅栏；深色主题（`midnight` 午夜 / `cyber` 赛博）自动呈现**高密度闪烁星空、亮星柔光星芒与流星**，点亮风车灯、暖光窗、路灯与萤火虫，并有概率在前景草地刷出**成对观星小人彩蛋（坐着指星 / 望远镜观星 / 并肩依偎 / 躺草地仰望 4 种差分）**；高空浮现多层动画前景云海与气流丝带。
- **防误触弹窗保护**：设置与暂停弹窗点击遮罩不关闭（需点按钮或按 `Esc`）；暂停/失败/通关弹窗弹出时按钮与快捷键自动锁定 **3 秒**，防止刚打完拍子手滑误点。
- **自动化制谱、审计与运镜管线**：
  - [scripts/generate-beatmap.py](scripts/generate-beatmap.py)：高精度定速（恒定/动态网格自动判别）+ 小节强弱拍相位锁定，支持 `--density`、`--demucs`、`--preview-audio`，并默认一键联动生成运镜/主题/音效。
  - [scripts/generate-choreography.py](scripts/generate-choreography.py)：可独立为任意 `.ts` / `.json` 乐谱自动生成镜头演出（`events`）、主题切换（`theme`）与分段点击音效（`hitSounds`）。
  - [scripts/generate-kick-beatmap.py](scripts/generate-kick-beatmap.py)：保留旧版 Demucs 低频底鼓提取脚本（适用于底鼓极清晰的曲目，如内置《空耳 - ナナツカゼ》）。
  - 项目 Agent Skills（`.agents/skills/`）：内置 `beatmap-generate`（自动制谱与平台自适应 PyTorch 选型）、`beatmap-audit-fix`（全曲拍点审计、半拍/滑移诊断与修复）、`beatmap-choreography`（运镜与场景切换编排）与 `beatmap-lyrics`（按需逐字歌词导入，默认不执行，仅在明确要求时触发）。

## 操作一览

| 场景 | 按键 / 操作 | 说明 |
| --- | --- | --- |
| 游玩中 | **任意键** / 点击画面 | 扇翅并判定当前拍点（排除修饰键、`F1–F12`、`Tab`） |
| 游玩中 / 暂停 | `Esc` 或 `P` | 暂停 / 带 3 秒音频预导继续（暂停弹窗锁定 3 秒后可继续） |
| 任意状态 | `R` | 立即从头重新开始 |
| 准备 / 结算 | `Space` / `↑` / `W` | 开始游戏 / 从检查点续关（结算弹窗弹出 3 秒锁定后生效） |
| 弹窗遮罩 | 点击遮罩 | 不关闭弹窗，需点按钮或按 `Esc` 确认 |

## 快速开始

```bash
pnpm install
pnpm dev
```

> 若全局未安装 `pnpm`，可使用 `corepack pnpm install` 与 `corepack pnpm dev`。

常用命令：

```bash
pnpm typecheck  # TypeScript & Vue 类型检查
pnpm build      # 生产构建（输出至 dist/）
pnpm preview    # 预览构建产物
```

## 音频说明

仓库默认不包含版权音频文件（`.gitignore` 已忽略 `public/audio/` 与所有音频格式）。  
游玩内置曲目或任意自制谱面时，可将对应音频放到 `public/audio/` 目录，或在游戏内打开 **设置 → 导入音频 (.mp3 / .wav)** 选择本地音频文件同步播放。

### 内置曲目与音频文件名

内置 15 首谱面（外加 1 首练习谱），音频需按下列文件名放入 `public/audio/` 才会出声：

| 谱面 id | 曲目 | 音频文件名 |
| --- | --- | --- |
| `henceforth` | Henceforth (feat. IA) - Orangestar | `henceforth.mp3` |
| `m3-les-apollo` | M3 - Les Apollo | `m3-les-apollo.mp3` |
| `tiwate-folk` | 提瓦特民谣 | `tiwate-folk.mp3` |
| `nanatsukaze` | 空耳 - ナナツカゼ | `nanatsukaze.mp3` |
| `yimeng-qianxiao` | 一梦千宵 - 苏逸_Suyi / 洛天依Official | `yimeng-qianxiao.mp3` |
| `zizai-free` | 自在（Free） - BUTON | `zizai-free.mp3` |
| `at-the-edge` | At The Edge - 千坂 | `at-the-edge.mp3` |
| `journey` | Journey - Kirara Magic / ugumugu | `journey.mp3` |
| `last-day` | Last Day (Inst.) - SER | `last-day.mp3` |
| `make-a-move` | Make A Move - EMMA WAHLIN | `make-a-move.mp3` |
| `montagem-sin-nada` | MONTAGEM SIN NADA - Kyrex / Trispect | `montagem-sin-nada.mp3` |
| `seaside-steps` | Seaside Steps - Orangestar | `seaside-steps.mp3` |
| `shana` | シャナ - Guiano / IA | `shana.mp3` |
| `dou-demo-ii-ya` | どおでもいいや - さんうさぎ / 花隈千冬 | `dou-demo-ii-ya.mp3` |
| `nemurenai-yoru` | ねむれないよる (feat. 可不) - shizuku / 可不 | `nemurenai-yoru.mp3` |

新增曲目可用自动制谱脚本一键生成谱面（默认走全混音分析；加 `--demucs` 会先分离鼓轨，更准但慢很多）：

```bash
python scripts/generate-beatmap.py public/audio/<slug>.mp3 src/game/beatmaps/<slug>.ts \
  --title "<曲名> - <艺人>" --audio-url "/audio/<slug>.mp3" --export-name <SLUG>_BEATMAP
```

生成后把导出的常量注册到 [src/game/beatmapLoader.ts](src/game/beatmapLoader.ts) 的 `PRESET_BEATMAPS` 即可在设置页看到。

## 文档索引

- 📘 **玩法与校准指南**：[docs/gameplay-guide.md](docs/gameplay-guide.md)（10,000 分制、判定权重、宽松/严格规则、TAS 与 AUTO 模式、海拔场景与延迟校准说明）
- 🎼 **乐谱 JSON 规范**：[docs/beatmap-format.md](docs/beatmap-format.md)（`taps` / `sections`、`events` 镜头主题演出、`hitSounds` 分段音效、`beatTexts` 拍点文字、自动制谱与自动运镜脚本）

## 开源协议

本项目采用 [Apache License 2.0](./LICENSE) 开源协议。欢迎通过 Issue 与 Pull Request 参与贡献（请勿在 PR 中提交受版权保护的音频文件）。
