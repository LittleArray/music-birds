# 曲库清单、音频说明与制谱工具链

本文档整理了 Music Birds 内置曲目对应的音频文件名、本地音频加载方式，以及仓库内置的自动化制谱、运镜编排、歌词导入脚本与 Agent Skills。

---

## 1. 音频加载方式

仓库默认不包含受版权保护的音频文件（`.gitignore` 已忽略 `public/audio/` 及 `.mp3` / `.wav` / `.flac` / `.ogg` / `.m4a` 等格式）。

有两种方式为曲目提供音频：

1. **本地开发目录**：将对应音频按下方文件名放入 `public/audio/` 目录，刷新页面即可播放。
2. **游戏内直接导入**：打开右上角 **设置 → 曲库**：
   - 对内置曲目点击该曲目右侧的 **「换音」**，即可临时或持久替换为本地音频文件（点击 **「还原」** 可恢复默认）。
   - 在下方 **「自定义导入」** 区域点击 **「导入谱面」** 与 **「导入音频」**，可加载任意自制 `.json` 乐谱与本地音频同步游玩。

---

## 2. 内置曲目与音频文件名

仓库当前内置 **16 首曲目谱面**（另附 1 首内置练习谱 `default`，无需音频），将音频按下列文件名放入 `public/audio/` 即可出声：

| 谱面 id | 曲目 | 音频文件名（`public/audio/`） |
| --- | --- | --- |
| `henceforth` | Henceforth (feat. IA) - Orangestar | `henceforth.mp3` |
| `m3-les-apollo` | M3 - Les Apollo | `m3-les-apollo.mp3` |
| `tiwate-folk` | 提瓦特民谣 | `tiwate-folk.mp3` |
| `nanatsukaze` | 空耳 - ナナツカゼ | `nanatsukaze.mp3` |
| `yimeng-qianxiao` | 一梦千宵 - 苏逸 / 洛天依 | `yimeng-qianxiao.mp3` |
| `zizai-free` | 自在 (Free) - BUTON | `zizai-free.mp3` |
| `at-the-edge` | At The Edge - 千坂 | `at-the-edge.mp3` |
| `journey` | Journey - Kirara Magic | `journey.mp3` |
| `last-day` | Last Day (Inst.) - SER | `last-day.mp3` |
| `make-a-move` | Make A Move - EMMA WAHLIN | `make-a-move.mp3` |
| `montagem-sin-nada` | MONTAGEM SIN NADA - Kyrex | `montagem-sin-nada.mp3` |
| `seaside-steps` | Seaside Steps - Orangestar | `seaside-steps.mp3` |
| `shana` | シャナ - Guiano / IA | `shana.mp3` |
| `dou-demo-ii-ya` | どおでもいいや - さんうさぎ | `dou-demo-ii-ya.mp3` |
| `nemurenai-yoru` | ねむれないよる (feat. 可不) - shizuku | `nemurenai-yoru.mp3` |
| `xiao-tuan-yuan` | 小团圆 - 兰音Reine / 徐梦圆 | `xiao-tuan-yuan.mp3` |

新增内置曲目时，将生成的 `.ts` 谱面放在 `src/game/beatmaps/`，并把导出常量注册到 [src/game/beatmapLoader.ts](../src/game/beatmapLoader.ts) 的 `PRESET_BEATMAPS` 中即可在设置页显示。

---

## 3. 自动化制谱、运镜与歌词脚本

仓库 `scripts/` 目录提供完整的命令行制谱工具链（详细参数说明见 [乐谱 JSON 格式规范](./beatmap-format.md#自动制谱与自动运镜脚本)）：

| 脚本 | 用途 |
| --- | --- |
| [scripts/generate-beatmap.py](../scripts/generate-beatmap.py) | 相位锁定自动制谱（恒定/动态网格自动判别 + 4 拍小节强弱拍锁定），支持 `--density`、`--demucs`、`--preview-audio`，默认自动联动生成运镜/主题/音效 |
| [scripts/generate-segmented-beatmap.py](../scripts/generate-segmented-beatmap.py) | 分段多频段律动模板制谱管线，适合前奏/副歌编曲反差大的曲目 |
| [scripts/generate-choreography.py](../scripts/generate-choreography.py) | 独立为任意 `.ts` / `.json` 乐谱自动生成镜头演出（`events`）、主题切换（`theme`）与分段打击音（`hitSounds`） |
| [scripts/import-ttml-lyrics.py](../scripts/import-ttml-lyrics.py) | 逐字歌词导入器（支持 AMLL TTML 数据库、酷狗 KRC 回退及本地 `.ttml` / `.krc` / Enhanced `.lrc`），自动写入 `beatTexts` |
| [scripts/generate-kick-beatmap.py](../scripts/generate-kick-beatmap.py) | 旧版 Demucs 低频底鼓提取脚本，适用于底鼓瞬态极清晰的曲目 |

快速示例：

```bash
python scripts/generate-beatmap.py public/audio/<slug>.mp3 src/game/beatmaps/<slug>.ts \
  --title "<曲名> - <艺人>" --audio-url "/audio/<slug>.mp3" --export-name <SLUG>_BEATMAP
```

---

## 4. 项目内置 Agent Skills

仓库 `.agents/skills/` 目录内置了 4 个面向制谱与编舞工作流的 Skill：

- **`beatmap-generate`**：自动制谱全流程与平台自适应 PyTorch / Demucs 环境配置。
- **`beatmap-audit-fix`**：全曲拍点审计、半拍偏移/漂移/动态追踪抖动诊断与批量修复。
- **`beatmap-choreography`**：镜头动效（`events`）、主题切换（`theme`）、分段音效（`hitSounds`）编排与合理性校验（含 `lint_choreography.py`）。
- **`beatmap-lyrics`**：按需逐字歌词导入与 `beatTexts` 校准（仅在用户明确要求导入歌词时触发）。
