/** @type {import('tailwindcss').Config} */
// Colours: keep in step with src/components/ui/theme.ts.
module.exports = {
  content: ["./src/**/*.{js,jsx,ts,tsx}"],
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      fontFamily: { sans: ["Inter"] },
      colors: {
        page: "#ffffff",
        card: "#ffffff",
        panel: "#f0f3f7",
        glass: "rgba(255, 255, 255, 0.78)",
        "card-alt": "#e1e7ee",
        line: "#d3dbe4",
        ink: "#18222e",
        muted: "#4f5d6c",
        faint: "#586675",
        info: "#3b82f6",
        "info-text": "#2563eb",
        "info-soft": "#dbe8fe",
        ok: "#14713a",
        "ok-soft": "#dcf3e3",
        danger: "#b91c1c",
        "danger-soft": "#fbe2df",
        warn: "#8a5a06",
        "warn-soft": "#faefd2",
        "warn-text": "#a84a00",
      },
    },
  },
  plugins: [],
};
