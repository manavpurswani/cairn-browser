/** Build-time values electron-vite puts in the main process (MAIN_VITE_*), from CI secrets. */
interface ImportMetaEnv {
  /** Google's "Desktop app" OAuth client for Drive sync; absent in builds made without it. */
  readonly MAIN_VITE_GOOGLE_CLIENT_ID?: string;
  readonly MAIN_VITE_GOOGLE_CLIENT_SECRET?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
