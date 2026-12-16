/** @type {import('tailwindcss').Config} */
// Colours: keep in step with src/components/ui/theme.ts.
module.exports = {
  content: ["./src/**/*.{js,jsx,ts,tsx}"],
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      fontFamily: { sans: ["Inter"] },
      colors: {
        page: "#ede3d0",
        card: "#ffffff",
        "card-alt": "#f7f1e6",
        line: "#dccfb8",
        ink: "#2b2118",
        muted: "#6b5b4a",
        faint: "#725f4b",
        info: "#1d4ed8",
        "info-soft": "#dde7fb",
        ok: "#14713a",
        "ok-soft": "#dcf3e3",
        danger: "#b91c1c",
        "danger-soft": "#fbe2df",
        warn: "#8a5a06",
        "warn-soft": "#faefd2",
      },
    },
  },
  plugins: [],
};
