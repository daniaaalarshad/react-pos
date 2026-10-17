import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv } from "vite";

const serverRoot = fileURLToPath(new URL("../server/", import.meta.url));
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, serverRoot, "PORT");
  return {
    server: {
      proxy: {
        "/api": {
          target: `http://127.0.0.1:${env.PORT || 3001}`,
          changeOrigin: true,
        },
      },
    },
  };
});
