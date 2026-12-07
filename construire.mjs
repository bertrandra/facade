// Construit facade.html, a la racine du depot : une page autonome (aucun fichier a cote, aucun
// reseau), construite depuis src/ (la chaine de calibration de Plan y est copiee dans src/plan/).
//
//   node construire.mjs              ecrit facade.html
//   node construire.mjs --verifier   joue src/verifier.ts (photos synthetiques)
//   node construire.mjs --dist <dossier>   ecrit facade.html et panoramax.html dans <dossier> (le site
//                                    deploye, hors git), sans toucher a facade.html de la racine
import { build } from 'esbuild';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const racine = dirname(fileURLToPath(import.meta.url));
const ici = resolve(racine, 'src');

if (process.argv.includes('--verifier')) {
  const sortie = resolve(racine, 'node_modules/.cache/facade-verifier.mjs');
  await build({ entryPoints: [resolve(ici, 'verifier.ts')], bundle: true, format: 'esm', platform: 'node', outfile: sortie, logLevel: 'warning' });
  execFileSync(process.execPath, [sortie], { stdio: 'inherit' });
  process.exit(0);
}

// Le Web Worker du calcul, embarque comme texte dans la page (lance depuis une URL blob:).
const travail = await build({ entryPoints: [resolve(ici, 'travail.ts')], bundle: true, format: 'iife', target: ['es2020', 'safari14'], minify: true, write: false, logLevel: 'warning' });
const r = await build({
  entryPoints: [resolve(ici, 'main.ts')],
  bundle: true,
  format: 'iife',
  target: ['es2020', 'safari14'],
  minify: true,
  write: false,
  logLevel: 'warning',
  define: { __TRAVAIL__: JSON.stringify(travail.outputFiles[0].text) },
});
const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const modele = readFileSync(resolve(ici, 'modele.html'), 'utf8');
const commit = (() => {
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: racine }).toString().trim();
  } catch {
    return 'inconnu';
  }
})();
const page = modele.replace('/*SCRIPT*/', () => js).replaceAll('{{COMMIT}}', commit);
// Seule, la page porte elle-meme les marges des encoches du telephone.
const html = page.replace('/*DOC*/', ':root { padding-top: env(safe-area-inset-top, 0px); padding-bottom: env(safe-area-inset-bottom, 0px); }');
// --dist <dossier> : le site a servir, seul dans son dossier (les deux pages se lient en relatif).
const d = process.argv.indexOf('--dist');
const dist = d > 0 && process.argv[d + 1] ? resolve(process.argv[d + 1]) : null;
if (dist) {
  mkdirSync(dist, { recursive: true });
  copyFileSync(resolve(racine, 'panoramax.html'), resolve(dist, 'panoramax.html'));
}
writeFileSync(resolve(dist ?? racine, 'facade.html'), html);
console.log((dist ? dist + '/' : '') + 'facade.html : ' + Math.round(html.length / 1024) + ' Ko (commit ' + commit + ')');

// --artifact <fichier> : la meme page, sans son squelette, pour une publication sur claude.ai
// (l'hote fournit doctype, head et marges des encoches).
const i = process.argv.indexOf('--artifact');
if (i > 0 && process.argv[i + 1]) {
  const corps = page
    .replace('/*DOC*/', '')
    .replace(/^<!doctype html>\s*<html lang="fr">\s*<head>\s*/i, '')
    .replace(/<meta charset="utf-8">\s*<meta name="viewport"[^>]*>\s*/, '')
    .replace(/<\/head>\s*<body>\s*/, '')
    .replace(/<\/body>\s*<\/html>\s*$/, '');
  writeFileSync(resolve(process.argv[i + 1]), corps);
  console.log('variante publiee : ' + process.argv[i + 1]);
}
