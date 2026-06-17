import {defineConfig} from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

// https://vite.dev/config/
export default defineConfig(() => {
    const port = 3001

    return {
        plugins: [react()],
        resolve: {
            alias: {
                '@': path.resolve(__dirname, './src'),
                '@components': path.resolve(__dirname, './src/components'),
                '@pages': path.resolve(__dirname, './src/pages'),
                '@utils': path.resolve(__dirname, './src/utils'),
                '@assets': path.resolve(__dirname, './src/assets'),
                '@constants': path.resolve(__dirname, './src/constants'),
            },
        },
        server: {
            port,
            hmr: {
                overlay: false,
            },
            proxy: {
                '/api': {
                    target: 'http://localhost:4000',
                    changeOrigin: true,
                    secure: false,
                    credentials: 'include',
                },
            },
        },
        preview: {port},
        build: {
            outDir: 'dist',
            sourcemap: false,
            rollupOptions: {
                output: {
                    manualChunks: {
                        vendor: ['react', 'react-dom'],
                        antd: ['antd', '@ant-design/icons'],
                        mapbox: ['mapbox-gl'],
                        router: ['react-router-dom'],
                        utils: ['axios', 'dayjs', 'socket.io-client'],
                    },
                },
            },
        },
        define: {
            global: 'globalThis',
        },
    }
})
