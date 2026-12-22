import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        lavender: { 50: "#f7f4fc", 100: "#efe9f9", 200: "#e0d5f4", 300: "#c9b6ea", 400: "#b095dd", 500: "#9a7bd0", 600: "#8262bd", 700: "#6c50a0" },
        plum: { 500: "#5b4680", 600: "#4a386a", 700: "#3a2c55", 800: "#2c2142" },
        cream: "#fdfaf5",
        beige: "#f5eee3",
        warmwhite: "#fffefb",
        mist: { 400: "#9b96a8", 500: "#84808f", 600: "#6d697a" },
      },
      fontFamily: {
        display: ["'Iowan Old Style'", "'Palatino Linotype'", "Palatino", "Georgia", "ui-serif", "serif"],
        body: ["ui-sans-serif", "system-ui", "-apple-system", "'Segoe UI'", "Roboto", "sans-serif"],
      },
      boxShadow: {
        soft: "0 6px 24px -8px rgba(91, 70, 128, 0.18), 0 1px 3px rgba(91, 70, 128, 0.06)",
        letter: "0 18px 45px -20px rgba(91, 70, 128, 0.35), 0 2px 6px rgba(91, 70, 128, 0.08)",
      },
      borderRadius: { xl2: "1.25rem" },
    },
  },
  plugins: [],
};
export default config;
