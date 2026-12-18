import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: "127.0.0.1", port: 5173, strictPort: true,
    proxy: { "/socket.io": { target: "http://127.0.0.1:8888", ws: true } },
  },
  preview: {
    host: "127.0.0.1", port: 4173, strictPort: true,
    proxy: { "/socket.io": { target: "http://127.0.0.1:8888", ws: true } },
  },
});
