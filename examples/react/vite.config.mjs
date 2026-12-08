import { defineConfig, loadEnv } from "vite"

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "")
  return {
    server: { proxy: {
      "/identity": env.CASDOOR_ORIGIN || "http://127.0.0.1:8000",
      "/host": `http://127.0.0.1:${env.EXAMPLE_API_PORT || "4193"}`,
    }},
  }
})
