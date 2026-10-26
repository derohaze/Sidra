import React from "react";
import { RouterProvider } from "@tanstack/react-router";
import { createRoot } from "react-dom/client";

import { adminLoginPath, hasAdminSession, isAdminLoginPath, runtimeConfig } from "./runtime";
import { getRouter } from "./router";
import "./styles.css";

const rootElement = document.getElementById("root");

if (!rootElement) {
  throw new Error("Admin application root is missing.");
}

if (!hasAdminSession() && !isAdminLoginPath()) {
  window.location.replace(adminLoginPath());
} else {
  if (runtimeConfig.fontStylesheet) {
    const fontStylesheet = document.createElement("link");
    fontStylesheet.rel = "stylesheet";
    fontStylesheet.href = runtimeConfig.fontStylesheet;
    document.head.appendChild(fontStylesheet);
  }

  const router = getRouter(runtimeConfig.basePath);

  if (hasAdminSession() && isAdminLoginPath()) {
    window.location.replace(`${runtimeConfig.basePath.replace(/\/$/, "")}/` || "/");
  }

  createRoot(rootElement).render(
    <React.StrictMode>
      <RouterProvider router={router} />
    </React.StrictMode>,
  );
}
