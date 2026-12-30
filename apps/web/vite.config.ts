import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      // Le site est derrière Cloudflare Access : le manifeste doit être demandé avec les cookies.
      useCredentials: true,
      includeAssets: ["icon.svg", "apple-touch-icon.png"],
      manifest: {
        id: "/",
        name: "MTM, assistant d’investissement",
        short_name: "MTM",
        description: "Suivi de portefeuille et assistant d’investissement personnel",
        lang: "fr",
        start_url: "/",
        display: "standalone",
        background_color: "#edf1e7",
        theme_color: "#edf1e7",
        // Un appui long sur l'icône ouvre directement un écran.
        shortcuts: (
          [
            ["Accueil", "/", "accueil"],
            ["Carnet de route", "/carnet", "carnet"],
            ["Comptes", "/comptes", "comptes"],
          ] as const
        ).map(([name, url, icon]) => ({ name, url, icons: [{ src: `/raccourci-${icon}.png`, sizes: "192x192", type: "image/png" }] })),
        icons: [
          { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        importScripts: ["/push-sw.js"],
        globIgnores: ["push-sw.js"],
        globPatterns: ["**/*.{js,css,html}", "**/*-latin-wdth-*.woff2"],
        // L’API et les pages de connexion d’Access doivent toujours atteindre le réseau.
        navigateFallbackDenylist: [/^\/api\//, /^\/cdn-cgi\//],
      },
    }),
  ],
  // La politique de sécurité n’autorise que des fichiers servis par le site, pas de données intégrées.
  build: { assetsInlineLimit: 0 },
  server: { proxy: { "/api": "http://localhost:8787" } },
});
