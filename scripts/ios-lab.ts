/**
 * Makes ios-lab/, an Xcode project for "Insight Lab": the lab build as an app of its own, next to the normal one.
 * It only reads ios/, and can be run again at any time. See docs/lab.md.
 *
 *   npm run ios:lab -- [--id com.yourname.insightlab] [--no-open]
 */
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const NAME = 'Insight Lab';
const SCHEME = 'insightlab';
/** Everything the lab app loads is inside it, so its web part may not reach any server. */
const POLICY =
  "default-src 'self' capacitor:; script-src 'self' capacitor:; style-src 'self' capacitor: 'unsafe-inline'; " +
  "font-src 'self' capacitor: data:; img-src 'self' capacitor: data: blob:";

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const from = join(root, 'ios');
const to = join(root, 'ios-lab');
const PROJECT = 'App/App.xcodeproj/project.pbxproj';

// Capacitor would only say so at the end, after everything else was made.
if (Number(process.versions.node.split('.')[0]) < 24) stop(`This needs Node 24 or newer, and this is ${process.version}.`);

const { values } = parseArgs({ options: { id: { type: 'string' }, 'no-open': { type: 'boolean' } } });

/** The app's own identifier. The widget's is the same with ".widget" behind it. */
const appId = (project: string) =>
  [...project.matchAll(/PRODUCT_BUNDLE_IDENTIFIER = "?([\w.-]+)"?;/g)].map(([, id]) => id!).find((id) => !id.endsWith('.widget'));
const team = (project: string) => /DEVELOPMENT_TEAM = "?(\w+)"?;/.exec(project)?.[1];

const normal = readFileSync(join(from, PROJECT), 'utf8');
// What was chosen for the lab before, also in Xcode, stays.
const before = existsSync(join(to, PROJECT)) ? readFileSync(join(to, PROJECT), 'utf8') : '';
const id = values.id ?? appId(before) ?? `${appId(normal)}.lab`;
if (!/^[A-Za-z][\w-]*(\.[\w-]+)+$/.test(id) || id.includes('_') || id.endsWith('.widget')) stop(`"${id}" cannot be an identifier. Use letters, digits and dots, such as com.yourname.insightlab`);
if (id === appId(normal)) stop('The lab needs another identifier than the normal app. With the same one it would replace it.');

for (const part of ['App/App', 'App/InsightWidget', 'App/CapApp-SPM', 'www']) rmSync(join(to, part), { recursive: true, force: true });
const made = new Set(['public', 'capacitor.config.json', 'config.xml', 'symlinks', 'xcuserdata', 'build', 'DerivedData', 'capacitor-cordova-ios-plugins']);
cpSync(from, to, { recursive: true, filter: (path) => !made.has(basename(path)) });

const chosen = team(before);
change(PROJECT, [
  [/PRODUCT_BUNDLE_IDENTIFIER = "?[\w.-]+?(\.widget)?"?;/g, (_, widget = '') => `PRODUCT_BUNDLE_IDENTIFIER = "${id}${widget}";`],
  ...(chosen
    ? ([
        [/\n\s*DEVELOPMENT_TEAM = [^;]*;/g, () => '', true],
        [/(\n\s*)CODE_SIGN_STYLE = Automatic;/g, (line, space) => `${line}${space}DEVELOPMENT_TEAM = ${chosen};`],
      ] satisfies Change[])
    : []),
]);
for (const part of ['App', 'InsightWidget']) {
  change(`App/${part}/Info.plist`, [[/(<key>CFBundleDisplayName<\/key>\s*<string>)[^<]*/, (_, start) => start + NAME]]);
  change(`App/${part}/${part}.entitlements`, [[/<string>group\.[^<]*/, () => `<string>group.${id}`]]);
}
change('App/App/Info.plist', [
  [/(<key>CFBundleURLName<\/key>\s*<string>)[^<]*/, (_, start) => start + id],
  [/<string>insightplus</, () => `<string>${SCHEME}<`],
  [/Insight\+ shows/, () => `${NAME} shows`],
]);
change('App/App/DevicePlugin.swift', [[/(kSecAttrService as String: ")[^"]*/, (_, start) => start + id]]);
change('App/InsightWidget/WidgetStore.swift', [[/"group\.[^"]*"/, () => `"group.${id}"`]]);
change('App/InsightWidget/InsightWidget.swift', [[/"insightplus"/, () => `"${SCHEME}"`]]);

run('vite', ['build', '--mode', 'lab', '--outDir', '../ios-lab/www'], root);
change('www/index.html', [[/<title>/, () => `<meta http-equiv="Content-Security-Policy" content="${POLICY}" />\n    <title>`]]);

// ios-lab is a small Capacitor project of its own, so that `cap` never looks at the normal one.
const settings = JSON.parse(readFileSync(join(root, 'capacitor.config.json'), 'utf8')) as object;
const { dependencies } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { dependencies: object };
save('capacitor.config.json', { ...settings, appId: id, appName: NAME, webDir: 'www', ios: { path: '.' } });
save('package.json', { name: 'insight-lab', private: true, dependencies });
run('cap', ['sync', 'ios'], to);

console.log(`\n${NAME} is ready in ios-lab/ (${id}). The normal project in ios/ was not changed.`);
if (process.platform !== 'darwin') console.log('Open it on a Mac: npm run ios:lab');
else if (!values['no-open']) run('cap', ['open', 'ios'], to);

type Change = [pattern: RegExp, by: (match: string, ...groups: string[]) => string, optional?: boolean];

/** Stops if something to change is not there, because the lab could then touch the normal app's data. */
function change(file: string, changes: Change[]): void {
  const path = join(to, file);
  let text = readFileSync(path, 'utf8');
  for (const [pattern, by, optional] of changes) {
    if (!optional && text.search(pattern) < 0) stop(`${file} has changed: ${pattern} was not found. Update scripts/ios-lab.ts.`);
    text = text.replace(pattern, by);
  }
  writeFileSync(path, text);
}

function save(file: string, value: object): void {
  mkdirSync(to, { recursive: true });
  writeFileSync(join(to, file), `${JSON.stringify(value, null, 2)}\n`);
}

function run(tool: 'vite' | 'cap', args: string[], cwd: string): void {
  execFileSync(join(root, 'node_modules/.bin', tool), args, { cwd, stdio: 'inherit' });
}

function stop(message: string): never {
  console.error(message);
  process.exit(1);
}
