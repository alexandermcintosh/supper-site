// Pre-renders every recipe a kitchen chose to list on the web.
//
//   node tools/build-recipes.mjs                 # live data from Supabase
//   node tools/build-recipes.mjs --fixture f.json  # a saved { recipes: [...] }
//
// Writes r/<slug>/index.html for each listed recipe, recipes/index.html (the
// browse page Google crawls into), sitemap.xml and robots.txt, and deletes the
// page of any recipe that has since been unlisted. Run hourly by
// .github/workflows/recipes.yml. No dependencies: Node 20+.

import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  APP_STORE, SITE, esc, headTags, recipeURL, renderRecipe, siteBar, siteFooter, summary,
} from "../recipe-render.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const API = "https://lrkkyqzlxzgmthrfwudl.supabase.co/functions/v1/shared-recipe?list=1";
const V = "20261217";

// The site's own pages, for the sitemap.
const STATIC_PAGES = ["", "recipes/", "support.html", "privacy.html", "guidelines.html"];

const fixture = process.argv.indexOf("--fixture");
const data = fixture > 0
  ? JSON.parse(await readFile(process.argv[fixture + 1], "utf8"))
  : await fetch(API).then((res) => {
    if (!res.ok) throw new Error(`shared-recipe list: HTTP ${res.status}`);
    return res.json();
  });

const recipes = (data.recipes || []).filter((r) =>
  r && r.listed && !r.method_at_source && /^[A-Za-z0-9]{8,24}$/.test(r.slug || ""));

const page = ({ head, body, base, bodyClass = "recipe-page" }) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#f5f3eb">
${head.trim()}
<link rel="icon" href="${base}icon.png">
<link rel="stylesheet" href="${base}style.css?v=${V}">
<link rel="stylesheet" href="${base}recipe.css?v=${V}">
</head>
<body class="${bodyClass}">
<main>
${siteBar(base)}
${body.trim()}
${siteFooter(base)}
</main>
</body>
</html>
`;

// 1. One page per listed recipe.
for (const r of recipes) {
  const base = "../../";
  const html = page({
    base,
    head: headTags(r, { indexable: true }),
    body: renderRecipe(r, { base }) + `
<script type="module">
import { enhance } from "${base}recipe-render.js?v=${V}";
enhance(document.querySelector(".recipe"));
</script>`,
  });
  await mkdir(join(ROOT, "r", r.slug), { recursive: true });
  await writeFile(join(ROOT, "r", r.slug, "index.html"), html);
}

// 2. Unlisted (or deleted) recipes come down.
const keep = new Set(recipes.map((r) => r.slug));
const existing = await readdir(join(ROOT, "r")).catch(() => []);
for (const slug of existing) {
  if (!keep.has(slug)) await rm(join(ROOT, "r", slug), { recursive: true, force: true });
}

// 3. The browse page.
const card = (r) => `
  <li><a href="../r/${r.slug}/">
    ${r.hero_url
      ? `<img src="${esc(r.hero_url)}" alt="" loading="lazy">`
      : `<div class="plate-art" aria-hidden="true"><span class="plate"><span class="plate-food">${esc(r.emoji || "🍽️")}</span></span></div>`}
    <div class="card-text"><h2>${esc(r.title)}</h2><p>${esc(r.household ? `${r.household}${r.total_minutes ? ` · ${r.total_minutes} min` : ""}` : summary(r))}</p></div>
  </a></li>`;

await mkdir(join(ROOT, "recipes"), { recursive: true });
await writeFile(join(ROOT, "recipes", "index.html"), page({
  base: "../",
  head: `
<title>Recipes from real kitchens · Supper</title>
<meta name="description" content="Recipes home cooks make again and again, shared from their Supper cookbooks.">
<link rel="canonical" href="${SITE}/recipes/">
<meta property="og:title" content="Recipes from real kitchens">
<meta property="og:description" content="Recipes home cooks make again and again, shared from their Supper cookbooks.">
<meta property="og:image" content="${SITE}/img/og.jpg">
<meta name="apple-itunes-app" content="app-id=6816601528">`,
  body: `
<header class="browse-head">
  <h1>Recipes from real kitchens</h1>
  <p>Dishes households cook again and again, shared from their Supper cookbooks.</p>
</header>
${recipes.length
    ? `<ul class="cards">${recipes.map(card).join("")}</ul>`
    : `<p class="muted">The first recipes are on their way.</p>`}
<aside class="save-card">
  <div class="save-plate" aria-hidden="true"><img src="../img/mushroom.png" alt=""></div>
  <div><h2>Share yours</h2><p>In Supper, open a recipe you made up or tweaked, tap Share, and switch on Show on supper.kitchen.</p></div>
  <a class="button" href="${APP_STORE}">Get Supper, free</a>
</aside>`,
}));

// 4. Sitemap and robots. r.html stays crawlable on purpose: Google has to
//    read its noindex to keep link-only shares out of results.
const day = (s) => (s || new Date().toISOString()).slice(0, 10);
const urls = [
  ...STATIC_PAGES.map((p) => `  <url><loc>${SITE}/${p}</loc></url>`),
  ...recipes.map((r) => `  <url><loc>${recipeURL(r)}</loc><lastmod>${day(r.updated_at > (r.listed_at || "") ? r.updated_at : r.listed_at)}</lastmod></url>`),
];
await writeFile(join(ROOT, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join("\n")}
</urlset>
`);
await writeFile(join(ROOT, "robots.txt"), `User-agent: *
Disallow: /admin.html
Disallow: /join.html

Sitemap: ${SITE}/sitemap.xml
`);

console.log(`${recipes.length} listed recipe page(s); removed ${existing.filter((s) => !keep.has(s)).length}.`);
