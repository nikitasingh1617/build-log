import type { Config } from "tailwindcss";

const scale = (c: string) => Object.fromEntries(
  [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950].map((k, i) => [k, c.split(" ")[i]]),
);
const gold = scale("#faf6ec #f3e9d0 #e0c88f #d3b574 #bd9a55 #9d7d3b #87692c #6e5524 #57431e #443519 #271e0e");
const crimson = scale("#fbefed #f5d9d5 #e8b1aa #d8857b #c4574b #a92e27 #932721 #7a201c #631b18 #511815 #2c0b0a");
const stone = scale("#f8f6f1 #efebe3 #ded8cc #c6bfb1 #aaa397 #71695d #575046 #423d35 #262420 #171614 #0b0b0a");

const config: Config = {
  content: ["./app/**/*.{js,ts,jsx,tsx,mdx}", "./components/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: { orange: gold, amber: gold, yellow: gold, red: crimson, rose: crimson, pink: crimson, slate: stone, gray: stone },
    },
  },
  plugins: [],
};

export default config;
