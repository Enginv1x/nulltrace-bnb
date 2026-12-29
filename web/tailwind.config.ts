import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        obsidian: "#07090d",
        panel: "#0d131a",
        line: "#1c2834",
        mist: "#8aa0b5",
        frost: "#e8f1f8",
        mix: "#3dffb0",
        cyan: "#4de2ff",
        amber: "#f5b942",
        leak: "#ff4d6d",
      },
      fontFamily: {
        sans: ["var(--font-sans)", "ui-sans-serif", "system-ui"],
        mono: ["var(--font-mono)", "ui-monospace", "SFMono-Regular"],
      },
      boxShadow: {
        glow: "0 0 0 1px rgba(61,255,176,0.18), 0 12px 40px rgba(0,0,0,0.35)",
      },
    },
  },
  plugins: [],
};

export default config;
