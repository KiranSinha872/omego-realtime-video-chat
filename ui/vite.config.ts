import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react-swc";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig(({ mode }) => {
  if (process.env.VERCEL) {
    const apiUrl = process.env.VITE_API_URL || loadEnv(mode, process.cwd(), "VITE_").VITE_API_URL;
    if (!apiUrl || !apiUrl.startsWith("https://") || new URL(apiUrl).origin !== apiUrl) {
      throw new Error("Set VITE_API_URL to your exact Render HTTPS origin before deploying the frontend");
    }
  }
  return {
    plugins: [react(), tailwindcss()],
    server: {
      host: "127.0.0.1", port: 5173, strictPort: true,
      proxy: { "/socket.io": { target: "http://127.0.0.1:8888", ws: true } },
    },
    preview: {
      host: "127.0.0.1", port: 4173, strictPort: true,
      proxy: { "/socket.io": { target: "http://127.0.0.1:8888", ws: true } },
    },
  };
});
