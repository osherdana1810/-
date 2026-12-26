import { readFileSync } from "node:fs";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

const languages = ["eng", "heb"] as const;
const modelPath = (lang: typeof languages[number]) => `ocr-models/v1/${lang}.traineddata.gz`;
const readModel = (lang: typeof languages[number]) => readFileSync(new URL(`./node_modules/@tesseract.js-data/${lang}/4.0.0_best_int/${lang}.traineddata.gz`, import.meta.url));

const localOcrModels: Plugin = {
  name: "local-receipt-ocr-models",
  generateBundle() {
    for (const lang of languages) this.emitFile({ type: "asset", fileName: modelPath(lang), source: readModel(lang) });
  },
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      const lang = languages.find((language) => req.url === `/${modelPath(language)}`);
      if (!lang) return next();
      res.setHeader("Content-Type", "application/gzip");
      res.end(readModel(lang));
    });
  },
};

export default defineConfig({
  plugins: [react(), localOcrModels],
  server: { port: 5173 },
  // Hosted previews are served under a Railway domain; accept any host for `vite preview`.
  preview: { allowedHosts: true },
});
