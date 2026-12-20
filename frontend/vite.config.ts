import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: { port: 5173 },
  // Hosted previews are served under a Railway domain; accept any host for `vite preview`.
  preview: { allowedHosts: true },
});
