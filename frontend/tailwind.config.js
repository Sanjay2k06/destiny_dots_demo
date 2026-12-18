/** @type {import('tailwindcss').Config} */
const destinyViolet = {
  50: '#f5f2fc',
  100: '#efe9fb',
  200: '#e2d7f8',
  300: '#cbb8f3',
  400: '#a98be9',
  500: '#885ee2',
  600: '#6c38d9',
  700: '#5b2bc2',
  800: '#4c23a3',
  900: '#3f1d87',
  950: '#271157',
}

const destinyNeutral = {
  50: '#fcfbfd',
  100: '#f5f4f8',
  200: '#e8e5f0',
  300: '#d8d4e3',
  400: '#9c97ab',
  500: '#6e697d',
  600: '#555064',
  700: '#3b364a',
  800: '#272334',
  900: '#1d1929',
  950: '#12101a',
}

export default {
  darkMode: 'class',
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        // Strictly lock all theme utilities to Destiny Dots' violet + violet-cast neutral palette
        primary: destinyViolet,
        violet: destinyViolet,
        purple: destinyViolet,
        indigo: destinyViolet,
        blue: destinyViolet,
        sky: destinyViolet,
        cyan: destinyViolet,
        emerald: destinyViolet,
        teal: destinyViolet,
        green: destinyViolet,

        slate: destinyNeutral,
        gray: destinyNeutral,
        zinc: destinyNeutral,
        neutral: destinyNeutral,
        stone: destinyNeutral,
        amber: destinyNeutral,
        yellow: destinyNeutral,
        orange: destinyNeutral,
        rose: destinyNeutral,
        red: destinyNeutral,
        pink: destinyNeutral,
        fuchsia: destinyNeutral,
      },
      animation: {
        'fade-in': 'fadeIn 0.5s ease-in-out',
        'slide-up': 'slideUp 0.4s ease-out',
      },
      keyframes: {
        fadeIn: { '0%': { opacity: 0 }, '100%': { opacity: 1 } },
        slideUp: { '0%': { opacity: 0, transform: 'translateY(20px)' }, '100%': { opacity: 1, transform: 'translateY(0)' } },
      }
    },
  },
  plugins: [],
}
