import tailwindcss from "@tailwindcss/vite";
import { TanStackRouterVite } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";

const uiRoot = fileURLToPath(new URL(".", import.meta.url));
const adminTarget = process.env.SIDRA_ADMIN_UI_TARGET ?? "http://localhost:3021";
const adminUiPort = Number(process.env.SIDRA_ADMIN_UI_PORT) || 3020;
const runtimeConfigPattern = /<script id="sidra-admin-runtime-config" type="application\/json">([\s\S]*?)<\/script>/;

function adminSessionGate(): Plugin {
  return {
    name: "sidra-admin-session-gate",
    configureServer(server) {
      server.middlewares.use(async (request, response, next) => {
        if (request.method !== "GET" || !request.headers.accept?.includes("text/html")) {
          next();
          return;
        }

        const requestedUrl = new URL(request.url ?? "/", "http://vite.local");
        if (/^\/(auth\/start|oauth2_callback)\/?$/.test(requestedUrl.pathname)) {
          next();
          return;
        }
        const upstreamUrl = new URL(
          requestedUrl.pathname === "/login" ? `${requestedUrl.pathname}${requestedUrl.search}` : "/",
          `${adminTarget}/`,
        );
        const upstream = await fetch(upstreamUrl, {
          headers: {
            accept: "text/html",
            ...(request.headers.cookie ? { cookie: request.headers.cookie } : {}),
          },
        }).catch((error: unknown) => {
          if (!(error instanceof TypeError)) throw error;
          return undefined;
        });
        if (!upstream) {
          response.statusCode = 503;
          response.setHeader("content-type", "text/html; charset=utf-8");
          response.setHeader("cache-control", "no-store");
          response.end(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Admin server unavailable</title><body><main><h1>Admin server unavailable</h1><p>Start the authenticated Admin server with <code>pnpm dev admin</code>, then reload this page.</p><a href="${adminTarget}/login">Open Admin login</a></main></body></html>`);
          return;
        }

        const upstreamHtml = await upstream.text();
        const setCookie = upstream.headers.get("set-cookie");
        if (setCookie) response.setHeader("set-cookie", setCookie);
        response.statusCode = upstream.status;
        response.setHeader("content-type", upstream.headers.get("content-type") ?? "text/html; charset=utf-8");
        response.setHeader("cache-control", "no-store");

        const runtimeConfig = upstreamHtml.match(runtimeConfigPattern)?.[1];
        if (!runtimeConfig) {
          response.end(upstreamHtml);
          return;
        }

        const sourceHtml = await readFile(new URL("./index.html", import.meta.url), "utf8");
        const transformedHtml = await server.transformIndexHtml(requestedUrl.pathname, sourceHtml);
        if (!runtimeConfigPattern.test(transformedHtml)) {
          response.statusCode = 500;
          response.end("Admin runtime configuration was not present in the React entry page.");
          return;
        }
        response.end(transformedHtml.replace(runtimeConfigPattern, (match) =>
          match.replace(/>[\s\S]*<\/script>/, `>${runtimeConfig}</script>`),
        ));
      });
    },
  };
}

export default defineConfig(({ command }) => ({
  root: uiRoot,
  base: command === "serve" ? "/" : "/static/admin/",
  plugins: [adminSessionGate(), TanStackRouterVite({ target: "react", autoCodeSplitting: true }), react(), tailwindcss()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
    dedupe: ["react", "react-dom"],
  },
  build: {
    outDir: fileURLToPath(new URL("./dist", import.meta.url)),
    emptyOutDir: true,
  },
  server: {
    host: process.env.SIDRA_ADMIN_UI_HOST ?? "127.0.0.1",
    port: adminUiPort,
    strictPort: true,
    proxy: {
      "/api/admin": { target: adminTarget, changeOrigin: false },
      "/static": { target: adminTarget, changeOrigin: false },
      "/login": { target: adminTarget, changeOrigin: false },
      "/auth": { target: adminTarget, changeOrigin: false },
      "/oauth2_callback": { target: adminTarget, changeOrigin: false },
      "/logout": { target: adminTarget, changeOrigin: false },
    },
  },
}));
