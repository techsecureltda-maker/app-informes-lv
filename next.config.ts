import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // App 100 % dinámica (todo depende de la sesión del usuario):
  // se usa el modelo clásico de renderizado, sin Cache Components.
  cacheComponents: false,
  // @react-pdf/renderer se ejecuta en Node (generación del PDF oficial).
  serverExternalPackages: ["@react-pdf/renderer"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
