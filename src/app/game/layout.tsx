import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./styles/style.css";
import "./styles/profile.css";
import "./styles/gear-keys.css";
import "./styles/photo-booth.css";
import "./styles/mission-scenery.css";
import "./styles/quest-book.css";
import "./styles/map-labels.css";
import "./styles/story-bubbles.css";
import "./styles/game.css";

export const metadata: Metadata = {
  title: "HUSTory · 把校园走成你的故事",
  description:
    "HUSTory（HUST + history）：长在真实路网与楼栋上的像素校园地图游戏——走到、盖章、写故事、占领你喜欢的楼。Make campus your HUSTory.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: "#fff3db",
};

/** 游戏是一个全屏应用，不套用旧产品的页框；样式全部来自队友原型的像素视觉系统。 */
export default function GameLayout({ children }: { children: ReactNode }) {
  return (
    <div className="game-root">
      {/* 地图资源体积大，先预加载，避免首屏白一下再出图；b0 是第一批弹出的楼栋，也提前拉 */}
      <link rel="preload" as="image" href="/game/assets/map/terrain.png" />
      <link rel="preload" as="image" href="/game/assets/map/veg-back.png" />
      <link rel="preload" as="image" href="/game/assets/map/veg-front.png" />
      <link rel="preload" as="image" href="/game/assets/map/bd-b0.png" />
      <style>{`html,body{background:#fff5df;margin:0} .game-root{min-height:100dvh}`}</style>
      {children}
    </div>
  );
}
