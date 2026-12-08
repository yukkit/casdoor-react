import { fileURLToPath } from "node:url"
import autoprefixer from "autoprefixer"
import tailwind from "tailwindcss"
import { defineConfig } from "vite"
import upstreamTailwind from "./vendor/web/tailwind.config.js"

const local = (name: string) => fileURLToPath(new URL(name, import.meta.url))
const vendor = local("./vendor/web/src")

export default defineConfig({
  resolve: {
    alias: {
      "@": vendor,
      "virtual:casdoor-renderer": local("./src/renderer.tsx"),
      "virtual:casdoor-host": local("./src/browser.ts"),
      "virtual:casdoor-host-loading": local("./src/host-loading.tsx"),
      "virtual:casdoor-signup-form": local("./src/signup-form.ts"),
    },
    dedupe: ["react", "react-dom"],
  },
  plugins: [{
    name: "casdoor-browser-boundary",
    transform(source, id) {
      if (!id.startsWith(vendor + "/") || !/\.[jt]sx?$/.test(id)) return
      let code = source.replace(/\bwindow\.location\b/g, "sdkLocation")
      if (code.includes("sdkLocation") || code.includes("sdkPortal(") || code.includes("sdkSignUpUrl(") || code.includes("sdkSignInUrl(") || code.includes("sdkProfileUrl(")) {
        code = 'import { sdkLocation, sdkPortal, sdkSignUpUrl, sdkSignInUrl, sdkProfileUrl } from "virtual:casdoor-host";\n' + code
      }
      return code
    },
  }],
  css: {
    postcss: { plugins: [
      tailwind({ ...upstreamTailwind, content: [vendor + "/**/*.{js,ts,tsx}", local("./src/**/*.{ts,tsx}")] }),
      autoprefixer(),
    ] },
  },
  esbuild: { jsx: "automatic" },
  build: {
    lib: { entry: local("./src/index.tsx"), formats: ["es"], fileName: () => "index.js", cssFileName: "styles" },
    rollupOptions: {
      external: [/^react(?:\/|$)/, /^react-dom(?:\/|$)/],
      output: { banner: (chunk) => chunk.isEntry ? '"use client";' : "" },
    },
    target: "es2022",
    chunkSizeWarningLimit: 1300,
  },
})
