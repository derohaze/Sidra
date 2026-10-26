export type AdminRuntimeConfig = {
  basePath: string;
  fontStylesheet: string;
  csrfToken: string;
  authenticated: boolean;
  availableAcls: string[];
};

const defaultRuntimeConfig: AdminRuntimeConfig = {
  basePath: "",
  fontStylesheet: "",
  csrfToken: "",
  authenticated: false,
  availableAcls: [],
};

const runtimeConfigElement = document.getElementById("sidra-admin-runtime-config");

export const runtimeConfig: AdminRuntimeConfig = runtimeConfigElement
  ? { ...defaultRuntimeConfig, ...JSON.parse(runtimeConfigElement.textContent || "{}") }
  : defaultRuntimeConfig;

export function hasAdminSession(config = runtimeConfig) {
  return config.authenticated;
}

export function adminLoginPath(config = runtimeConfig) {
  return `${config.basePath.replace(/\/+$/, "")}/login` || "/login";
}

export function isAdminLoginPath(config = runtimeConfig) {
  return window.location.pathname === adminLoginPath(config);
}
