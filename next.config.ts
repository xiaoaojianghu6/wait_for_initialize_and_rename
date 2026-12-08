import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // 开发模式的右下角 N 浮窗会盖住界面，评审演示时也不能留
  devIndicators: false,
};

export default nextConfig;
