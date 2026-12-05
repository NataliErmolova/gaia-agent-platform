import type { Config } from 'tailwindcss';
export default {
    content: [
        './components/**/*.{js,ts,jsx,tsx,mdx}',
        './app/**/*.{js,ts,jsx,tsx,mdx}',
        './lib/**/*.{js,ts,jsx,tsx,mdx}',
    ],
    darkMode: 'class',
    theme: {
        screens: {
            'sm-mobile': '380px',
            'xm-mobile': '448px',
            'md-mobile': '640px',
            'xs-layout': '320px',
            'sm-layout': '768px',
            'md-layout': '1152px',
            'lg-layout': '1280px',
            'xl-layout': '1600px',
            'sm-widget': '192px',
            'md-widget': '416px',
            'lg-widget': '864px',
        },
        extend: {
            colors: {
                generic: {
                    white: 'var(--generic-white)',
                    black: 'var(--generic-black)',
                },
                inverse: {
                    white: 'var(--white)',
                    black: 'var(--black)',
                },
                'bg-solid': {
                    base: 'var(--bg-solid-base)',
                    'base-dynamic': 'var(--bg-solid-base-dynamic)',
                    primary: 'var(--bg-solid-primary)',
                    secondary: 'var(--bg-solid-secondary)',
                },
                'bg-opacity': {
                    white: {
                        quaternary: 'var(--bg-opacity-white-quaternary)',
                        tertiary: 'var(--bg-opacity-white-tertiary)',
                        secondary: 'var(--bg-opacity-white-secondary)',
                        primary: 'var(--bg-opacity-white-primary)',
                        'modal-bg': 'var(--bg-opacity-white-modal-bg)',
                    },
                    base: {
                        quaternary: 'var(--bg-opacity-base-quaternary)',
                        tertiary: 'var(--bg-opacity-base-tertiary)',
                        secondary: 'var(--bg-opacity-base-secondary)',
                        primary: 'var(--bg-opacity-base-primary)',
                    },
                    gray: {
                        quaternary: 'var(--bg-opacity-gray-quaternary)',
                        tertiary: 'var(--bg-opacity-gray-tertiary)',
                        secondary: 'var(--bg-opacity-gray-secondary)',
                        primary: 'var(--bg-opacity-gray-primary)',
                    },
                },
                text: {
                    primary: 'var(--text-primary)',
                    secondary: 'var(--text-secondary)',
                    tertiary: 'var(--text-tertiary)',
                    quaternary: 'var(--text-quaternary)',
                    onDark: {
                        primary: 'var(--text-primary-onDark)',
                        secondary: 'var(--text-secondary-onDark)',
                        tertiary: 'var(--text-tertiary-onDark)',
                        quaternary: 'var(--text-quaternary-onDark)',
                    },
                },
                stroke: {
                    primary: 'var(--stroke-primary)',
                    secondary: 'var(--stroke-secondary)',
                    tertiary: 'var(--stroke-tertiary)',
                },
                gray: {
                    fill: {
                        primary: 'var(--gray-fill-primary)',
                        secondary: 'var(--gray-fill-secondary)',
                        tertiary: 'var(--gray-fill-tertiary)',
                        quaternary: 'var(--gray-fill-quaternary)',
                    },
                    shades: {
                        1: 'var(--gray-shades-1)',
                        2: 'var(--gray-shades-2)',
                        3: 'var(--gray-shades-3)',
                        4: 'var(--gray-shades-4)',
                        5: 'var(--gray-shades-5)',
                        '6-ld': 'var(--gray-shades-6-ld)',
                        '-5': 'var(--gray-shades--5)',
                        '-4': 'var(--gray-shades--4)',
                        '-3': 'var(--gray-shades--3)',
                        '-2': 'var(--gray-shades--2)',
                        '-1': 'var(--gray-shades--1)',
                    },
                },
                green: {
                    fill: {
                        quaternary: 'var(--green-fill-quaternary)',
                        tertiary: 'var(--green-fill-tertiary)',
                        secondary: 'var(--green-fill-secondary)',
                        primary: 'var(--green-fill-primary)',
                    },
                    shades: {
                        base: 'var(--green-shades-base)',
                        '12': 'var(--green-shades-12)',
                        '24': 'var(--green-shades-24)',
                        '-12': 'var(--green-shades--12)',
                        '-24': 'var(--green-shades--24)',
                    },
                },
                orange: {
                    fill: {
                        quaternary: 'var(--orange-fill-quaternary)',
                        tertiary: 'var(--orange-fill-tertiary)',
                        secondary: 'var(--orange-fill-secondary)',
                        primary: 'var(--orange-fill-primary)',
                    },
                    shades: {
                        '24': 'var(--orange-shades-24)',
                        '12': 'var(--orange-shades-12)',
                        base: 'var(--orange-shades-base)',
                        '-12': 'var(--orange-shades--12)',
                        '-24': 'var(--orange-shades--24)',
                    },
                },
                purple: {
                    fill: {
                        quaternary: 'var(--purple-fill-quaternary)',
                        tertiary: 'var(--purple-fill-tertiary)',
                        secondary: 'var(--purple-fill-secondary)',
                        primary: 'var(--purple-fill-primary)',
                    },
                    shades: {
                        '24': 'var(--purple-shades-24)',
                        '12': 'var(--purple-shades-12)',
                        base: 'var(--purple-shades-base)',
                        '-12': 'var(--purple-shades--12)',
                        '-24': 'var(--purple-shades--24)',
                    },
                },
                indigo: {
                    fill: {
                        quaternary: 'var(--indigo-fill-quaternary)',
                        tertiary: 'var(--indigo-fill-tertiary)',
                        secondary: 'var(--indigo-fill-secondary)',
                        primary: 'var(--indigo-fill-primary)',
                    },
                    shades: {
                        base: 'var(--indigo-shades-base)',
                    },
                },
                pink: {
                    fill: {
                        quaternary: 'var(--pink-fill-quaternary)',
                        tertiary: 'var(--pink-fill-tertiary)',
                        secondary: 'var(--pink-fill-secondary)',
                        primary: 'var(--pink-fill-primary)',
                    },
                    shades: {
                        '24': 'var(--pink-shades-24)',
                        '12': 'var(--pink-shades-12)',
                        base: 'var(--pink-shades-base)',
                        '-12': 'var(--pink-shades--12)',
                        '-24': 'var(--pink-shades--24)',
                    },
                },
                blue: {
                    shades: {
                        base: 'var(--blue-shades-base)',
                        '12': 'var(--blue-shades-12)',
                        '24': 'var(--blue-shades-24)',
                    },
                    fill: {
                        quaternary: 'var(--blue-fill-quaternary)',
                        tertiary: 'var(--blue-fill-tertiary)',
                        secondary: 'var(--blue-fill-secondary)',
                        primary: 'var(--blue-fill-primary)',
                    },
                },
                red: {
                    fill: {
                        quaternary: 'var(--red-fill-quaternary)',
                        tertiary: 'var(--red-fill-tertiary)',
                        secondary: 'var(--red-fill-secondary)',
                        primary: 'var(--red-fill-primary)',
                    },
                    shades: {
                        '24': 'var(--red-shades-24)',
                        '12': 'var(--red-shades-12)',
                        base: 'var(--red-shades-base)',
                        '-12': 'var(--red-shades--12)',
                        '-24': 'var(--red-shades--24)',
                    },
                },
                background: 'rgb(var(--background) / <alpha-value>)',
                foreground: 'rgb(var(--foreground) / <alpha-value>)',
                primary: {
                    shades: {
                        24: 'var(--primary-shades-24)',
                        12: 'var(--primary-shades-12)',
                        base: 'var(--primary-shades-base)',
                        '-12': 'var(--primary-shades--12)',
                        '-24': 'var(--primary-shades--24)',
                    },
                    fill: {
                        quaternary: 'var(--primary-fill-quaternary)',
                        tertiary: 'var(--primary-fill-tertiary)',
                        secondary: 'var(--primary-fill-secondary)',
                        primary: 'var(--primary-fill-primary)',
                    },
                },
            },
            borderRadius: {
                none: 'var(--radius-none)',
                '3xs': 'var(--radius-3xs)',
                '2xs': 'var(--radius-2xs)',
                xs: 'var(--radius-xs)',
                sm: 'var(--radius-sm)',
                md: 'var(--radius-md)',
                lg: 'var(--radius-lg)',
                xl: 'var(--radius-xl)',
                '2xl': 'var(--radius-2xl)',
                '3xl': 'var(--radius-3xl)',
                '4xl': 'var(--radius-4xl)',
                max: 'var(--radius-max)',
                circle: 'var(--radius-circle)',
            },
            blur: {
                none: 'var(--blur-none)',
                xs: 'var(--blur-xs)',
                sm: 'var(--blur-sm)',
                md: 'var(--blur-md)',
                lg: 'var(--blur-lg)',
                xl: 'var(--blur-xl)',
                '2xl': 'var(--blur-2xl)',
            },
            boxShadow: {
                'depth--1': 'var(--box-shadow-depth--1)',
                'depth-1': 'var(--box-shadow-depth-1)',
                'depth-2': 'var(--box-shadow-depth-2)',
                'depth-3': 'var(--box-shadow-depth-3)',
                'depth-4': 'var(--box-shadow-depth-4)',
                'depth-5': 'var(--box-shadow-depth-5)',
                'depth-6': 'var(--box-shadow-depth-6)',
                'depth-7': 'var(--box-shadow-depth-7)',
                'popup-l': 'var(--box-shadow-popup-l)',
                'blur-container': 'var(--box-shadow-blur-container)',
                primary: 'var(--box-shadow-primary)',
                gray: 'var(--box-shadow-gray)',
                input: 'var(--box-shadow-input)',
            },
            keyframes: {
                listLoad: {
                    '0%': { transform: 'translateX(-100%)' },
                    '100%': { transform: 'translateX(300%)' },
                },
                fadeIn: {
                    '0%': { opacity: '0' },
                    '100%': { opacity: '1' },
                },
                fadeOut: {
                    '0%': { opacity: '1' },
                    '100%': { opacity: '0' },
                },
                expandWidth: {
                    '0%': { width: '120px' },
                    '100%': { width: '452px' },
                },
                shrinkWidth: {
                    '0%': { width: '452px' },
                    '100%': { width: '120px' },
                },
                textFadeIn: {
                    '0%': {
                        opacity: '0',
                        transform: 'translateX(-20px)',
                    },
                    '50%': {
                        opacity: '0',
                        transform: 'translateX(-10px)',
                    },
                    '100%': {
                        opacity: '1',
                        transform: 'translateX(0)',
                    },
                },
                textFadeOut: {
                    '0%': {
                        opacity: '1',
                        transform: 'translateX(0)',
                    },
                    '50%': {
                        opacity: '0',
                        transform: 'translateX(10px)',
                    },
                    '100%': {
                        opacity: '0',
                        transform: 'translateX(20px)',
                    },
                },
                slideIn: {
                    '0%': { transform: 'translate(-50%, -50%) translateY(1000px)' },
                    '100%': { transform: 'translate(-50%, -50%) translateY(0)' },
                },
                drawerSlideIn: {
                    '0%': { transform: 'translateX(-100%)' },
                    '100%': { transform: 'translateX(0)' },
                },
                slideOut: {
                    '0%': { transform: 'translate(-50%, -50%) translateY(0)' },
                    '100%': { transform: 'translate(-50%, -50%) translateY(1000px)' },
                },
                typingBounce: {
                    '0%, 100%': { transform: 'translateY(0)', opacity: '0.4' },
                    '50%': { transform: 'translateY(-3px)', opacity: '1' },
                },
                livePulse: {
                    '0%, 100%': { transform: 'scale(1)', opacity: '1' },
                    '50%': { transform: 'scale(1.12)', opacity: '0.35' },
                },
            },
            animation: {
                fadeIn: 'fadeIn 0.3s ease-in-out forwards',
                fadeOut: 'fadeOut 0.3s ease-in-out forwards',
                expand: 'expandWidth 0.3s ease-in-out forwards',
                shrink: 'shrinkWidth 0.3s ease-in-out forwards',
                textIn: 'textFadeIn 0.3s ease-in-out forwards',
                textOut: 'textFadeOut 0.3s ease-in-out forwards',
                slideIn: 'slideIn 0.3s ease-out forwards',
                slideOut: 'slideOut 0.3s ease-out forwards',
                drawerSlideIn: 'drawerSlideIn 0.3s ease-out forwards',
                'typing-bounce': 'typingBounce 0.6s ease-in-out infinite',
                'live-pulse': 'livePulse 1.1s ease-in-out infinite',
                'list-load': 'listLoad 1.1s ease-in-out infinite',
                'live-pulse-slow': 'livePulse 2s ease-in-out infinite',
            },
            spacing: {
                'safe-top': 'env(safe-area-inset-top)',
                'safe-bottom': 'env(safe-area-inset-bottom)',
                'safe-left': 'env(safe-area-inset-left)',
                'safe-right': 'env(safe-area-inset-right)',
            },
        },
    },
    plugins: [],
} satisfies Config;
