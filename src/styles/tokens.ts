// 由 design/tokens/base.tokens.yaml 生成，勿手改。改令牌后跑 pnpm tokens:gen
// MapLibre 的 paint 不吃 CSS 变量，这里给字面颜色字符串。
export const colors = {
  primary: "rgb(47, 111, 237)",
  primary_fg: "rgb(255, 255, 255)",
  danger: "rgb(217, 45, 32)",
  surface: "rgb(247, 248, 250)",
  text: "rgb(26, 26, 26)",
  cat_dorm: "rgb(245, 230, 204)",
  cat_teaching: "rgb(220, 231, 247)",
  cat_college: "rgb(229, 222, 242)",
  cat_sports: "rgb(232, 240, 228)",
  cat_canteen: "rgb(249, 226, 214)",
  cat_public: "rgb(217, 236, 231)",
  cat_staff: "rgb(237, 234, 228)",
  cat_other: "rgb(255, 255, 255)",
} as const;

export type ColorToken = keyof typeof colors;
