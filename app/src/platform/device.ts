import { App } from '@capacitor/app';
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import type { TokenStore } from './api.ts';
import type { Db } from './db.ts';

export interface SpeechEvent {
  /** Which start it belongs to. */
  id: number;
  kind: 'guess' | 'phrase' | 'level' | 'end';
  text?: string;
  /** The speaker made a pause, after which the next guess can start from nothing. */
  pause?: boolean;
  level?: number;
  reason?: string;
}
/** Speech recognition on the iPhone. */
export interface PhoneSpeech {
  /** Rejects with a code: "denied", "needs-server", "unavailable" or "no-microphone". */
  startListening(options: { id: number; server: boolean }): Promise<void>;
  stopListening(options: { id: number }): Promise<void>;
  addListener(name: 'speech', handler: (event: SpeechEvent) => void): Promise<PluginListenerHandle>;
}

/** The app's own small iOS plugin: ios/App/App/DevicePlugin.swift */
interface DevicePlugin extends PhoneSpeech {
  getToken(): Promise<{ token: string | null }>;
  setToken(options: { token: string | null }): Promise<void>;
  /** Encrypts the database folder whenever the iPhone is locked. */
  protectData(): Promise<void>;
  /** Replaces what the widget shows. Null removes it. */
  setWidget(options: { json: string | null }): Promise<void>;
  /** A light tap in the hand. */
  tap(): Promise<void>;
}
const Device = registerPlugin<DevicePlugin>('InsightDevice');

const native = Capacitor.isNativePlatform();

export const phoneSpeech: PhoneSpeech | null = native ? Device : null;

export async function openDb(): Promise<Db> {
  if (native) {
    const { openNativeDb } = await import('./nativeDb.ts');
    const db = await openNativeDb();
    await Device.protectData();
    return db;
  }
  if (import.meta.env.MODE === 'production') throw new Error('The production build only runs on an iPhone');
  if (import.meta.env.MODE === 'lab') return (await import('../lab/labDb.ts')).openLabDb();
  const { openWebDb } = await import('./webDb.ts');
  return openWebDb();
}

/** A light tap in the hand, where the phone can do it. */
export function tapHand(): void {
  if (native) void Device.tap().catch(() => {});
  else navigator.vibrate?.(8);
}

/** The server token lives in the iPhone's Keychain. */
export const tokens: TokenStore = native
  ? {
      get: async () => (await Device.getToken()).token ?? null,
      set: (token) => Device.setToken({ token }),
    }
  : {
      get: async () => localStorage.getItem('dev_token'),
      set: async (token) => (token ? localStorage.setItem('dev_token', token) : localStorage.removeItem('dev_token')),
    };

export async function setWidget(json: string | null): Promise<void> {
  if (native) return Device.setWidget({ json });
  if (json === null) localStorage.removeItem('dev_widget');
  else localStorage.setItem('dev_widget', json);
}

/**
 * Listens for links that open the app. One that started the app waits for the first listener.
 * A browser has no such links, so tests put one in "dev_link" and send a "dev-link" event.
 */
export function onLink(handler: (url: string) => void): () => void {
  if (native) {
    const listener = App.addListener('appUrlOpen', ({ url }) => handler(import.meta.env.MODE === 'lab' ? url.replace(/^insightlab:/, 'insightplus:') : url));
    return () => void listener.then((one) => one.remove());
  }
  const take = () => {
    const url = localStorage.getItem('dev_link');
    localStorage.removeItem('dev_link');
    if (url) handler(url);
  };
  take();
  window.addEventListener('dev-link', take);
  return () => window.removeEventListener('dev-link', take);
}

/** False in the lab's page on the web: it sits inside another page, which refuses downloads. */
export const canShare = import.meta.env.MODE !== 'lab' || native || window.parent === window;

/** Hands a text file to the iPhone's share sheet, or downloads it in a browser. */
export async function shareFile(name: string, text: string): Promise<void> {
  if (!native) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    link.download = name;
    link.click();
    URL.revokeObjectURL(link.href);
    return;
  }
  const file = { path: name, directory: Directory.Cache };
  const { uri } = await Filesystem.writeFile({ ...file, data: text, encoding: Encoding.UTF8 });
  try {
    await Share.share({ files: [uri] });
  } catch (error) {
    // Closing the share sheet without choosing anything is reported as an error.
    if (!/cancel/i.test(String(error))) throw error;
  } finally {
    await Filesystem.deleteFile(file);
  }
}
