export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Ink and paper ground the product.
        ink: { DEFAULT: "#141C18", soft: "#4A5147", muted: "#636B5F" },
        paper: "#F3F4EE",
        rule: { DEFAULT: "#D5D9CE", strong: "#B9C0B2" },
        // Bottle-green passbook cloth: primary action, wordmark, active nav rule.
        passbook: { DEFAULT: "#16453A", deep: "#0F3529", pale: "#EDF3EF" },
        // Stamp-pad violet: reserved for verification and settlement events.
        stamp: { DEFAULT: "#5A3E85", pale: "#F2EDF8" },
        // The red margin rule of ledger paper: risk, failure, blocked states.
        margin: { DEFAULT: "#B33A31", pale: "#FBEDEB" },

        // Legacy names remapped onto the new palette.
        navy: "#141C18",
        teal: {
          DEFAULT: "#16453A",
          50: "#EDF3EF",
          100: "#DCE7E1",
          200: "#B9D0C5",
          300: "#8FB3A3",
          400: "#5F9A84",
          500: "#2E7D62",
          600: "#1E6249",
          700: "#16453A",
          800: "#0F3529",
          900: "#0A241C"
        },
        slate: {
          50: "#F7F8F4",
          100: "#EFF1EA",
          200: "#E3E6DC",
          300: "#CFD4C7",
          400: "#A8AFA1",
          500: "#7C8478",
          600: "#5F675C",
          700: "#4A5147",
          800: "#363C34",
          900: "#242922"
        }
      },
      fontFamily: {
        sans: ["Familjen Grotesk", "ui-sans-serif", "system-ui", "sans-serif"],
        mono: ["Spline Sans Mono", "ui-monospace", "SFMono-Regular", "monospace"]
      },
      borderRadius: { sheet: "2px" },
      boxShadow: { soft: "none" }
    }
  },
  plugins: []
};
