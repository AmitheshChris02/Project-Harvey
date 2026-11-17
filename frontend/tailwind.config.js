export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Keep the full palette scale (bg-teal-50, text-teal-700, …) while `teal` / `navy` stay the brand colours.
        navy: { DEFAULT: "#0F2A4A", 50: "#eef3f8", 100: "#dbe5f0", 600: "#173b63", 700: "#0F2A4A" },
        teal: {
          DEFAULT: "#0F9D91",
          50: "#effaf8",
          100: "#d4f2ee",
          200: "#a9e5dd",
          300: "#73d1c6",
          400: "#3bb7aa",
          500: "#0f9d91",
          600: "#0c877d",
          700: "#0a6f67",
          800: "#0a5852",
          900: "#0a4844",
        },
      },
      fontFamily: { sans: ["Inter", "system-ui", "sans-serif"] },
      boxShadow: { soft: "0 4px 18px rgba(15,42,74,.06)" },
    },
  },
  plugins: [],
};
