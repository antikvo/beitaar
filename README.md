# beitaar · 鸿蒙智行五界星尘跨年 AR
独立网页项目：[立即体验](https://antikvo.github.io/beitaar/)。
开启相机或效果预览。张开手掌召唤车辆，移动手掌跟随，倾斜控制三轴旋转，收放五指或前后移动缩放；实拍稳定握拳后倒计时、烟花与祝福。
基于 Three.js、MediaPipe，在浏览器本地合成与录像。相机仅在用户开启后工作，不采集声音、不上传相机帧。手机需 HTTPS，驻车拍摄。车型以车底接触点锚在掌心，带透视、柔和接触阴影和基于手部关键点的近景手指遮挡；这是屏幕空间拟真效果，不是真实世界锚定或深度相机分割。
## V7 交互优化
实时操控最高目标 60 FPS，合成录像仍 30 FPS；手势识别最多约 25 次/秒，弱设备自适应降低粒子预算与画面更新率。相机、车型与手势就绪后才允许开始合成录制。
录像：本次正常、非空的成片才替换上一次下载；失败或空录像保留旧片。后台切换或异常停止会单独标识可能不完整的片段。下载链接仅在当前页面会话中有效，请在刷新或关闭页面前保存。
## 本地开发
Node: 运行 `npm ci`、`npm test`、`npm run dev`。运行 `npm run build` 生成 `docs/`，由 GitHub Pages 部署（main 分支 /docs）。
## 视觉与素材
包含五界 22 款已发布车型的点云衍生数据和手势运行库，不包含原始 GLB、车身纹理、HarmonyOS 安装包或签名文件。
车型素材源自[鸿蒙智行 3D 展厅](https://hima.auto/3d-view/)，相关权利归原权利人；个人车主节日互动作品，非官方产品。
动效参考：[Fireworks.js](https://github.com/crashmax-dev/fireworks-js)、[Canvas Confetti](https://catdad.github.io/canvas-confetti/)、[GSAP SplitText](https://gsap.com/docs/v3/Plugins/SplitText/)；效果自行实现，无这些项目的音频或外部音乐。
