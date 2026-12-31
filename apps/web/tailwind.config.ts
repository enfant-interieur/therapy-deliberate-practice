import type { Config } from "tailwindcss";

// Keep per-utility alpha and let the same controls follow day, night and scene colours.
const color = (name: string) => "rgb(var(--qt-" + name + ") / <alpha-value>)";
const tones = (name: string) => ({
  50: color(name),
  100: color(name),
  200: color(name),
  300: color(name),
});
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: color("paper"),
        white: color("ink"),
        slate: {
          50: color("ink"),
          100: color("ink"),
          200: color("text"),
          300: color("text"),
          400: color("muted"),
          500: color("muted"),
          600: color("control"),
          700: color("edge"),
          800: color("soft"),
          900: color("card"),
          950: color("paper"),
        },
        teal: {
          50: color("plum"),
          100: color("plum"),
          200: color("plum"),
          300: color("primary"),
          400: color("primary"),
          500: color("primary"),
          600: color("primary"),
          700: color("edge"),
          800: color("soft"),
          900: color("tint"),
          950: color("tint"),
        },
        rose: tones("danger"),
        red: tones("danger"),
        amber: tones("warning"),
        yellow: tones("warning"),
        emerald: tones("success"),
        green: tones("success"),
        sky: tones("info"),
        blue: tones("info"),
        clay: color("warm"),
        sand: color("warm"),
      },
      keyframes: {
        "versus-intro-enter": {
          "0%": {
            opacity: "0",
            transform: "scale(0.92) translateY(20px)",
            filter: "blur(8px)",
          },
          "100%": {
            opacity: "1",
            transform: "scale(1) translateY(0)",
            filter: "blur(0px)",
          },
        },
        "versus-intro-exit": {
          "0%": {
            opacity: "1",
            transform: "scale(1) translateY(0)",
            filter: "blur(0px)",
          },
          "100%": {
            opacity: "0",
            transform: "scale(1.05) translateY(-10px)",
            filter: "blur(6px)",
          },
        },
      },
      animation: {
        "versus-intro-enter": "versus-intro-enter 0.9s ease-out forwards",
        "versus-intro-exit": "versus-intro-exit 0.6s ease-in forwards",
      },
    },
  },
  plugins: [],
} satisfies Config;
