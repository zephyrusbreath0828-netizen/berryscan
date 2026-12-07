/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

declare module 'heic2any' {
  type HeicOptions = {
    blob: Blob;
    toType?: string;
    quality?: number;
    multiple?: boolean;
  };
  export default function heic2any(options: HeicOptions): Promise<Blob | Blob[]>;
}

interface ImportMetaEnv {
  readonly VITE_FIREBASE_API_KEY?: string;
  readonly VITE_FIREBASE_AUTH_DOMAIN?: string;
  readonly VITE_FIREBASE_PROJECT_ID?: string;
  readonly VITE_FIREBASE_MESSAGING_SENDER_ID?: string;
  readonly VITE_FIREBASE_APP_ID?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt(): Promise<void>;
}
