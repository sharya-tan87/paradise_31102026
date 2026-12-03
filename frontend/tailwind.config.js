/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // Brand tokens (usable as bg-/text-/border-/ring-):
        //   brand-light  #CEE0F3  section backgrounds, cards, dividers, icon containers
        //   brand        #2D7C9C  icons, subheadings, primary buttons, hover states
        //   brand-dark   #214491  headings, main nav, button hover states
        //   body         #334155  body text (text-body)
        // Status tokens carry meaning only (success/warning/danger feedback), never decoration:
        //   status-success, status-warning, status-danger
        'brand': {
          light: '#CEE0F3',
          DEFAULT: '#2D7C9C',
          dark: '#214491',
        },
        'body': '#334155',
        'status': {
          success: '#15803D',
          warning: '#B45309',
          danger: '#B91C1C',
        },
        // Legacy scale kept so unmigrated files compile; every step resolves to a brand colour.
        'primary': {
          50: '#CEE0F3',
          100: '#CEE0F3',
          200: '#CEE0F3',
          300: '#2D7C9C',
          400: '#2D7C9C',
          500: '#2D7C9C',
          600: '#2D7C9C',
          700: '#214491',
          800: '#214491',
          900: '#214491',
          950: '#214491',
        },
        'white': '#FFFFFF',
        'text-secondary': '#334155',
      },
      fontFamily: {
        'prompt': ['Prompt', 'sans-serif']
      },
      boxShadow: {
        'soft': '0 4px 12px rgba(33, 68, 145, 0.08)',
      },
      keyframes: {
        'fade-in-down': {
          '0%': {
            opacity: '0',
            transform: 'translateY(-10px)'
          },
          '100%': {
            opacity: '1',
            transform: 'translateY(0)'
          },
        },
        'fade-in-up': {
          '0%': {
            opacity: '0',
            transform: 'translateY(10px)'
          },
          '100%': {
            opacity: '1',
            transform: 'translateY(0)'
          },
        },
        'float': {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-20px)' },
        },
        'pulse-slow': {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.6' },
        },
        'bounce-slow': {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-10px)' },
        }
      },
      animation: {
        'fade-in-down': 'fade-in-down 0.5s ease-out forwards',
        'fade-in-up': 'fade-in-up 0.5s ease-out forwards',
        'float': 'float 6s ease-in-out infinite',
        'pulse-slow': 'pulse-slow 3s ease-in-out infinite',
        'bounce-slow': 'bounce-slow 2s ease-in-out infinite',
      }
    }
  },
  plugins: [],
}
