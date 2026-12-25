/** @type {import('tailwindcss').Config} */
module.exports = {
  presets: [require("nativewind/preset")],
  content: [
    "./App.{js,jsx,ts,tsx}",
    "./index.ts",
    "./src/**/*.{js,jsx,ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        surface: "#0a0a0a",
        card: "#141414",
        border: "#262626",
        "safe-green": "#22c55e",
        "caution-yellow": "#eab308",
        "danger-red": "#ef4444",
      },
      // NativeWind counts 14 points per rem, which gives half-point line heights.
      // iOS can round those down and then drops the last line of a paragraph.
      fontSize: {
        sm: ["0.875rem", { lineHeight: "18px" }],
        lg: ["1.125rem", { lineHeight: "25px" }],
        xl: ["1.25rem", { lineHeight: "25px" }],
      },
      lineHeight: {
        5: "18px",
        7: "25px",
      },
    },
  },
  plugins: [],
};
