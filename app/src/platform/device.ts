import { Capacitor, registerPlugin } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import type { TokenStore } from './api.ts';
import type { Db } from './db.ts';

/** The app's own small iOS plugin: ios/App/App/DevicePlugin.swift */
interface DevicePlugin {
  getToken(): Promise<{ token: string | null }>;
  setToken(options: { token: string | null }): Promise<void>;
  /** Encrypts the database folder whenever the iPhone is locked. */
  protectData(): Promise<void>;
}
const Device = registerPlugin<DevicePlugin>('InsightDevice');

const native = Capacitor.isNativePlatform();

export async function openDb(): Promise<Db> {
  if (native) {
    const { openNativeDb } = await import('./nativeDb.ts');
    const db = await openNativeDb();
    await Device.protectData();
    return db;
  }
  if (import.meta.env.MODE === 'production') throw new Error('The production build only runs on an iPhone');
  const { openWebDb } = await import('./webDb.ts');
  return openWebDb();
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
