# Music Birds · 音乐飞鸟

基于 **Vue 3 + TypeScript + Vite + Canvas 2D** 构建的节奏向 Flappy Bird 音游，融合《冰与火之舞》(ADOFAI) 风格的轨道计时、精准判定与演出体验。

## 特性

- **红蓝伴飞小鸟与砖块路径**：红/蓝迷你伴飞小鸟环绕主角振翅旋转作为可视化节拍器，搭配主题色砖块式飞行路径与已过拍点判定色点。
- **全键盘监听与五档判定**：游玩中除暂停（`Esc` / `P`）与重开（`R`）外，全键盘任意按键均可触发拍点；支持 `Perfect! / EPerfect! / LPerfect! / Early! / Late!` 五档判定、`P / S / A / B / C / D` 评级、落点平滑吸附与每曲最佳记录。
- **宽松 / 严格模式与检查点云朵**：宽松模式允许偶发过早点击（连续 3 次过早触发过载失败），严格模式拍外点击即失败；每 32 拍自动生成发光**特殊检查点云朵**，失误后可带 3 秒音频预导续关。
- **TAS 永不失败模式**：自动补漏拍并在画面标注 `AUTO`，结算页采用专属 `TAS / 辅助模式` 卡片并统计自动补拍次数，不污染正式评级与最佳记录。
- **6 种点击音效与独立音量**：内置底鼓、拍手、军鼓、木鱼、踩镲、风铃 6 种零延迟 Web Audio 打击音效，支持 **音乐（BGM）/ 音效（SFX）独立音量滑块**，并允许曲谱按时间段或拍号自定义每段音效。
- **单一双向偏移与实时校准**：支持 `-300 ~ +300 ms` 双向全局偏移、内置 **120 BPM 实时听拍校准器**，并在结算页根据本局平均早晚误差给出「一键应用」建议。
- **速度挑战与动态镜头**：支持 `1× ~ 1.5×` 变速挑战（音画同步加速）、脚本化镜头演出（缩放、360° 桶滚、震屏、色散、主题渐变/硬切）与全屏自适应画布。
- **自定义乐谱与自动制谱**：支持在设置页导入 JSON 乐谱与本地音频文件。仓库内置 [scripts/generate-beatmap.py](scripts/generate-beatmap.py)（全曲节拍跟踪 + 中高频清晰拍点筛选，适合大多数歌曲），也保留 [scripts/generate-kick-beatmap.py](scripts/generate-kick-beatmap.py)（Demucs 低频底鼓提取，适合底鼓清晰的曲子）。

## 操作一览

| 场景 | 按键 / 操作 | 说明 |
| --- | --- | --- |
| 游玩中 | **任意键** / 点击画面 | 扇翅并判定当前拍点（排除修饰键、`F1–F12`、`Tab`） |
| 游玩中 / 暂停 | `Esc` 或 `P` | 暂停 / 带 3 秒音频预导继续 |
| 任意状态 | `R` | 立即从头重新开始 |
| 准备 / 结算 | `Space` / `↑` / `W` | 开始游戏 / 从检查点续关（结算 0.5s 保护后生效） |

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
游玩内置的 `空耳 - ナナツカゼ` 谱面或任意自制谱面时，可将音频放到 `public/audio/nanatsukaze.mp3`，或在游戏内打开 **设置 → 导入音频 (.mp3 / .wav)** 选择本地音频文件同步播放。

## 文档索引

- 📘 **玩法与校准指南**：[docs/gameplay-guide.md](docs/gameplay-guide.md)（判定权重、宽松/严格规则、检查点云朵、TAS 辅助模式、音效与实时校准说明）
- 🎼 **乐谱 JSON 规范**：[docs/beatmap-format.md](docs/beatmap-format.md)（`taps` / `sections`、`events` 镜头主题演出、`hitSounds` 分段音效与自动制谱）
