import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { renderRelease, validateRelease, verifyApkBytes } from '../src/release.mjs';

// Two modes:
//  - full build (default): release.json + the signed APK in PICKET_APK -> dist/ with pages,
//    launch-assets, release.json and downloads/<apk>.
//  - pages only (PICKET_LANDING_PAGES_ONLY=1): render the four pages and copy launch-assets for the
//    release described by PICKET_RELEASE_JSON (the live dist/release.json on the server) into
//    PICKET_LANDING_OUT. No APK is needed and release.json/downloads are left alone, so
//    deploy/release.sh can ship landing HTML/CSS/JS changes without touching the published APK.
const root = fileURLToPath(new URL('../', import.meta.url));
const pagesOnly = process.env.PICKET_LANDING_PAGES_ONLY === '1';
const releasePath = process.env.PICKET_RELEASE_JSON || path.join(root, 'release.json');
const output = process.env.PICKET_LANDING_OUT || path.join(root, 'dist');
const release = validateRelease(JSON.parse(await readFile(releasePath, 'utf8')));

let apk;
if (!pagesOnly) {
  const apkPath = process.env.PICKET_APK;
  if (!apkPath) throw new Error('Set PICKET_APK to the verified, signed ARM64 production APK.');
  apk = await readFile(apkPath);
  verifyApkBytes(release, apk);
}
await mkdir(output, { recursive:true });
await cp(path.join(root, 'site', 'launch-assets'), path.join(output, 'launch-assets'), { recursive:true });
// CSS/JS keep stable names but change content between landing versions, and
// Caddy lets browsers cache them for hours: tag each with its content hash so a
// new page never runs with an old stylesheet or script.
const versionAssets = async (html) => {
  let out = html;
  for (const [ref, file] of new Map([...html.matchAll(/"(\/launch-assets\/([\w.-]+\.(?:css|js)))"/g)].map((m) => [m[1], m[2]]))) {
    const hash = createHash('sha256').update(await readFile(path.join(root, 'site', 'launch-assets', file))).digest('hex').slice(0, 10);
    out = out.replaceAll(`"${ref}"`, `"${ref}?v=${hash}"`);
  }
  return out;
};
for (const page of ['index.html', 'privacy.html', 'account-deletion.html', 'terms.html']) {
  // Policy pages share the landing header/footer, including the APK link token.
  await writeFile(path.join(output, page), await versionAssets(renderRelease(await readFile(path.join(root, 'site', page), 'utf8'), release)));
}
if (pagesOnly) {
  console.log(`Landing pages rendered for ${release.filename} (APK and release.json untouched).`);
} else {
  await mkdir(path.join(output, 'downloads'), { recursive:true });
  await writeFile(path.join(output, 'release.json'), JSON.stringify(release, null, 2) + '\n');
  await writeFile(path.join(output, 'downloads', release.filename), apk);
  await writeFile(path.join(output, 'downloads', release.filename + '.sha256'), release.sha256 + '  ' + release.filename + '\n');
  console.log(`Landing built with verified ${release.filename} (${release.bytes} bytes).`);
}
