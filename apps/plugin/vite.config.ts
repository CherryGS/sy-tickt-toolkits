import { defineConfig } from "vite";

export default defineConfig(({ mode }) => {
  const check = mode === "move-check";
  return {
    build: {
      emptyOutDir: !check,
      copyPublicDir: !check,
      lib: {
        entry: check ? "src/integration/marked-block/fixture.ts" : "src/index.ts",
        formats: ["cjs"],
        fileName: () => check ? "move-check.js" : "index.js",
      },
      rolldownOptions: {
        external: ["siyuan"],
        output: { codeSplitting: false },
      },
    },
  };
});
