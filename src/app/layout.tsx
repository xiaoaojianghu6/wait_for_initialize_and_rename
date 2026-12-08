import type { Metadata, Viewport } from "next";
import "maplibre-gl/dist/maplibre-gl.css";
import "./globals.css";
import TabBar from "@/components/TabBar";
import { colors } from "@/styles/tokens";

export const metadata: Metadata = {
  title: "华科校园地图",
  description: "校园地点检索、步行导航与供需匹配",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: colors.primary,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>
        {children}
        <TabBar />
      </body>
    </html>
  );
}
