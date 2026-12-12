import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",

  serverExternalPackages: ["firebase-admin", "@google-cloud/tasks", "pdfkit"],
  outputFileTracingIncludes: {
    "/api/app/me/certificates": ["./assets/certificates/*", "./assets/fonts/*"],
    "/api/mocks/*/certificates": ["./assets/certificates/*", "./assets/fonts/*"],
    "/api/admin/certificates": ["./assets/certificates/*", "./assets/fonts/*"],
    "/api/internal/certificates/run": ["./assets/certificates/*", "./assets/fonts/*"],
    "/api/app/videos/*/progress": ["./assets/certificates/*", "./assets/fonts/*"],
    "/api/quizzes/*/export": ["./assets/fonts/*"],
    "/api/mocks/*/export": ["./assets/fonts/*"],
    "/api/question-banks/*/export": ["./assets/fonts/*"],
  },
};

export default nextConfig;
