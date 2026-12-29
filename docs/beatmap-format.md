# Music Birds 乐谱（Beatmap）格式说明

Music Birds 支持使用标准 **JSON** 文件描述乐谱，可在游戏右上角 **设置 → 导入乐谱 (.json)** 中直接加载，并搭配本地音频文件（`.mp3` / `.wav` / `.ogg` / `.m4a` 等）同步游玩。

---

## 两种谱面模式

乐谱 JSON 根节点为一个对象（`{ ... }`），必须在 **`taps`**（精确时间戳模式）与 **`sections`**（BPM 分段模式）中至少提供一项。当两者同时存在时，优先使用 `taps`。

### 1. 精确时间戳模式（`taps`）— 推荐

适合由 **Demucs 鼓轨分离**、DAW 导出或手动打点得到的真实歌曲谱面，可精确表达切分音、休止、变速和鼓点瞬态。

```json
{
  "title": "我的自定义歌曲",
  "bpm": 145,
  "offset": 0,
  "taps": [0.834, 1.662, 2.49, 3.317, 3.731, 4.145]
}
```

### 2. BPM 分段模式（`sections`）

适合快速编写固定节拍或分段变速的练习谱。

```json
{
  "title": "变速练习谱",
  "offset": 0.8,
  "sections": [
    { "bpm": 96, "beats": 8 },
    { "bpm": 120, "beats": 8 },
    { "bpm": 108, "beats": 8 },
    { "bpm": 132, "beats": 8 }
  ]
}
```

---

## 字段说明

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `title` | `string` | 否 | 曲目名称，显示在开始面板与设置页中（未填时默认使用文件名） |
| `bpm` | `number` | 否 | 参考 BPM（仅用于界面展示，不影响 `taps` 实际拍点时间） |
| `offset` | `number` | 否 | 全局时间偏移（单位：**秒**，默认 `0`），会加到所有拍点时间戳上 |
| `gravity` | `number` | 否 | 自定义重力加速度（单位：画布高度 / s²，默认 `2.2`），适合低 BPM 或特殊抛物线手感 |
| `flap` | `number` | 否 | 自定义单次扇翅初速度（单位：画布高度 / s，向上速率，正负值均可） |
| `audioUrl` | `string` | 否 | 可选音频路径/URL；本地导入音频时会优先使用用户在设置页选择的音频文件 |
| `theme` | `ThemeId` | 否 | 曲目初始主题色（默认 `daylight`），可选值见下方主题表 |
| `hitSound` | `HitSoundId` | 否 | 曲目默认点击音效（默认 `kick`），可选 `kick / clap / snare / woodblock / hat / bell` |
| `hitSounds` | `HitSoundSection[]` | 否 | 分段点击音效数组，可按时间段（`from`/`to`）或拍号（`fromBeat`/`toBeat`）指定某一段使用的点击音效 |
| `taps` | `number[]` | 二选一 | 拍点时间戳数组（单位：**秒**，必须为非负数字，导入时会自动升序排序） |
| `sections` | `Section[]` | 二选一 | BPM 分段数组，每项为 `{ "bpm": number, "beats": number }` |
| `events` | `CameraEvent[]` | 否 | 镜头演出事件数组，可在指定时刻触发大范围缩放、旋转（含 360° 桶滚）、平移、震屏、色散与闪屏 |
| `effects` | `SceneEffectEvent[]` | 否 | 全屏场景演出特效数组（如 `grandFireworks` 烟花演出），受设置页「场景特效」开关控制 |
| `beatTexts` | `BeatText[]` | 否 | 拍点文字数组，可按拍子序号（`beat`）或时间戳（`t`）在命中该拍时于 `Perfect!` 等判定浮字下一行显示自定义文字 |

### `sections` 单项校验规则

- `bpm`：数字，范围 `20 ~ 600`
- `beats`：正整数，范围 `1 ~ 1024`

---

## 镜头演出事件（`events`）

乐谱可通过 `events` 字段编排与音乐同步的镜头运动。所有时间 `t` 会自动叠加乐谱 `offset` 以及玩家的全局延迟偏移（`offsetMs`），确保镜头演出与拍点精准对齐。

### `CameraEvent` 字段说明

| 字段 | 类型 | 默认值 | 范围 / 可选值 | 说明 |
| --- | --- | --- | --- | --- |
| `t` | `number` | 必填 | `>= 0` | 事件触发时间（单位：**秒**） |
| `duration` | `number` | `0.4` | `>= 0` | 过渡时长（单位：**秒**；`0` 表示瞬间切镜） |
| `easing` | `string` | `"easeInOut"` | `linear` / `easeIn` / `easeOut` / `easeInOut` / `elastic` / `backOut` | 缓动曲线 |
| `zoom` | `number` | 保持当前 | `0.35 ~ 3.0` | 目标镜头缩放倍率（`< 1` 广角拉远，`> 1` 特写拉近） |
| `rotate` | `number` | 保持当前 | `-3600 ~ 3600` | 目标镜头绝对旋转角度（单位：**度**；如从 `0` 到 `360` 即 360° 整圈桶滚） |
| `panX` | `number` | 保持当前 | `-0.5 ~ 0.5` | 目标水平偏移（占画布高度比例） |
| `panY` | `number` | 保持当前 | `-0.5 ~ 0.5` | 目标垂直偏移（占画布高度比例） |
| `shake` | `number` | `0` | `0 ~ 1` | 一次性创伤抖动冲量 |
| `chroma` | `number` | `0` | `0 ~ 1` | 一次性 RGB 色散冲击强度 |
| `flash` | `number` | `0` | `0 ~ 1` | 一次性闪屏强度 |
| `flashColor` | `string` | `"white"` | `white` / `accent` / `warning` / `danger` | 闪屏颜色（自动跟随主题变量） |
| `theme` | `ThemeId` | 保持当前 | `daylight` / `sunset` / `midnight` / `sakura` / `cyber` / `forest` / `newyear` | 切换配色主题：**`duration: 0` 为硬切，`duration > 0` 为平滑渐变**（画布、HUD 与按钮同步变色） |

### 内置主题色（`ThemeId`）

| ID | 名称 | 风格说明 |
| --- | --- | --- |
| `daylight` | 晴空 | 明亮白底 + 晴空蓝 + 翠绿管道（默认） |
| `sunset` | 落日 | 暖杏黄昏 + 落日珊瑚橙 + 青绿管道 |
| `midnight` | 午夜 | 深蓝夜空 + 霓虹天青 + 荧光薄荷管道（带星空与观星彩蛋） |
| `sakura` | 樱雪 | 柔粉樱霜 + 绯樱洋红 + 抹茶绿管道 |
| `cyber` | 赛博 | 暗紫黑底 + 脉冲洋红 + 电光青管道（带星空与观星彩蛋） |
| `forest` | 森屿 | 晨雾浅绿 + 森林深翠 + 松青管道 |
| `newyear` | 新春 | 暖红庆典夜空 + 朱砂金红 + 灯笼/烟花氛围 |

### 场景演出特效（`effects`）

除镜头运动外，乐谱还可通过 `effects` 触发全屏场景演出特效（受 **设置 → 玩法 → 场景特效** 开关控制）：

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `t` | `number` | 是 | 特效起始时间（秒，自动叠加 `offset` 与延迟偏移） |
| `duration` | `number` | 是 | 持续时长（秒） |
| `effect` | `"grandFireworks"` | 是 | 特效类型（当前内置全屏节日烟花 `grandFireworks`） |
| `intensity` | `number` | 否 | 强度倍率（默认 `1.0`） |

> **小技巧**：如果希望在同一个时刻「**硬切主题** + **平滑推进镜头**」，可在同一 `t` 写两条事件：一条 `{ "t": 19.76, "duration": 0, "theme": "midnight" }`，另一条 `{ "t": 19.76, "duration": 0.45, "zoom": 1.24 }`。

### 镜头演出示例

```json
{
  "title": "镜头演出示例",
  "bpm": 128,
  "offset": 0,
  "taps": [0.5, 1.0, 1.5, 2.0, 2.5, 3.0, 3.5, 4.0, 4.5, 5.0],
  "events": [
    { "t": 0.5, "duration": 0.5, "zoom": 1.25, "rotate": -10, "easing": "backOut" },
    { "t": 2.0, "duration": 1.2, "zoom": 0.72, "rotate": 12, "easing": "easeInOut" },
    {
      "t": 3.5,
      "duration": 1.0,
      "zoom": 1.3,
      "rotate": 360,
      "easing": "easeInOut",
      "shake": 0.55,
      "chroma": 0.75,
      "flash": 0.4,
      "flashColor": "warning"
    },
    { "t": 5.0, "duration": 0.6, "zoom": 1.0, "rotate": 360, "easing": "easeOut" }
  ]
}
```

> **提示**：`rotate` 是累计目标角度。执行完 `0 -> 360` 整圈旋转后，后续事件若想保持正向不倒转，应继续写 `360`（或 `375`、`720` 等），而不是写回 `0`（写回 `0` 会反向旋转一圈）。

---

## 分段点击音效（`hitSound` / `hitSounds`）

乐谱可通过 `hitSound` 设置整曲默认点击音效，并通过 `hitSounds` 为不同段落切换音效（后声明的规则可覆盖先声明的重叠区间）。玩家在设置页选择 **「跟随乐谱」** 时生效。

可选预设（`HitSoundId`）：`kick`（底鼓）、`clap`（拍手）、`snare`（军鼓）、`woodblock`（木鱼）、`hat`（踩镲）、`bell`（风铃）。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `sound` | `HitSoundId` | 必填，该段落使用的点击音效预设 |
| `from` | `number` | 可选，起始时间（秒，自动叠加 `offset` 与延迟偏移）；省略表示从曲首开始 |
| `to` | `number` | 可选，结束时间（秒，闭区间）；省略表示延续到曲末 |
| `fromBeat` | `number` | 可选，起始拍序号（0-based 整数，闭区间）；优先于 `from`/`to` |
| `toBeat` | `number` | 可选，结束拍序号（0-based 整数，闭区间）；省略表示延续到最后一拍 |

```json
{
  "hitSound": "kick",
  "hitSounds": [
    { "sound": "woodblock", "from": 0, "to": 19.7 },
    { "sound": "snare", "from": 30.3, "to": 33.2 },
    { "sound": "clap", "fromBeat": 120, "toBeat": 180 },
    { "sound": "bell", "from": 152.0 }
  ]
}
```

---

## 拍点文字（`beatTexts`）

乐谱可通过 `beatTexts` 为特定拍点配置自定义文字（如逐字歌词、段落提示、`READY / DROP / FINISH` 等）。命中该拍时，原有 `Perfect!` / `EPerfect!` / `Early!` / `AUTO` 判定浮字保持不变，并在其**正下方第二行**同步弹出对应的拍点文字。

| 字段 | 类型 | 必填 | 默认值 | 范围 / 可选值 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `text` | `string` | 是 | — | 非空字符串 | 命中该拍时显示在判定浮字下一行的自定义文字 |
| `beat` | `number` | 二选一 | — | `>= 0` 整数 | 0-based 拍子序号（同时提供 `beat` 与 `t` 时优先使用 `beat`） |
| `t` | `number` | 二选一 | — | `>= 0`（秒） | 目标时间戳（自动叠加 `offset` 与延迟偏移，吸附到最近的拍点） |
| `color` | `BeatTextColor` | 否 | `"text"` | `text` / `accent` / `warning` / `success` / `danger` | 文字颜色（自动跟随当前主题变量） |
| `scale` | `number` | 否 | `1.0` | `0.5 ~ 2.5` | 字号缩放倍率 |

```json
{
  "beatTexts": [
    { "beat": 0, "text": "READY", "color": "accent" },
    { "beat": 3, "text": "起飞！", "color": "warning", "scale": 1.15 },
    { "t": 3.5, "text": "DROP", "color": "danger", "scale": 1.3 },
    { "beat": 11, "text": "FINISH", "color": "success" }
  ]
}
```

---

## 制谱与游玩建议

1. **首拍前留出准备时间**：游戏会在开始前进行 `3-2-1` 倒计时，进入游玩后若 `taps[0] < 0.2s`，引擎会自动将整谱整体后移以满足最小起飞时间（`0.2s`）。建议让第一个拍点位于 `0.5s` 之后。
2. **避免过长无拍空白**：小鸟依靠拍点扇翅维持高度，若歌曲存在较长的无鼓前奏或间奏（> 1.5s），建议按歌曲 BPM 补入二分音符（每 2 拍 1 次）过渡拍点，保证轨迹平滑。
3. **合理拍点间隔**：当前判定窗口为 `±95 ms`（`Perfect ≤ 35ms`、`E·L Perfect ≤ 65ms`、`Early·Late ≤ 95ms`），建议相邻拍点间隔不小于 `0.18s`。
4. **自动检查点云朵**：引擎会自动在每 **32 拍**（距离曲末至少 8 拍）放置发光的**特殊检查点云朵**，失误后可带 3 秒音频预导从检查点续关。
5. **延迟校准**：若不同设备或蓝牙耳机存在延迟，无需修改谱面 JSON，直接在 **设置 → 校准** 中分别调整音频偏移（`-300 ~ +300 ms`）与输入偏移（`-200 ~ +200 ms`），也可使用内置的 **120 BPM 实时听拍校准器** 或根据结算页的平均早晚偏差提示一键应用：
   - **负值（`−`）**：拍点提前（感觉总判 Early 偏早时往 `−` 调）
   - **正值（`+`）**：拍点延后（感觉总判 Late 偏晚时往 `+` 调）

---

## 自动制谱与自动运镜脚本

### 1. 相位锁定自动制谱（推荐）

[scripts/generate-beatmap.py](../scripts/generate-beatmap.py) 通过高精度相位梳状滤波定速，并自动判别恒定速与变速曲目（恒定速锁定精确网格，变速/自由拍曲目切换高紧度动态网格），再按 4 拍小节强弱拍相位锁定生成谱面（杜绝 3 拍跳导致的正反拍翻转）。默认还会自动联动 [scripts/generate-choreography.py](../scripts/generate-choreography.py) 一键生成运镜、主题切换与分段音效：

```bash
python3 scripts/generate-beatmap.py \
  path/to/song.flac \
  src/game/beatmaps/my-song.ts \
  --title "曲目名称" \
  --audio-url "/audio/my-song.mp3" \
  --export-name MY_SONG_BEATMAP
```

常用参数：
- `--density easy|normal|full`：控制密度（默认 `normal`：主副歌每 1 拍、前奏/间奏平滑降为同相位每 2 拍；`easy` 快歌全程同相位每 2 拍）。
- `--demucs`：启用 Demucs (`htdemucs`) 先分离鼓轨再跟踪定拍（CPU 较慢但复杂混音精度最高）。
- `--bpm-hint <BPM>` / `--dynamic-grid`：手动指定参考 BPM 或强制动态网格。
- `--preview-audio out.mp3`：导出将木鱼节拍器叠在原曲上的试听音频，方便快速听测校准。
- `--palette auto|bright|neon|warm|nature` / `--intensity subtle|normal|wild` / `--no-choreography`：控制或跳过自动运镜、主题与音效生成。
- 依赖：`ffmpeg`，以及 Python 包 `numpy`、`scipy`、`librosa`、`soundfile`（使用 `--demucs` 时另需 `torch`、`demucs`）。

### 2. 独立自动运镜 / 主题 / 分段音效脚本

[scripts/generate-choreography.py](../scripts/generate-choreography.py) 可单独对任意已有 `.ts` 或 `.json` 乐谱运行，根据音频响度、低频能量、频谱亮度与拍点密度自动划分乐句段落，生成 `theme`、`events`（含 Drop 硬切与高潮 360° 桶滚）以及 `hitSound` / `hitSounds`：

```bash
# 默认原地更新谱面文件，也可用 -o 指定新输出路径
python3 scripts/generate-choreography.py \
  path/to/song.mp3 \
  src/game/beatmaps/my-song.ts \
  --palette auto \
  --intensity normal
```

### 3. 分段多频段律动模板制谱

[scripts/generate-segmented-beatmap.py](../scripts/generate-segmented-beatmap.py) 支持按乐曲结构分段提取多频段律动模板，适合前奏/间奏与副歌编曲反差较大的曲目（如古筝循环 + 连续鼓点段落）。

### 4. 逐字歌词导入（`beatTexts`）

[scripts/import-ttml-lyrics.py](../scripts/import-ttml-lyrics.py) 可自动从 AMLL TTML 数据库或酷狗 KRC（亦支持本地 `.ttml` / `.krc` / Enhanced `.lrc`）获取逐字歌词并对齐写入谱面的 `beatTexts` 字段。

### 5. 低频底鼓模式（旧版）

[scripts/generate-kick-beatmap.py](../scripts/generate-kick-beatmap.py) 使用 Demucs (`htdemucs`) 分离鼓轨并提取 30–150Hz 低频底鼓。适合底鼓本身非常清晰、且希望完全贴合底鼓瞬态的歌曲（例如内置《空耳 - ナナツカゼ》）：

```bash
python3 scripts/generate-kick-beatmap.py \
  path/to/song.mp3 \
  src/game/beatmaps/my-song.ts \
  --title "曲目名称" \
  --audio-url "/audio/my-song.mp3" \
  --export-name MY_SONG_BEATMAP
```

也可在设置页点击 **「下载 JSON 模板」** 快速获取一份标准 JSON 示例文件进行修改导入。
