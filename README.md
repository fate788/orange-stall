# 橘子小摊

《橘子小摊》是一款原创限时烹饪游戏。看订单备料，在两口锅间切换，及时翻面出锅，再把对应餐点交给等候的客人。抓住连续上菜的节奏可提高成绩。

[开始营业](https://fate788.github.io/personal-blog/demos/orangestall/index.html?v=1.0) · [挑战繁忙班次](https://fate788.github.io/personal-blog/demos/orangestall/index.html?v=1.0&shift=2) · [博客作品页](https://fate788.github.io/personal-blog/projects/orangestall/index.html)

![小摊烹饪实屏](docs/preview.webp)

## 怎么玩

1. 看订单需要什么，选择对应餐点下到空锅。
2. 看锅上提示，火候合适时点击翻面，熟了及时出锅。
3. 选择等候中的客人上菜。耐心耗尽的客人会离开。

鼠标和手机触屏均可操作。键盘用 `1`、`2` 备料，`Q`、`W` 操作两口锅，`A`、`S`、`D` 给对应客人上菜，`Esc` 暂停。

「清晨开摊」限时 60 秒，目标 6 单。「午间高峰」限时 75 秒，目标 11 单。下班后查看出餐、连击和得分，本地纪录按班次保存。

## 本地运行

需要 Node.js 22 或更新版本。无需安装额外依赖。

```sh
npm test
npm run build
```

双击 `dist/index.html` 可离线试玩。`game.mjs` 管理顾客耐心、两口锅的独立状态和结算。页面绘制蒸汽、熟度反馈、上菜动作和顾客表情。
