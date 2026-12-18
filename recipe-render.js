// One renderer for a shared recipe, used two ways:
//  - tools/build-recipes.mjs pre-renders listed recipes to /r/<slug>/ so
//    Google (and link previews) read real HTML, with Recipe structured data;
//  - r.html renders any share link in the browser.
// Pure string functions: no DOM, no fetch.

export const SITE = "https://supper.kitchen";
export const APP_STORE = "https://apps.apple.com/app/id6816601528";

const CATEGORY = {
  starters: "Starter", mains: "Main", sides: "Side", soups_salads: "Soup & salad",
  desserts: "Dessert", drinks: "Drink", sauces_staples: "Sauce & staple", breakfast: "Breakfast",
};
const EFFORT = { easy: "Easy", medium: "Some effort", project: "A project" };

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export const safeURL = (u) => {
  try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : null; } catch { return null; }
};

export const recipeURL = (r) => `${SITE}/r/${r.slug}/`;

/** Captured from someone else's page: shown with credit, kept out of search. */
export const indexable = (r) => !r.method_at_source;

/** "Loved 3 times · made 9 times", the proof on a card. */
export function proof(r) {
  const bits = [];
  if (r.saves > 0) bits.push(`saved by ${r.saves} kitchen${r.saves === 1 ? "" : "s"}`);
  if (r.loved_count > 1) bits.push(`loved ${r.loved_count} times`);
  if (r.cooks > 1) bits.push(`made ${r.cooks} times`);
  const s = bits.slice(0, 2).join(" · ");
  return s ? s[0].toUpperCase() + s.slice(1) : "";
}

/** A browse card, linked from `base` (the path to the site root). */
export function card(r, base = "") {
  const source = safeURL(r.source_url);
  const host = r.method_at_source && source ? new URL(source).hostname.replace(/^www\./, "") : null;
  const meta = [r.household, host && `from ${host}`].filter(Boolean).join(" · ");
  const p = proof(r);
  return `
  <li><a href="${base}r/${r.slug}/">
    ${r.hero_url
      ? `<img src="${esc(r.hero_url)}" alt="" loading="lazy">`
      : `<div class="plate-art" aria-hidden="true"><span class="plate"><span class="plate-food">${esc(r.emoji || "🍽️")}</span></span></div>`}
    <div class="card-text"><h2>${esc(r.title)}</h2>${p ? `<p class="proof">${esc(p)}</p>` : ""}<p>${esc(meta)}</p></div>
  </a></li>`;
}

const ingredientParts = (i) => ({
  amount: [i.qty, i.unit].filter(Boolean).join(" "),
  item: i.item || "",
  note: i.note || "",
});
const ingredientText = (i) => {
  const p = ingredientParts(i);
  return [p.amount, p.item].filter(Boolean).join(" ") + (p.note ? ` (${p.note})` : "");
};

const minutes = (m) => {
  if (!m) return null;
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h} hr ${r} min` : `${h} hr`;
};

/** One sentence for meta descriptions and link previews. */
export function summary(r) {
  if (r.description) return trim(r.description, 155);
  const bits = [
    r.total_minutes && `Ready in ${minutes(r.total_minutes)}`,
    r.servings && `serves ${r.servings}`,
    (r.ingredients || []).length && `${r.ingredients.length} ingredients`,
  ].filter(Boolean);
  const lead = bits.length ? bits.join(", ") + "." : "";
  const who = r.household ? ` ${r.loved ? "A proven favourite of" : "From the kitchen of"} ${r.household}.` : "";
  return trim(`${lead}${who}`.trim() || "A recipe shared from Supper.", 155);
}
const trim = (s, n) => (s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, "") + "…" : s);

/** schema.org/Recipe, for Google's recipe results. */
export function structuredData(r) {
  const data = {
    "@context": "https://schema.org",
    "@type": "Recipe",
    name: r.title,
    description: summary(r),
    url: recipeURL(r),
    recipeIngredient: (r.ingredients || []).map(ingredientText),
    recipeInstructions: (r.steps || []).map((s, i) => ({
      "@type": "HowToStep", position: i + 1, text: s.text, url: `${recipeURL(r)}#step-${i + 1}`,
    })),
    publisher: { "@type": "Organization", name: "Supper", url: SITE, logo: `${SITE}/icon.png` },
  };
  if (r.hero_url) data.image = [r.hero_url];
  if (r.household) data.author = { "@type": "Person", name: r.household };
  if (r.listed_at) data.datePublished = r.listed_at.slice(0, 10);
  if (r.updated_at) data.dateModified = r.updated_at.slice(0, 10);
  if (r.total_minutes) data.totalTime = `PT${r.total_minutes}M`;
  if (r.servings) data.recipeYield = [String(r.servings), `${r.servings} servings`];
  if (r.category && CATEGORY[r.category]) data.recipeCategory = CATEGORY[r.category];
  if ((r.tags || []).length) data.keywords = r.tags.join(", ");
  // JSON inside <script>: never let "</script>" end it early.
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

/** The head tags a recipe page needs: title, description, previews, canonical. */
export function headTags(r, { indexable }) {
  const title = `${r.title} · Supper`;
  const desc = summary(r);
  const image = r.hero_url || `${SITE}/img/og.jpg`;
  return `
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
${indexable ? `<link rel="canonical" href="${esc(recipeURL(r))}">` : `<meta name="robots" content="noindex">`}
<meta property="og:type" content="article">
<meta property="og:site_name" content="Supper">
<meta property="og:title" content="${esc(r.title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${esc(image)}">
${indexable ? `<meta property="og:url" content="${esc(recipeURL(r))}">` : ""}
<meta name="twitter:card" content="${r.hero_url ? "summary_large_image" : "summary"}">
<meta name="apple-itunes-app" content="app-id=6816601528">
${indexable ? `<script type="application/ld+json">${structuredData(r)}</script>` : ""}`;
}

/** An empty white plate with a sage rim holding the dish's emoji: the stand-in
 *  for a recipe with no photo (never a gradient). */
const plate = (emoji) => `
  <div class="plate-art" aria-hidden="true"><span class="plate"><span class="plate-food">${esc(emoji || "🍽️")}</span></span></div>`;

const stepShots = (r, i) => {
  const urls = ((r.step_photos || {})[i] || []).map(safeURL).filter(Boolean);
  return urls.length
    ? `<span class="step-shots">${urls.map((u) => `<img src="${esc(u)}" alt="Step ${i + 1}" loading="lazy">`).join("")}</span>`
    : "";
};

/** The page body for a recipe. `base` is the path to the site root ("" or "../../"). */
export function renderRecipe(r, { base = "" } = {}) {
  const source = safeURL(r.source_url);
  const host = source ? new URL(source).hostname.replace(/^www\./, "") : null;

  const facts = [
    r.total_minutes && ["Time", minutes(r.total_minutes)],
    r.servings && ["Serves", String(r.servings)],
    r.effort && EFFORT[r.effort] && ["Effort", EFFORT[r.effort]],
    r.category && CATEGORY[r.category] && ["Course", CATEGORY[r.category]],
  ].filter(Boolean);

  const kitchen = r.household
    ? `<p class="kitchen">${r.loved ? "A proven favourite of" : "From the kitchen of"} <strong>${esc(r.household)}</strong>${
      r.cooks > 1 ? ` <span class="dot">·</span> cooked ${r.cooks} times` : ""}</p>`
    : "";

  const ingredients = (r.ingredients || []).length
    ? `<section class="panel ingredients-panel" aria-labelledby="ingredients">
        <h2 id="ingredients">Ingredients</h2>
        ${r.servings ? `<p class="panel-sub">For ${esc(r.servings)}</p>` : ""}
        <ul class="ingredients">${r.ingredients.map((i) => {
          const p = ingredientParts(i);
          return `<li><span class="amount">${esc(p.amount)}</span><span class="item">${esc(p.item)}${p.note ? ` <span class="note">${esc(p.note)}</span>` : ""}</span></li>`;
        }).join("")}</ul>
      </section>`
    : "";

  const method = r.method_at_source && source
    ? `<section class="panel method-panel">
        <h2>Method</h2>
        <p>The method is on the creator's page. Go and give them the visit.</p>
        <a class="button" href="${esc(source)}" target="_blank" rel="noopener">Method at ${esc(host)}</a>
      </section>`
    : (r.steps || []).length
      ? `<section class="panel method-panel" aria-labelledby="method">
          <h2 id="method">Method</h2>
          <ol class="steps">${r.steps.map((s, i) =>
            `<li id="step-${i + 1}"><span class="step-text">${esc(s.text)}${stepShots(r, i)}</span></li>`).join("")}</ol>
        </section>`
      : "";

  const tags = (r.tags || []).slice(0, 8);

  return `
<article class="recipe">
  <header class="recipe-head">
    <div class="recipe-media">
      ${r.hero_url ? `<img class="recipe-photo" src="${esc(r.hero_url)}" alt="${esc(r.title)}" fetchpriority="high">` : plate(r.emoji)}
    </div>
    <div class="recipe-intro">
      <h1>${esc(r.title)}</h1>
      ${kitchen}
      ${r.method_at_source && source ? `<p class="source-credit">Recipe by <a href="${esc(source)}" target="_blank" rel="noopener">${esc(host)}</a></p>` : ""}
      ${r.description ? `<p class="lede">${esc(r.description)}</p>` : ""}
      ${facts.length ? `<dl class="facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>` : ""}
      ${tags.length ? `<ul class="tags">${tags.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>` : ""}
    </div>
  </header>

  <div class="recipe-body">
    ${ingredients}
    ${method}
  </div>

  ${source && !r.method_at_source ? `<p class="credit">Originally from <a href="${esc(source)}" target="_blank" rel="noopener">${esc(host)}</a></p>` : ""}

  <aside class="save-card">
    <div class="save-plate" aria-hidden="true"><img src="${base}img/mushroom.png" alt=""></div>
    <div>
      <h2>Keep this one</h2>
      <p>Supper is a shared cookbook for your household. Save recipes from anywhere, decide what's for supper, and remember what you loved.</p>
    </div>
    <a class="button" href="${APP_STORE}">Get Supper, free</a>
  </aside>
</article>`;
}

/** Ingredient tick-off and the print button. Runs in the browser only. */
export function enhance(root) {
  root.querySelectorAll(".ingredients li").forEach((li) => {
    li.tabIndex = 0;
    li.setAttribute("role", "checkbox");
    li.setAttribute("aria-checked", "false");
    const toggle = () => li.setAttribute("aria-checked", String(li.classList.toggle("done")));
    li.addEventListener("click", toggle);
    li.addEventListener("keydown", (e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); toggle(); } });
  });
}

/** The top bar every recipe page shares. */
export const siteBar = (base = "") => `
  <div class="site-bar">
    <a class="brand" href="${base}./" aria-label="Supper home"><img src="${base}img/lockup.png" alt="Supper"></a>
    <nav><a href="${base}recipes/">Recipes</a><a href="${APP_STORE}">Get the app</a></nav>
  </div>`;

export const siteFooter = (base = "") => `
  <footer><a href="${base}./">Supper</a><a href="${base}recipes/">Recipes</a><a href="${base}privacy.html">Privacy</a><a href="${base}support.html">Support</a></footer>`;
