import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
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
//  - worker (PICKET_LANDING_WORKER=1): the Cloudflare Worker bundle in dist-worker/. launch-assets
//    go to public/ (static assets) and the four pages stay templates in pages/: the Worker renders
//    them per request from the release.json stored in R2, so publishing an APK never needs a redeploy.
const root = fileURLToPath(new URL('../', import.meta.url));
const workerBuild = process.env.PICKET_LANDING_WORKER === '1' || process.argv.includes('--worker');
const pagesOnly = process.env.PICKET_LANDING_PAGES_ONLY === '1';
const releasePath = process.env.PICKET_RELEASE_JSON || path.join(root, 'release.json');
const output = process.env.PICKET_LANDING_OUT || path.join(root, workerBuild ? 'dist-worker' : 'dist');
const PAGES = ['index.html', 'privacy.html', 'account-deletion.html', 'terms.html'];
// CSS/JS keep stable names but change content between landing versions, and
// browsers may cache them: tag each with its content hash so a new page never
// runs with an old stylesheet or script.
const versionAssets = async (html) => {
  let out = html;
  for (const [ref, file] of new Map([...html.matchAll(/"(\/launch-assets\/([\w.-]+\.(?:css|js)))"/g)].map((m) => [m[1], m[2]]))) {
    const hash = createHash('sha256').update(await readFile(path.join(root, 'site', 'launch-assets', file))).digest('hex').slice(0, 10);
    out = out.replaceAll(`"${ref}"`, `"${ref}?v=${hash}"`);
  }
  return out;
};

if (workerBuild) {
  await rm(output, { recursive:true, force:true });
  await mkdir(path.join(output, 'pages'), { recursive:true });
  await cp(path.join(root, 'site', 'launch-assets'), path.join(output, 'public', 'launch-assets'), { recursive:true });
  for (const page of PAGES) {
    await writeFile(path.join(output, 'pages', page), await versionAssets(await readFile(path.join(root, 'site', page), 'utf8')));
  }
  console.log(`Landing Worker bundle written to ${output}.`);
  process.exit(0);
}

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
for (const page of PAGES) {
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
