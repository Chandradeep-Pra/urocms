import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",

  serverExternalPackages: ["firebase-admin", "@google-cloud/tasks", "pdfkit"],
  outputFileTracingIncludes: {
    "/api/app/me/certificates": ["./assets/certificates/*", "./assets/fonts/*"],
    "/api/mocks/*/certificates": ["./assets/certificates/*", "./assets/fonts/*"],
    "/api/question-banks/*/export": ["./assets/fonts/*"],
  },
};

export default nextConfig;
