import type { NextConfig } from "next";

// Application privée et 100 % dynamique (données financières propres à l'utilisateur) :
// aucun rendu statique ni cache de données — chaque page lit la base à la requête.
const nextConfig: NextConfig = {
  cacheComponents: false,
  experimental: {
    // justificatif (5 Mo max) + signature manuscrite
    serverActions: { bodySizeLimit: "7mb" },
  },
  serverExternalPackages: ["pg", "@electric-sql/pglite", "exceljs", "pdf-lib"],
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
