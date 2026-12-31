import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ command }) => {
  return {
    plugins: [react()],
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            maxSize: 250_000,
            groups: [
              // Keep the opt-in scene out of the core application bundle. Three's
              // renderer and shared math can be cached across avatar changes.
              {
                name: "three-core",
                test: /node_modules[\\/]three[\\/]build[\\/]three\.core\.js$/,
                priority: 50,
              },
              {
                name: "three-webgl",
                test: /node_modules[\\/]three[\\/]build[\\/]three\.module\.js$/,
                priority: 50,
              },
              {
                name: "react-vendor",
                test: /node_modules[\\/](?:react|react-dom|react-router|react-router-dom)[\\/]/,
                priority: 40,
              },
              {
                name: "data-vendor",
                test: /node_modules[\\/](?:@reduxjs|react-redux|better-auth|@better-auth|nanostores)[\\/]/,
                priority: 30,
              },
              {
                name: "i18n-vendor",
                test: /node_modules[\\/](?:i18next|react-i18next|i18next-browser-languagedetector)[\\/]/,
                priority: 20,
              },
            ],
          },
        },
      },
    },
    server: {
      port: 5173,
      // A hot refresh can replace the media element halfway through playback.
      // Only freeze the dev server launched by the browser test runner.
      ...(process.env.PRACTICE_E2E === "1" ? { hmr: false, watch: null } : {}),
      ...(command === "serve"
        ? {
            proxy: {
              "/api": {
                target: "http://localhost:8787",
                changeOrigin: true,
                secure: false,
              },
            },
          }
        : {}),
    },
    test: {
      environment: "node",
      include: ["src/**/*.test.ts"],
    },
  };
});
