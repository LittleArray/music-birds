# Flying Birds · 飞鸟音游

基于 **Vue 3 + TypeScript + Vite + Canvas 2D** 构建的节奏向 Flappy Bird 小游戏。

## 特性

- **精准节奏判定**：`120Hz` 固定步长物理模拟，`PERFECT / GREAT / GOOD` 实时判定与连击统计，支持 `TAS 纠错` 模式预览整曲轨迹。
- **动态镜头与打击感**：弹簧缩放、荷兰角微倾、创伤抖动、撞击硬卡帧（Hitstop）+ RGB 色散、小鸟挤压拉伸、流光残影与多类型粒子。
- **全屏自适应画布**：任意竖屏 / 横屏 / 超宽屏分辨率自适应，物理比例与碰撞判定与宽高比无关。
- **独立设置页与自定义导入**：支持导入自定义 **JSON 乐谱** 与 **本地音频文件**（`.mp3` / `.wav` / `.ogg` 等），支持 ±5ms 输入/音频延迟校准。
- **Demucs 自动制谱脚本**：内置 [scripts/generate-beatmap.py](scripts/generate-beatmap.py)，可从任意歌曲自动分离鼓轨并提取低频底鼓。

## 快速开始

```bash
pnpm install
pnpm dev
```

常用命令：

```bash
pnpm typecheck  # TypeScript & Vue 类型检查
pnpm build      # 生产构建（输出至 dist/）
pnpm preview    # 预览构建产物
```

## 音频说明

仓库默认不包含版权音频文件（`.gitignore` 已忽略 `public/audio/` 与所有音频格式）。  
游玩内置的 `空耳 - ナナツカゼ` 谱面或任意自制谱面时，打开游戏内 **设置 → 导入音频 (.mp3 / .wav)** 选择本地音频文件即可同步播放。

## 乐谱格式文档

完整的乐谱 JSON 规范、示例与 Demucs 自动制谱说明请查看：

👉 [docs/beatmap-format.md](docs/beatmap-format.md)
