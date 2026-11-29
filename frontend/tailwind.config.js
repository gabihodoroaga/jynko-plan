/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: ['./src/**/*.{html,ts}'],
  theme: {
    extend: {
      colors: {
        // Editorial Swiss (Direction C) Neutral & Ink Hierarchy
        slate: {
          50: '#F9FAFB',  // --bg-sub
          100: '#F3F4F6', // --bg-chip
          200: '#ECEEF2', // --line-soft
          300: '#D1D5DB', // --line
          400: '#6B7280', // --ink-3
          500: '#6B7280', // --ink-3
          600: '#4B5563', // --ink-2
          700: '#374151',
          800: '#111827', // --ink-1
          900: '#111827', // --ink-1
          950: '#181C24', // --code-bg
        },
        // Primary Accent (Faded Cobalt)
        sky: {
          50: '#EDF2FF',  // --accent-wash
          100: '#EDF2FF', // --accent-wash
          200: '#D0DCFF', // --accent-line
          300: '#BAC8FF',
          400: '#748FFC',
          500: '#3B5BDB', // --accent
          600: '#3B5BDB', // --accent
          700: '#2B4EC7', // --accent-hover
          800: '#2B4EC7',
          900: '#1E3A8A',
          950: '#172554',
        },
        // Semantic Signal Washes
        emerald: {
          50: '#EBFBEE',  // --ok-bg
          100: '#EBFBEE',
          200: '#C7EFCF', // --ok-line
          500: '#2B8A3E',
          600: '#2B8A3E', // --ok-fg
          700: '#2B8A3E',
        },
        amber: {
          50: '#FFF9DB',  // --warn-bg
          100: '#FFF9DB',
          200: '#F3DF99', // --warn-line
          500: '#8C5A00',
          600: '#8C5A00', // --warn-fg
          700: '#8C5A00',
        },
        rose: {
          50: '#FFF5F5',  // --err-bg
          100: '#FFF5F5',
          200: '#FAD1D1', // --err-line
          500: '#C92A2A',
          600: '#C92A2A', // --err-fg
          700: '#C92A2A',
        },
        purple: {
          50: '#F3F0FF',  // --merged-bg
          100: '#F3F0FF',
          200: '#DFD5FF', // --merged-line
          600: '#5F3DC4', // --merged-fg
          700: '#5F3DC4',
        },
        canvas: {
          app: '#FFFFFF',
          bar: '#FCFCFD',
          subtle: '#F9FAFB',
        },
        surface: {
          card: '#FFFFFF',
          hover: '#F9FAFB',
        },
        border: {
          subtle: '#ECEEF2',
          strong: '#D1D5DB',
        },
        brand: {
          DEFAULT: '#3B5BDB',
          hover: '#2B4EC7',
          wash: '#EDF2FF',
          line: '#D0DCFF',
        },
        status: {
          backlog: { bg: '#F3F4F6', text: '#4B5563', border: '#ECEEF2' },
          todo: { bg: '#F3F4F6', text: '#4B5563', border: '#D1D5DB' },
          progress: { bg: '#EDF2FF', text: '#2B4EC7', border: '#D0DCFF' },
          review: { bg: '#FFF9DB', text: '#8C5A00', border: '#F3DF99' },
          completed: { bg: '#EBFBEE', text: '#2B8A3E', border: '#C7EFCF' },
          cancelled: { bg: '#FFF5F5', text: '#C92A2A', border: '#FAD1D1' },
        },
      },
      fontFamily: {
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'Roboto', 'sans-serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'Monaco', 'Consolas', 'monospace'],
      },
      borderRadius: {
        sm: '3px',
        DEFAULT: '4px',
        md: '4px',
        lg: '6px',
        xl: '6px',
      },
      boxShadow: {
        card: 'none',
        sm: 'none',
        DEFAULT: 'none',
        md: 'none',
        lg: 'none',
        xl: 'none',
      },
    },
  },
  plugins: [],
};
