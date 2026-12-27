import sqlite from '../../../node_modules/@capacitor-community/sqlite/LICENSE?raw';
import app from '../../../node_modules/@capacitor/app/LICENSE?raw';
import calendar from '../../../node_modules/@capacitor/calendar/LICENSE?raw';
import capacitor from '../../../node_modules/@capacitor/core/LICENSE?raw';
import filesystem from '../../../node_modules/@capacitor/filesystem/LICENSE?raw';
import ios from '../../../node_modules/@capacitor/ios/LICENSE?raw';
import share from '../../../node_modules/@capacitor/share/LICENSE?raw';
import synapse from '../../../node_modules/@capacitor/synapse/LICENSE.md?raw';
import dmSans from '../../../node_modules/@fontsource/dm-sans/LICENSE?raw';
import lora from '../../../node_modules/@fontsource/lora/LICENSE?raw';
import reactDom from '../../../node_modules/react-dom/LICENSE?raw';
import react from '../../../node_modules/react/LICENSE?raw';
import scheduler from '../../../node_modules/scheduler/LICENSE?raw';
import zod from '../../../node_modules/zod/LICENSE?raw';
import cordova from './cordova.txt?raw';
import filesystemLib from './ion-ios-filesystem.txt?raw';
import sqlcipher from './sqlcipher.txt?raw';
import zipFoundation from './zipfoundation.txt?raw';

/**
 * Everything by others that ships in the iPhone app. npm packages bring their own text at build time.
 * The last four are native code without a text in npm, so theirs are copies. Cordova is a part of @capacitor/ios.
 */
export const LICENCES: Record<string, string> = {
  react,
  'react-dom': reactDom,
  scheduler,
  zod,
  '@capacitor/core': capacitor,
  '@capacitor/ios': ios,
  '@capacitor/app': app,
  '@capacitor/calendar': calendar,
  '@capacitor/filesystem': filesystem,
  '@capacitor/share': share,
  '@capacitor/synapse': synapse,
  '@capacitor-community/sqlite': sqlite,
  '@fontsource/dm-sans': dmSans,
  '@fontsource/lora': lora,
  'Apache Cordova': cordova,
  'ion-ios-filesystem': filesystemLib,
  SQLCipher: sqlcipher,
  ZIPFoundation: zipFoundation,
};
