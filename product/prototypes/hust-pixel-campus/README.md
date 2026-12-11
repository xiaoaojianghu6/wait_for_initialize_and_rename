# 华科像素校园探索

这份原型展示学生如何在华科主校区的 11 个地点发现故事、到访发布和挑战占领。

![校园探索、故事气泡、地点详情和现场发布四屏 UI](four-screen-ui.webp)

[查看原始校园像素地图](campus-map.webp)。交互版沿校园轮廓显示探索范围，校外街区以像素迷雾呈现。

## 打开交互原型

- **离线体验**。下载并用浏览器打开 [offline.html](../../../public/prototypes/hust-pixel-campus/offline.html)，图像和脚本已内嵌。
- **本地项目**。按仓库首页启动服务，在同一地址打开 `/prototypes/hust-pixel-campus/index.html`。[交互源码](../../../public/prototypes/hust-pixel-campus/)

点击「从图书馆开始」，给小喻的《开学后的第一本书》点赞。票数从 128 升到 129 时，小喻会取得图书馆旗帜并解锁「无敌卷王锦旗」。想试自己的故事，可以点「发布」，选地点并确认「体验到访」，写好图文后到「足迹」生成今日战绩卡。

## 校园委托板

点地图左上角的「翻开委托」，或在搜索框输入「集章」「谜邮」「采风」。三项委托可同时接取。地图标记会指向当前目标，到达对应地点后手动确认到访。[桌面地图预览](quest-map-desktop.webp) · [手机委托板预览](quest-board-mobile.png)

| 委托 | 怎么玩 | 完成后回委托板领取 |
| --- | --- | --- |
| 新生报到集章 | 依次到访南大门、主校区图书馆、中心操场。当天走过的地方可以重新到访盖印。 | 初来喻园章 |
| 湖畔谜邮 | 读明信片上的线索，选出对应地点，再前往地图上的投递点。猜错可以重试。 | 水纹邮戳 |
| 树下采风 | 到访青年园，写下现场看到或听到的事，发布为青年园的新故事。照片可选。 | 林下手记章 |

接取后才开始记进度。刷新可接着玩，每项纪念章可领取一次，「我的」会展示已收藏的章。

委托卡片的像素边框参考了 RPGUI。QR Hunt 启发了沿线索寻找下一站的玩法，StreetComplete 则展示了如何将现场问题关联到地图上的具体地点。[RPGUI](https://github.com/RonenNess/RPGUI) · [QR Hunt](https://github.com/NunoTek/QR-Hunt) · [StreetComplete](https://github.com/streetcomplete/StreetComplete)

## 我的探索手账

点击底部「我的」可打开探索手账。点木质称号牌更换已解锁称号，点图鉴徽章看解锁条件或前往对应地点。偏好总结按主动确认的到访记录统计，同一地点同一天计一次。[手机效果图](profile-mobile.png) · [桌面效果图](profile-desktop.png)

在手账里点「换头像」进入校园照相亭。先从胶片上选造型，再搭配肤色和手持物。点「拍下并使用」，校园证和地图左上角都会换上新形象。点「取消」可保留上次的照片。[手机照相亭效果图](photo-booth-mobile.png)

底栏的折叠地图、靴子、信封和校园证分别打开探索、足迹、发布和个人手账。点按时按键下沉，绿色表示当前选中项。按键层次和角色分层的设计分别参考了 [NES.css](https://github.com/nostalgic-css/NES.css) 和 [Universal LPC Spritesheet Character Generator](https://github.com/LiberatedPixelCup/Universal-LPC-Spritesheet-Character-Generator)。本原型的图标和头像均为原创像素图。

到访和路线使用演示数据，帖子、点赞和成就保存在当前浏览器。此目录用于独立的产品评审，主应用与原型各自使用自己的视觉样式。
