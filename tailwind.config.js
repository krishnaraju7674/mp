/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        clinical: {
          bg: "#070A12",
          surface: "#0B0F1B",
          card: "#111627",
          panel: "rgba(11, 15, 27, 0.85)",
          border: "rgba(6, 182, 212, 0.22)",
          cyan: "#00F5D4",
          teal: "#06B6D4",
          indigo: "#6366F1",
          violet: "#818CF8",
          amber: "#FFB703",
          red: "#FF2A5F",
          emerald: "#10B981",
          text: "#F1F5F9",
          muted: "#94A3B8",
        }
      },
      fontFamily: {
        sans: ['Plus Jakarta Sans', 'Outfit', 'sans-serif'],
        header: ['Outfit', 'Syne', 'Space Grotesk', 'sans-serif'],
        mono: ['Space Grotesk', 'JetBrains Mono', 'monospace'],
      },
      boxShadow: {
        'glow-cyan': '0 0 25px rgba(0, 245, 212, 0.3)',
        'glow-teal': '0 0 25px rgba(6, 182, 212, 0.3)',
        'glow-red': '0 0 30px rgba(255, 42, 95, 0.45)',
        'glow-amber': '0 0 25px rgba(255, 183, 3, 0.35)',
        'glow-indigo': '0 0 25px rgba(99, 102, 241, 0.35)',
      }
    },
  },
  plugins: [],
}
