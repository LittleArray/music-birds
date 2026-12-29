# Music Birds · 音乐飞鸟

[![License](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](./LICENSE)

基于 **Vue 3 + TypeScript + Vite + PixiJS (WebGL)** 构建的节奏向 Flappy Bird 音游（不支持 WebGL 时自动降级至 Canvas 2D），融合《冰与火之舞》(ADOFAI) 风格的轨道计时、五档判定、动态海拔场景与镜头演出体验。

## 亮点

- **PixiJS WebGL 渲染管线**：硬件加速镜头缩放/旋转/平移、7 套可渐变切换主题（含夜景星空与新春烟花特效）及动态海拔场景。
- **精准节奏与听感优化**：Web Audio 同源时钟、音画与触控双轨延迟校准、**智能响度均衡**（自动按原曲局部响度抬升打击音效）及**默认视野 (FOV)** 调节。
- **丰富游玩模式**：10,000 分制与分曲目记录、宽松/严格判定、每 32 拍检查点云朵续关、**TAS 纠错**与 **AUTO 自动演示**分离。
- **自定义曲库与制谱工具链**：内置 16 首曲目谱面 + 练习谱，支持单曲换谱/换音频/试听，并提供自动制谱、自动运镜与逐字歌词导入脚本。

## 快速开始

```bash
pnpm install
pnpm dev
```

> 若全局未安装 `pnpm`，可使用 `corepack pnpm install` 与 `corepack pnpm dev`。

```bash
pnpm typecheck  # TypeScript & Vue 类型检查
pnpm build      # 生产构建（输出至 dist/）
pnpm preview    # 预览构建产物
```

## 音频说明

仓库默认不包含受版权保护的音频文件（`.gitignore` 已忽略 `public/audio/` 与常见音频格式）。请将对应音频放入 `public/audio/` 或在游戏内 **设置 → 曲库** 导入本地音频，完整曲目与文件名清单见 [docs/tracks-and-audio.md](docs/tracks-and-audio.md)。

## 文档目录

- 📘 **[玩法、设置与校准指南](docs/gameplay-guide.md)** — 操作一览、10,000 分制与五档判定、检查点续关、TAS / AUTO、智能响度均衡、默认视野 (FOV) 与双轨延迟校准
- 🎵 **[曲库清单、音频与制谱工具链](docs/tracks-and-audio.md)** — 内置 16 首曲目与音频文件名对照表、音频导入方式、自动化制谱/运镜/歌词脚本与 Agent Skills
- 🎼 **[乐谱 JSON 格式规范](docs/beatmap-format.md)** — `taps` / `sections`、`gravity` / `flap` 物理参数、`events` 镜头主题、`effects` 场景特效、`hitSounds` 分段音效与 `beatTexts` 拍点文字

## 开源协议

本项目采用 [Apache License 2.0](./LICENSE) 开源协议。欢迎通过 Issue 与 Pull Request 参与贡献（请勿在 PR 中提交受版权保护的音频文件）。
