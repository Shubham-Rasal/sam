/// <reference types="@electron-forge/plugin-vite/forge-vite-env" />

declare module '*.webp' {
  const url: string;
  export default url;
}
