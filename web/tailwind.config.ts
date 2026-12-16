import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        canvas: "#09090B",
        panel: "#111114",
        elevated: "#18181B",
        hairline: "#27272A",
        ink: "#F4F4F5",
        muted: "#71717A",
        fast: "#10B981",
        watch: "#F59E0B",
        risk: "#EF4444",
        select: "#38BDF8",
      },
      borderRadius: {
        sm: "2px",
      },
    },
  },
  plugins: [],
};

export default config;
