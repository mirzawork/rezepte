/* ===== Theme Management ===== */
const SUN_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>';
const MOON_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>';

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem('rezepte_bw_theme', theme);
  const btn = document.getElementById('theme-btn');
  if (btn) btn.innerHTML = theme === 'dark' ? SUN_SVG : MOON_SVG;
  const meta = document.getElementById('meta-theme-color');
  if (meta) meta.setAttribute('content', theme === 'dark' ? '#111111' : '#FFFFFF');
}
function toggleTheme() {
  const cur = document.documentElement.getAttribute('data-theme') || 'light';
  applyTheme(cur === 'dark' ? 'light' : 'dark');
}
applyTheme(localStorage.getItem('rezepte_bw_theme') || 'light');

/* ===== Constants & State ===== */
const GITHUB_OWNER = 'mirzawork';
const REZEPTE_REPO = 'rezepte';
const INBOX_REPO = 'rezepte-inbox';
const SITE_BASE = 'https://mirzawork.github.io/rezepte';

const STANDARD_CATEGORIES = [
  'Zum Ausprobieren',
  'Hauptspeise',
  'Salat',
  'Suppe',
  'Beilage',
  'Frühstück',
  'Snack',
  'Dessert',
  'Kuchen & Gebäck',
  'Soße & Dip',
  'Getränk',
];

const DAYS = [
  { key: 'mo', name: 'Montag', short: 'Mo', weekend: false },
  { key: 'di', name: 'Dienstag', short: 'Di', weekend: false },
  { key: 'mi', name: 'Mittwoch', short: 'Mi', weekend: false },
  { key: 'do', name: 'Donnerstag', short: 'Do', weekend: false },
  { key: 'fr', name: 'Freitag', short: 'Fr', weekend: false },
  { key: 'sa', name: 'Samstag', short: 'Sa', weekend: true },
  { key: 'so', name: 'Sonntag', short: 'So', weekend: true },
];

let allRecipes = [];
let activeView = 'galerie';
let activeCategory = 'Alle';
let activeRecipe = null;
let baseServings = 4;
let currentScale = 1;

// Persisted local overrides & state
let catOverrides = loadJSON('rezepte_cat_overrides', {});
let ingOverrides = loadJSON('rezepte_ing_overrides', {});
let isEditingIngredients = false;
let ingDraft = [];
let weekPlan = loadJSON('rezepte_wochenplan_v2', null);
let shopState = loadJSON('rezepte_shop_state_v1', { checked: {}, qtyOverride: {}, customItems: [], showExact: false });
let pickerTarget = null; // { dayKey, slotId }
let pickerCat = 'Alle';
let toastTimer = null;

function loadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}
function saveJSON(key, val) {
  try { localStorage.setItem(key, JSON.stringify(val)); } catch {}
}

const DELETED_BRING_LISTS = new Set(['hofer', 'billa', 'spar', 'lidl', 'penny']);
function getGhToken() { return (localStorage.getItem('rezepte_gh_token') || '').trim(); }
function getBringListName() {
  const saved = (localStorage.getItem('rezepte_bring_list') || '').trim();
  if (!saved || DELETED_BRING_LISTS.has(saved.toLowerCase())) return 'Einkaufsliste';
  return saved;
}

function showToast(msg, duration = 2600) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), duration);
}

function esc(s) {
  return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function mdInline(s) {
  return esc(s)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
}

function scaleLine(text, factor) {
  if (factor === 1) return text;
  return text.replace(/\*\*([0-9]+(?:[.,][0-9]+)?(?:\s?[–-]\s?[0-9]+(?:[.,][0-9]+)?)?)([^*]*)\*\*/g, (_, nums, rest) => {
    const scaled = nums.replace(/[0-9]+(?:[.,][0-9]+)?/g, n => {
      const v = parseFloat(n.replace(',', '.')) * factor;
      const r = Math.round(v * 4) / 4;
      return Number.isInteger(r) ? String(r) : String(r).replace('.', ',');
    });
    return `**${scaled}${rest}**`;
  });
}

function uid() {
  return 's' + Math.random().toString(36).slice(2, 9);
}

/* ===== View Switching ===== */
function switchView(view) {
  activeView = view;
  ['galerie', 'wochenplan', 'einkaufsliste'].forEach(v => {
    document.getElementById('view-' + v).classList.toggle('active', v === view);
    document.getElementById('nav-' + v).classList.toggle('active', v === view);
  });
  document.getElementById('tabs').classList.toggle('hidden', view !== 'galerie');
  document.getElementById('search-wrap').style.display = view === 'galerie' ? '' : 'none';

  if (view === 'wochenplan') renderWeekPlan();
  if (view === 'einkaufsliste') renderShoppingList();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function resetToGallery() {
  activeCategory = 'Alle';
  document.getElementById('search').value = '';
  switchView('galerie');
  renderTabs();
  renderGrid();
}

/* ===== VIEW 1: GALERIE ===== */
function renderTabs() {
  const counts = {};
  allRecipes.forEach(r => { counts[r.kategorie] = (counts[r.kategorie] || 0) + 1; });
  const otherCats = Object.keys(counts)
    .filter(c => c !== 'Zum Ausprobieren')
    .sort((a, b) => counts[b] - counts[a]);

  const cats = ['Alle'];
  if (counts['Zum Ausprobieren']) cats.push('Zum Ausprobieren');
  cats.push(...otherCats);

  if (activeCategory !== 'Alle' && !counts[activeCategory]) activeCategory = 'Alle';

  document.getElementById('tabs').innerHTML = cats.map(c => {
    const cls = c === activeCategory ? 'tab active' : 'tab';
    const cnt = c === 'Alle' ? allRecipes.length : counts[c];
    return `<button class="${cls}" onclick="setCategory('${c.replace(/'/g, "\\'")}')">${esc(c)}<span class="tab-num">${cnt}</span></button>`;
  }).join('');
}

function setCategory(cat) {
  activeCategory = cat;
  renderTabs();
  renderGrid();
}

function renderGrid() {
  const q = (document.getElementById('search').value || '').trim().toLowerCase();
  const filtered = allRecipes.filter(r => {
    if (activeCategory !== 'Alle' && r.kategorie !== activeCategory) return false;
    if (!q) return true;
    return r._search.includes(q);
  });

  document.getElementById('count-badge').textContent = `${filtered.length}`;
  const grid = document.getElementById('grid');
  const empty = document.getElementById('empty');

  if (!filtered.length) {
    grid.innerHTML = '';
    empty.style.display = 'block';
    return;
  }
  empty.style.display = 'none';

  grid.innerHTML = filtered.map(r => `
    <article class="pin" onclick="openRecipe('${r.slug}')">
      <div class="pin-img-wrap">
        <img src="${r.thumb}" width="${r.w}" height="${r.h}" alt="${esc(r.titel)}" loading="lazy" decoding="async" />
        ${r.kategorie === 'Zum Ausprobieren' ? '<span class="pin-tag-badge">Zum Ausprobieren</span>' : ''}
      </div>
      <h2 class="pin-title">${esc(r.titel)}</h2>
    </article>
  `).join('');
}

/* ===== RECIPE MODAL + CATEGORY MOVING ===== */
function openRecipe(slug, pushHash = true) {
  const r = allRecipes.find(x => x.slug === slug);
  if (!r) return;
  activeRecipe = r;
  isEditingIngredients = false;
  ingDraft = [];
  const m = String(r.portionen || '4').match(/\d+/);
  baseServings = m ? Math.max(1, parseInt(m[0], 10)) : 4;
  currentScale = 1;

  document.getElementById('share-btn').textContent = 'Link teilen';
  const catSel = document.getElementById('m-cat-select');
  const catList = STANDARD_CATEGORIES.includes(r.kategorie)
    ? STANDARD_CATEGORIES
    : [r.kategorie, ...STANDARD_CATEGORIES];
  catSel.innerHTML = catList.map(c => `<option value="${esc(c)}"${c === r.kategorie ? ' selected' : ''}>${esc(c)}</option>`).join('');

  const promoteBtn = document.getElementById('m-promote-btn');
  promoteBtn.style.display = r.kategorie === 'Zum Ausprobieren' ? 'inline-flex' : 'none';

  const recipePageUrl = `${SITE_BASE}/r/${encodeURIComponent(r.slug)}.html`;
  document.getElementById('m-bring-link').href = `https://api.getbring.com/rest/bringrecipes/deeplink?url=${encodeURIComponent(recipePageUrl)}&source=web`;

  drawModal();
  const bd = document.getElementById('backdrop');
  bd.classList.add('open');
  bd.scrollTop = 0;
  document.body.style.overflow = 'hidden';
  if (pushHash && location.hash !== '#' + slug) {
    history.pushState(null, '', '#' + slug);
  }
}

function closeModal(popHash = true) {
  document.getElementById('backdrop').classList.remove('open');
  document.body.style.overflow = '';
  if (popHash && location.hash) {
    history.pushState(null, '', location.pathname + location.search);
  }
}

async function moveActiveRecipeCategory(newCat) {
  if (!activeRecipe || !newCat || activeRecipe.kategorie === newCat) return;
  const slug = activeRecipe.slug;
  activeRecipe.kategorie = newCat;
  activeRecipe._search = buildSearchString(activeRecipe);
  catOverrides[slug] = newCat;
  saveJSON('rezepte_cat_overrides', catOverrides);

  document.getElementById('m-cat-select').value = newCat;
  document.getElementById('m-promote-btn').style.display = newCat === 'Zum Ausprobieren' ? 'inline-flex' : 'none';
  drawModal();
  renderTabs();
  renderGrid();

  const token = getGhToken();
  if (!token) {
    showToast(`Verschoben nach „${newCat}“ (lokal – für alle Geräte Sync in ⚙ aktivieren)`, 3200);
    return;
  }

  showToast(`Speichere „${newCat}“ auf GitHub…`, 2200);
  try {
    await commitCategoryChangeToGitHub(token, slug, newCat);
    showToast(`In „${newCat}“ verschoben & auf GitHub gespeichert ✓`, 2800);
  } catch (err) {
    console.error('GitHub category sync failed:', err);
    showToast(`Lokal verschoben – GitHub-Sync fehlgeschlagen (${err.message})`, 4000);
  }
}

function utf8ToBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  bytes.forEach(b => { bin += String.fromCharCode(b); });
  return btoa(bin);
}

function base64ToUtf8(b64) {
  const bin = atob(b64.replace(/\n/g, ''));
  const bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

async function ghApi(path, token, opts = {}) {
  const res = await fetch(`https://api.github.com${path}`, {
    ...opts,
    headers: {
      'Accept': 'application/vnd.github+json',
      'Authorization': `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      ...(opts.headers || {}),
    },
  });
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const data = await res.json();
      if (data && data.message) msg = data.message;
    } catch {}
    throw new Error(msg);
  }
  return res.status === 204 ? null : res.json();
}

async function commitCategoryChangeToGitHub(token, slug, newCat) {
  const mdPath = `/repos/${GITHUB_OWNER}/${REZEPTE_REPO}/contents/rezepte/${encodeURIComponent(slug)}.md`;
  const mdFile = await ghApi(mdPath, token);
  const mdText = base64ToUtf8(mdFile.content);
  const updatedMd = mdText.replace(/^kategorie:\s*.*$/m, `kategorie: "${newCat}"`);
  if (updatedMd !== mdText) {
    await ghApi(mdPath, token, {
      method: 'PUT',
      body: JSON.stringify({
        message: `Kategorie geändert: ${slug} → ${newCat}`,
        content: utf8ToBase64(updatedMd),
        sha: mdFile.sha,
      }),
    });
  }

  const jsonPath = `/repos/${GITHUB_OWNER}/${REZEPTE_REPO}/contents/data/recipes.json`;
  const jsonFile = await ghApi(jsonPath, token);
  const list = JSON.parse(base64ToUtf8(jsonFile.content));
  let changed = false;
  for (const item of list) {
    if (item.slug === slug && item.kategorie !== newCat) {
      item.kategorie = newCat;
      changed = true;
    }
  }
  if (changed) {
    await ghApi(jsonPath, token, {
      method: 'PUT',
      body: JSON.stringify({
        message: `recipes.json aktualisiert: ${slug} → ${newCat}`,
        content: utf8ToBase64(JSON.stringify(list)),
        sha: jsonFile.sha,
      }),
    });
  }
}

/* ===== INLINE INGREDIENT EDITOR + MARKDOWN (.md) SYNC ===== */
function hashZutaten(arr) {
  return JSON.stringify(arr || []);
}

function stripIngMarkdown(line) {
  const s = String(line || '').trim();
  if (s.startsWith('### ')) return s;
  return s.replace(/\*\*(.+?)\*\*/g, '$1');
}

function formatIngForMarkdown(raw) {
  let s = String(raw || '').trim();
  if (!s) return '';
  if (s.startsWith('### ')) return s;
  s = s.replace(/^[-*•]\s+/, '').trim();
  if (!s) return '';
  if (s.includes('**')) return s;

  // Auto-bold leading quantity (+ optional cooking unit) so .md stays consistent & scalable
  const m = s.match(/^([0-9]+(?:[.,/][0-9]+)?(?:\s?[–-]\s?[0-9]+(?:[.,/][0-9]+)?)?(?:\s*(?:kg|g|gr|mg|l|ml|dl|EL|TL|Prise[n]?|Bund|Päckchen|Pck\.?|Dose[n]?|Glas|Gläser|Becher|Stück|Stk\.?|Zehe[n]?|Scheibe[n]?|Tasse[n]?|Handvoll|Zweig[e]?|Blatt|Blätter|Packung(?:en)?))?)\s+(.+)$/i);
  if (m) {
    return `**${m[1].trim()}** ${m[2].trim()}`;
  }
  return s;
}

function replaceMarkdownIngredientsSection(mdText, newZutaten) {
  const eol = mdText.includes('\r\n') ? '\r\n' : '\n';
  const lines = mdText.split(/\r?\n/);
  const startIdx = lines.findIndex(l => /^##\s+Zutaten\s*$/i.test(l.trim()));
  const formatted = (newZutaten || []).map(z => z.startsWith('### ') ? z : `- ${z}`);

  if (startIdx === -1) {
    return mdText.trimEnd() + eol + eol + '## Zutaten' + eol + eol + formatted.join(eol) + eol;
  }

  let endIdx = lines.length;
  for (let i = startIdx + 1; i < lines.length; i++) {
    if (/^##\s+/.test(lines[i])) {
      endIdx = i;
      break;
    }
  }

  // Preserve an optional horizontal rule `---` right before the next ## heading
  let separatorLines = [];
  let scan = endIdx - 1;
  while (scan > startIdx && lines[scan].trim() === '') scan--;
  if (scan > startIdx && lines[scan].trim() === '---') {
    separatorLines = ['', '---', ''];
  } else {
    separatorLines = [''];
  }

  const replacement = ['## Zutaten', '', ...formatted, ...separatorLines];
  const merged = [...lines.slice(0, startIdx), ...replacement, ...lines.slice(endIdx)];
  return merged.join(eol);
}

async function commitIngredientsChangeToGitHub(token, slug, newZutaten) {
  const mdPath = `/repos/${GITHUB_OWNER}/${REZEPTE_REPO}/contents/rezepte/${encodeURIComponent(slug)}.md`;
  const mdFile = await ghApi(mdPath, token);
  const mdText = base64ToUtf8(mdFile.content);
  const updatedMd = replaceMarkdownIngredientsSection(mdText, newZutaten);
  if (updatedMd !== mdText) {
    await ghApi(mdPath, token, {
      method: 'PUT',
      body: JSON.stringify({
        message: `Zutaten bearbeitet: ${slug}`,
        content: utf8ToBase64(updatedMd),
        sha: mdFile.sha,
      }),
    });
  }

  const jsonPath = `/repos/${GITHUB_OWNER}/${REZEPTE_REPO}/contents/data/recipes.json`;
  const jsonFile = await ghApi(jsonPath, token);
  const list = JSON.parse(base64ToUtf8(jsonFile.content));
  let changed = false;
  for (const item of list) {
    if (item.slug === slug) {
      item.zutaten = newZutaten;
      changed = true;
    }
  }
  if (changed) {
    await ghApi(jsonPath, token, {
      method: 'PUT',
      body: JSON.stringify({
        message: `recipes.json aktualisiert: Zutaten ${slug}`,
        content: utf8ToBase64(JSON.stringify(list)),
        sha: jsonFile.sha,
      }),
    });
  }
}

function startEditIngredients() {
  if (!activeRecipe) return;
  isEditingIngredients = true;
  ingDraft = (activeRecipe.zutaten || []).map(stripIngMarkdown);
  drawModal();
  const firstInput = document.querySelector('.ing-edit-input');
  if (firstInput) firstInput.focus();
}

function cancelEditIngredients() {
  isEditingIngredients = false;
  ingDraft = [];
  drawModal();
}

function updateIngDraftItem(idx, value) {
  if (idx >= 0 && idx < ingDraft.length) {
    ingDraft[idx] = value;
  }
}

function deleteIngDraftItem(idx) {
  if (idx >= 0 && idx < ingDraft.length) {
    ingDraft.splice(idx, 1);
    drawModal();
  }
}

function addIngDraftItem() {
  const input = document.getElementById('ing-new-input');
  if (!input) return;
  const val = input.value.trim();
  if (!val) {
    input.focus();
    return;
  }
  ingDraft.push(val);
  drawModal();
  const nextInput = document.getElementById('ing-new-input');
  if (nextInput) nextInput.focus();
}

async function saveActiveRecipeIngredients() {
  if (!activeRecipe) return;
  // Also include anything currently typed in the "add new" field if the user clicked Speichern directly
  const pendingInput = document.getElementById('ing-new-input');
  if (pendingInput && pendingInput.value.trim()) {
    ingDraft.push(pendingInput.value.trim());
  }

  const newZutaten = ingDraft.map(formatIngForMarkdown).filter(Boolean);
  if (!newZutaten.length) {
    showToast('Mindestens eine Zutat behalten', 2400);
    return;
  }

  const slug = activeRecipe.slug;
  const baseHash = activeRecipe._serverIngHash || hashZutaten(activeRecipe.zutaten);
  activeRecipe.zutaten = newZutaten;
  activeRecipe._search = buildSearchString(activeRecipe);
  ingOverrides[slug] = { baseHash, zutaten: newZutaten };
  saveJSON('rezepte_ing_overrides', ingOverrides);

  isEditingIngredients = false;
  ingDraft = [];
  drawModal();
  updateNavBadges();
  if (activeView === 'einkaufsliste') renderShoppingList();

  const token = getGhToken();
  if (!token) {
    showToast('Zutaten lokal gespeichert – für .md-Sync Token in ⚙ aktivieren', 3400);
    return;
  }

  showToast('Speichere Zutaten in .md & auf GitHub…', 2200);
  try {
    await commitIngredientsChangeToGitHub(token, slug, newZutaten);
    showToast('Zutaten in .md & auf GitHub gespeichert ✓', 3000);
  } catch (err) {
    console.error('GitHub ingredients sync failed:', err);
    showToast(`Lokal gespeichert – GitHub-Sync fehlgeschlagen (${err.message})`, 4200);
  }
}

function changePortions(delta) {
  const next = Math.max(1, Math.min(24, Math.round(baseServings * currentScale) + delta));
  currentScale = next / baseServings;
  drawModal();
}

function copyRecipeLink(btn) {
  navigator.clipboard?.writeText(location.href);
  btn.textContent = 'Kopiert ✓';
  setTimeout(() => { btn.textContent = 'Link teilen'; }, 1600);
}

function drawModal() {
  const r = activeRecipe;
  const shownPortions = Math.round(baseServings * currentScale);

  const metaParts = [];
  if (r.prep) metaParts.push(`Vorbereitung ${r.prep} Min.`);
  if (r.cook) metaParts.push(`Kochzeit ${r.cook} Min.`);
  if (r.total && !r.prep && !r.cook) metaParts.push(`Gesamtzeit ${r.total} Min.`);
  if (r.kcal) metaParts.push(`${r.kcal} kcal / Portion`);

  let ingSectionHtml = '';
  if (isEditingIngredients) {
    const rowsHtml = ingDraft.map((line, i) => {
      const isSub = line.trim().startsWith('### ');
      return `
        <div class="ing-edit-row${isSub ? ' is-subhead' : ''}">
          <input
            type="text"
            class="ing-edit-input"
            value="${esc(line)}"
            oninput="updateIngDraftItem(${i}, this.value)"
            aria-label="Zutat ${i + 1}"
          />
          <button type="button" class="ing-del-btn" onclick="deleteIngDraftItem(${i})" title="Zutat löschen" aria-label="Zutat löschen">×</button>
        </div>
      `;
    }).join('');

    ingSectionHtml = `
      <div class="sec-head">
        <h2>Zutaten</h2>
        <span class="ing-edit-note" style="margin:0;">Basis: ${baseServings} Port.</span>
      </div>
      <div class="ing-edit-note">Einzeln bearbeiten, mit × löschen oder unten hinzufügen. Speichert direkt in der .md-Datei.</div>
      <div class="ing-edit-list">${rowsHtml}</div>
      <div class="ing-add-row">
        <input
          id="ing-new-input"
          type="text"
          class="ing-edit-input"
          placeholder="Neue Zutat (z. B. 200 g Sahne)…"
          onkeydown="if (event.key === 'Enter') { event.preventDefault(); addIngDraftItem(); }"
        />
        <button type="button" class="mono-btn sm" onclick="addIngDraftItem()">+ Hinzufügen</button>
      </div>
      <div class="ing-edit-actions">
        <button type="button" class="mono-btn sm" onclick="cancelEditIngredients()">Abbrechen</button>
        <button type="button" class="mono-btn sm primary" onclick="saveActiveRecipeIngredients()">Speichern</button>
      </div>
    `;
  } else {
    const ingHtml = (r.zutaten || []).map(z => {
      if (z.startsWith('### ')) return `<li class="subhead">${esc(z.slice(4))}</li>`;
      return `<li><label><input type="checkbox" onchange="this.closest('li').classList.toggle('done', this.checked)" /><span>${mdInline(scaleLine(z, currentScale))}</span></label></li>`;
    }).join('');

    ingSectionHtml = `
      <div class="sec-head">
        <h2>Zutaten</h2>
        <div class="sec-head-actions">
          <button type="button" class="ing-edit-btn" onclick="startEditIngredients()" title="Zutaten bearbeiten, löschen oder hinzufügen">Bearbeiten</button>
          <span class="scaler">
            <button onclick="changePortions(-1)" aria-label="Weniger">−</button>
            <span>${shownPortions} Port.</span>
            <button onclick="changePortions(1)" aria-label="Mehr">+</button>
          </span>
        </div>
      </div>
      <ul class="ing-list">${ingHtml}</ul>
    `;
  }

  let stepIdx = 0;
  const stepHtml = (r.schritte || []).map(s => {
    if (s.startsWith('### ')) { stepIdx = 0; return `<div class="subhead">${esc(s.slice(4))}</div>`; }
    stepIdx++;
    const numStr = String(stepIdx).padStart(2, '0');
    return `<li class="step-item" onclick="this.classList.toggle('done')"><span class="step-num">${numStr}</span><div class="step-text">${mdInline(s)}</div></li>`;
  }).join('');

  const nutrHtml = (r.naehrwerte && r.naehrwerte.length)
    ? `<div class="nutr-strip">${r.naehrwerte.map(n => `<div class="nutr-item"><span class="nutr-val">${esc(n.value)}</span><span class="nutr-lbl">${esc(n.label)}</span></div>`).join('')}</div>`
    : '';

  const tipsHtml = (r.tipps && r.tipps.length)
    ? `<div class="tips">${r.tipps.map(t => `<div>${mdInline(t)}</div>`).join('')}</div>`
    : '';

  document.getElementById('m-body').innerHTML = `
    <header class="article-header">
      <div class="kicker">${esc(r.kategorie)}</div>
      <h1 class="article-title">${esc(r.titel)}</h1>
      ${r.intro ? `<p class="article-subtitle">${esc(r.intro)}</p>` : ''}
      ${metaParts.length ? `<div class="article-meta">${metaParts.map(p => `<span>${esc(p)}</span>`).join('<span>·</span>')}</div>` : ''}
    </header>

    <img class="article-hero" src="${r.img}" alt="${esc(r.titel)}" />

    <div class="cook-grid">
      <section>${ingSectionHtml}</section>

      <section>
        <div class="sec-head"><h2>Zubereitung</h2></div>
        <ol class="step-list">${stepHtml}</ol>
      </section>
    </div>

    ${nutrHtml}
    ${tipsHtml}

    <footer class="article-footer">
      <div>${r.quelle ? `<a href="${esc(r.quelle)}" target="_blank" rel="noopener">Originalquelle öffnen ↗</a>` : ''}</div>
      <span>${esc(r.plattform || '')}</span>
    </footer>
  `;
}

/* ===== VIEW 2: INTERACTIVE WOCHENPLAN (Mo–Fr 1+1 · Sa/So 3+2) ===== */
function makeDefaultSlots(day) {
  if (!day.weekend) {
    // Mo–Fr: 1 Hauptgericht + 1 Salat / Dessert
    return [
      { id: uid(), label: 'Hauptgericht', type: 'main', slug: null, customText: null, customShop: null },
      { id: uid(), label: 'Salat / Dessert', type: 'side', slug: null, customText: null, customShop: null },
    ];
  }
  // Sa & So: 3 Mahlzeiten + 2 Salat / Dessert
  return [
    { id: uid(), label: 'Frühstück', type: 'breakfast', slug: null, customText: null, customShop: null },
    { id: uid(), label: 'Mittagessen', type: 'main', slug: null, customText: null, customShop: null },
    { id: uid(), label: 'Abendessen', type: 'main', slug: null, customText: null, customShop: null },
    { id: uid(), label: 'Salat / Dessert 1', type: 'side', slug: null, customText: null, customShop: null },
    { id: uid(), label: 'Salat / Dessert 2', type: 'side', slug: null, customText: null, customShop: null },
  ];
}

function createEmptyPlan() {
  const days = {};
  DAYS.forEach(d => { days[d.key] = makeDefaultSlots(d); });
  return { days };
}

function ensureWeekPlan() {
  if (!weekPlan || !weekPlan.days) {
    weekPlan = createEmptyPlan();
    saveWeekPlan();
  }
}

function saveWeekPlan() {
  saveJSON('rezepte_wochenplan_v2', weekPlan);
  if (shopState && shopState.cleared) {
    shopState.cleared = false;
    saveJSON('rezepte_shop_state_v1', shopState);
  }
  updateNavBadges();
}

function shuffled(arr) {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function autoFillPlan(replaceAll = false) {
  ensureWeekPlan();
  const mains = allRecipes.filter(r => r.kategorie === 'Hauptspeise');
  const quickMains = mains.filter(r => (r.total || 45) <= 65);
  const salads = allRecipes.filter(r => r.kategorie === 'Salat');
  const desserts = allRecipes.filter(r => r.kategorie === 'Dessert' || r.kategorie === 'Kuchen & Gebäck');
  const breakfasts = allRecipes.filter(r => r.kategorie === 'Frühstück');

  const usedSlugs = new Set();
  if (!replaceAll) {
    DAYS.forEach(d => {
      (weekPlan.days[d.key] || []).forEach(s => { if (s.slug) usedSlugs.add(s.slug); });
    });
  }

  function pickOne(pool, forbidRe = null) {
    const candidates = shuffled(pool).filter(r => {
      if (usedSlugs.has(r.slug)) return false;
      if (forbidRe && forbidRe.test(r.titel)) return false;
      return true;
    });
    const pick = candidates[0] || shuffled(pool).find(r => !forbidRe || !forbidRe.test(r.titel)) || shuffled(pool)[0] || null;
    if (pick) usedSlugs.add(pick.slug);
    return pick;
  }

  // Pick 3 weekdays for automatic salads so the week stays balanced
  const weekdaySaladKeys = shuffled(['mo', 'di', 'mi', 'do', 'fr']).slice(0, 3);

  DAYS.forEach(d => {
    const slots = weekPlan.days[d.key] || [];
    let dayMainTitle = '';
    let sideIdx = 0;

    slots.forEach(slot => {
      if (!replaceAll && (slot.slug || slot.customText)) {
        if (slot.slug) {
          const r = allRecipes.find(x => x.slug === slot.slug);
          if (r) dayMainTitle += ' ' + r.titel;
        }
        if (slot.type === 'side') sideIdx++;
        return;
      }
      if (replaceAll && slot.customText && slot.type === 'breakfast') return;

      if (slot.type === 'main') {
        const pool = (!d.weekend && quickMains.length >= 5) ? quickMains : mains;
        const chosen = pickOne(pool);
        if (chosen) {
          slot.slug = chosen.slug;
          slot.customText = null;
          slot.customShop = null;
          dayMainTitle += ' ' + chosen.titel;
        }
      } else if (slot.type === 'side') {
        sideIdx++;
        if (replaceAll) { slot.slug = null; slot.customText = null; slot.customShop = null; }
        const hasPotato = /kartoffel|erdäpfel|rösti/i.test(dayMainTitle);
        if (!d.weekend) {
          if (weekdaySaladKeys.includes(d.key) && !/salat/i.test(dayMainTitle)) {
            const chosen = pickOne(salads, hasPotato ? /kartoffel|erdäpfel/i : null);
            if (chosen) slot.slug = chosen.slug;
          }
        } else {
          // Weekend: Side 1 -> Salat, Side 2 -> Dessert / Kuchen
          const chosen = sideIdx === 1
            ? pickOne(salads, hasPotato ? /kartoffel|erdäpfel/i : null)
            : pickOne(desserts);
          if (chosen) slot.slug = chosen.slug;
        }
      } else if (slot.type === 'breakfast') {
        if (breakfasts.length) {
          const chosen = pickOne(breakfasts);
          if (chosen) {
            slot.slug = chosen.slug;
            slot.customText = null;
            slot.customShop = null;
          }
        }
      }
    });
  });

  saveWeekPlan();
  renderWeekPlan();
  showToast(replaceAll ? 'Wochenplan neu ausgelost ✓' : 'Freie Felder automatisch gefüllt ✓');
}

function clearPlan() {
  weekPlan = createEmptyPlan();
  saveWeekPlan();
  renderWeekPlan();
  showToast('Wochenplan geleert');
}

function addExtraSlot(dayKey) {
  ensureWeekPlan();
  const newSlot = { id: uid(), label: 'Extra / Platzhalter', type: 'extra', slug: null, customText: null, customShop: null, extra: true };
  weekPlan.days[dayKey].push(newSlot);
  saveWeekPlan();
  renderWeekPlan();
  openPicker(dayKey, newSlot.id);
}

function clearOrRemoveSlot(event, dayKey, slotId) {
  event.stopPropagation();
  const slots = weekPlan.days[dayKey] || [];
  const idx = slots.findIndex(s => s.id === slotId);
  if (idx === -1) return;
  const slot = slots[idx];
  if (slot.extra) {
    slots.splice(idx, 1);
  } else {
    slot.slug = null;
    slot.customText = null;
    slot.customShop = null;
  }
  saveWeekPlan();
  renderWeekPlan();
}

function openSlotRecipe(event, slug) {
  event.stopPropagation();
  openRecipe(slug);
}

function renderWeekPlan() {
  ensureWeekPlan();
  const container = document.getElementById('week-grid');
  container.innerHTML = DAYS.map(d => {
    const slots = weekPlan.days[d.key] || [];
    const slotsHtml = slots.map(slot => {
      const rec = slot.slug ? allRecipes.find(x => x.slug === slot.slug) : null;
      if (rec) {
        return `
          <div class="meal-slot" onclick="openPicker('${d.key}','${slot.id}')" title="Klicken zum Tauschen">
            <img class="slot-thumb" src="${rec.thumb}" alt="${esc(rec.titel)}" loading="lazy" />
            <div class="slot-info">
              <span class="slot-label">${esc(slot.label)}</span>
              <span class="slot-title">${esc(rec.titel)}</span>
            </div>
            <div class="slot-actions">
              <button class="slot-act-btn" onclick="openSlotRecipe(event,'${rec.slug}')" title="Rezept öffnen" aria-label="Rezept öffnen">↗</button>
              <button class="slot-act-btn" onclick="clearOrRemoveSlot(event,'${d.key}','${slot.id}')" title="Entfernen" aria-label="Entfernen">×</button>
            </div>
          </div>
        `;
      }
      if (slot.customText) {
        return `
          <div class="meal-slot" onclick="openPicker('${d.key}','${slot.id}')" title="Klicken zum Bearbeiten">
            <div class="slot-info">
              <span class="slot-label">${esc(slot.label)} · Eigenes</span>
              <span class="slot-title">${esc(slot.customText)}</span>
              ${slot.customShop ? `<span class="slot-custom-note">Einkauf: ${esc(slot.customShop)}</span>` : ''}
            </div>
            <div class="slot-actions">
              <button class="slot-act-btn" onclick="clearOrRemoveSlot(event,'${d.key}','${slot.id}')" title="Entfernen" aria-label="Entfernen">×</button>
            </div>
          </div>
        `;
      }
      const placeholder = slot.type === 'breakfast'
        ? '+ Frühstück / Freitext (z. B. Eier)'
        : slot.type === 'side'
          ? '+ Salat oder Dessert wählen'
          : '+ Gericht wählen oder eintippen';
      return `
        <div class="meal-slot empty-slot" onclick="openPicker('${d.key}','${slot.id}')">
          <div class="slot-info">
            <span class="slot-label">${esc(slot.label)}</span>
            <span class="slot-placeholder">${placeholder}</span>
          </div>
          ${slot.extra ? `<button class="slot-act-btn" onclick="clearOrRemoveSlot(event,'${d.key}','${slot.id}')" title="Platzhalter entfernen">×</button>` : ''}
        </div>
      `;
    }).join('');

    return `
      <div class="day-card${d.weekend ? ' weekend' : ''}">
        <div class="day-head">
          <span class="day-name">${d.name}</span>
          <span class="day-sub">${d.weekend ? '3 + 2' : '1 + 1'}</span>
        </div>
        <div class="slot-list">${slotsHtml}</div>
        <button class="add-slot-btn" onclick="addExtraSlot('${d.key}')">+ Platzhalter hinzufügen</button>
      </div>
    `;
  }).join('');
}

/* ===== MEAL PICKER MODAL ===== */
function openPicker(dayKey, slotId) {
  const day = DAYS.find(d => d.key === dayKey);
  const slot = (weekPlan.days[dayKey] || []).find(s => s.id === slotId);
  if (!day || !slot) return;

  pickerTarget = { dayKey, slotId };
  document.getElementById('picker-title').textContent = `${day.name} · ${slot.label}`;
  document.getElementById('picker-search').value = '';
  document.getElementById('picker-custom-title').value = slot.customText || '';
  document.getElementById('picker-custom-shop').value = slot.customShop || '';

  if (slot.type === 'side') pickerCat = 'Salat & Dessert';
  else if (slot.type === 'main') pickerCat = 'Hauptspeise';
  else pickerCat = 'Alle';

  switchPickerTab(slot.customText ? 'text' : 'recipe');
  renderPickerCats();
  renderPickerList();

  const bd = document.getElementById('picker-backdrop');
  bd.classList.add('open');
  bd.scrollTop = 0;
  document.body.style.overflow = 'hidden';
  if (slot.customText) {
    setTimeout(() => document.getElementById('picker-custom-title').focus(), 40);
  } else {
    setTimeout(() => document.getElementById('picker-search').focus(), 40);
  }
}

function closePicker() {
  document.getElementById('picker-backdrop').classList.remove('open');
  document.body.style.overflow = '';
  pickerTarget = null;
}

function switchPickerTab(tab) {
  document.getElementById('ptab-recipe').classList.toggle('active', tab === 'recipe');
  document.getElementById('ptab-text').classList.toggle('active', tab === 'text');
  document.getElementById('picker-pane-recipe').style.display = tab === 'recipe' ? 'flex' : 'none';
  document.getElementById('picker-pane-text').style.display = tab === 'text' ? 'flex' : 'none';
  if (tab === 'text') setTimeout(() => document.getElementById('picker-custom-title').focus(), 30);
}

function renderPickerCats() {
  const counts = {};
  allRecipes.forEach(r => { counts[r.kategorie] = (counts[r.kategorie] || 0) + 1; });
  const cats = ['Alle', 'Salat & Dessert', ...Object.keys(counts).sort((a, b) => counts[b] - counts[a])];
  document.getElementById('picker-cats').innerHTML = cats.map(c =>
    `<button type="button" class="chip${c === pickerCat ? ' active' : ''}" onclick="setPickerCat('${c.replace(/'/g, "\\'")}')">${esc(c)}</button>`
  ).join('');
}

function setPickerCat(cat) {
  pickerCat = cat;
  renderPickerCats();
  renderPickerList();
}

function matchesPickerCat(r, cat) {
  if (cat === 'Alle') return true;
  if (cat === 'Salat & Dessert') return r.kategorie === 'Salat' || r.kategorie === 'Dessert' || r.kategorie === 'Kuchen & Gebäck';
  return r.kategorie === cat;
}

function renderPickerList() {
  const q = (document.getElementById('picker-search').value || '').trim().toLowerCase();
  const list = allRecipes.filter(r => {
    if (!q && !matchesPickerCat(r, pickerCat)) return false;
    if (!q) return true;
    return r._search.includes(q);
  });

  const el = document.getElementById('picker-list');
  if (!list.length) {
    el.innerHTML = '<div style="padding:24px;text-align:center;color:var(--muted);font-size:13px;">Kein Rezept gefunden – nutze „Freitext eingeben“ für eigene Gerichte.</div>';
    return;
  }
  el.innerHTML = list.map(r => `
    <div class="picker-item" onclick="selectRecipeForSlot('${r.slug}')">
      <img src="${r.thumb}" alt="${esc(r.titel)}" loading="lazy" />
      <div style="min-width:0;">
        <div class="picker-item-title">${esc(r.titel)}</div>
        <div class="picker-item-meta">${esc(r.kategorie)}${r.total ? ` · ${r.total} Min.` : ''}</div>
      </div>
    </div>
  `).join('');
}

function selectRecipeForSlot(slug) {
  if (!pickerTarget) return;
  const slot = (weekPlan.days[pickerTarget.dayKey] || []).find(s => s.id === pickerTarget.slotId);
  if (!slot) return;
  slot.slug = slug;
  slot.customText = null;
  slot.customShop = null;
  saveWeekPlan();
  renderWeekPlan();
  closePicker();
}

function pickRandomForCurrentSlot() {
  if (!pickerTarget) return;
  const pool = allRecipes.filter(r => matchesPickerCat(r, pickerCat));
  if (!pool.length) return;
  const chosen = pool[Math.floor(Math.random() * pool.length)];
  selectRecipeForSlot(chosen.slug);
}

function saveCustomSlotText(e) {
  e.preventDefault();
  if (!pickerTarget) return;
  const title = (document.getElementById('picker-custom-title').value || '').trim();
  const shop = (document.getElementById('picker-custom-shop').value || '').trim();
  if (!title) return;
  const slot = (weekPlan.days[pickerTarget.dayKey] || []).find(s => s.id === pickerTarget.slotId);
  if (!slot) return;
  slot.slug = null;
  slot.customText = title;
  slot.customShop = shop || null;
  saveWeekPlan();
  renderWeekPlan();
  closePicker();
}

/* ===== VIEW 3: PACK-COUNT EINKAUFSLISTE & BRING! EXPORT ===== */
// [regex, displayName, aisle, packSizeInBaseUnit, baseUnit ('g'|'ml'|'stk')]
const ING_RULES = [
  // Fleisch & Fisch
  [/hähnchenbrust|hühnerbrust|hähnchenfilet|hühnerfilet/i, 'Hähnchenbrust', 'Fleisch & Fisch', 500, 'g'],
  [/hähnchenschenkel|hühneroberkeulen|hähnchenoberschenkel/i, 'Hähnchenschenkel', 'Fleisch & Fisch', 600, 'g'],
  [/hähnchenfleisch|hühnerfleisch/i, 'Hühnerfleisch', 'Fleisch & Fisch', 500, 'g'],
  [/putenfilet|putenmedaillons/i, 'Putenfilet', 'Fleisch & Fisch', 500, 'g'],
  [/rinderfilet/i, 'Rinderfilet', 'Fleisch & Fisch', 400, 'g'],
  [/flanksteak|hüftsteak|rindersteak|rumpsteak|ribeye/i, 'Rindersteak', 'Fleisch & Fisch', 400, 'g'],
  [/rindfleisch|rinderbraten/i, 'Rindfleisch', 'Fleisch & Fisch', 500, 'g'],
  [/kalbfleisch|kalbsfleisch/i, 'Kalbfleisch', 'Fleisch & Fisch', 500, 'g'],
  [/rinderhack|rinderfaschiert|gemischtes faschiertes|rinder-, puten/i, 'Rinderfaschiertes', 'Fleisch & Fisch', 500, 'g'],
  [/rauchfleisch|suho meso|putenbacon/i, 'Putenbacon / Rauchfleisch', 'Fleisch & Fisch', 150, 'g'],
  [/geflügel- oder rinderwurst|geflügelwurst|\bwurst\b|würstchen/i, 'Geflügel- / Rinderwurst', 'Fleisch & Fisch', 250, 'g'],
  [/lachsfilet/i, 'Lachsfilet', 'Fleisch & Fisch', 250, 'g'],
  [/thunfisch/i, 'Thunfisch (Dose)', 'Fleisch & Fisch', 150, 'g'],
  [/sardellen/i, 'Sardellenfilets', 'Fleisch & Fisch', 50, 'g'],

  // Obst & Gemüse
  [/kartoffel|erdäpfel/i, 'Kartoffeln', 'Obst & Gemüse', 1000, 'g'],
  [/frühlingszwiebel|jungzwiebel/i, 'Frühlingszwiebeln', 'Obst & Gemüse', 1, 'bund'],
  [/schalotte/i, 'Schalotten', 'Obst & Gemüse', 1, 'stk'],
  [/rote zwiebel/i, 'Rote Zwiebeln', 'Obst & Gemüse', 1, 'stk'],
  [/zwiebel/i, 'Zwiebeln', 'Obst & Gemüse', 1, 'stk'],
  [/knoblauch/i, 'Knoblauch', 'Obst & Gemüse', 8, 'stk'], // ~8 Zehen = 1 Knolle
  [/frischer ingwer|ingwer(?!.*gemahlen)/i, 'Frischer Ingwer', 'Obst & Gemüse', 100, 'g'],
  [/karotte|möhre/i, 'Karotten', 'Obst & Gemüse', 500, 'g'],
  [/kirschtomate|cherrytomate/i, 'Kirschtomaten', 'Obst & Gemüse', 250, 'g'],
  [/tomatenmark/i, 'Tomatenmark', 'Vorrat & Gewürze', 200, 'g'],
  [/stückige tomaten|tomatenstücke/i, 'Stückige Tomaten', 'Vorrat & Gewürze', 400, 'g'],
  [/passierte tomaten|marinara|tomatensauce|ajvar/i, 'Passierte Tomaten', 'Vorrat & Gewürze', 500, 'g'],
  [/tomate/i, 'Tomaten', 'Obst & Gemüse', 500, 'g'],
  [/salatgurke|(?<!gewürz)gurke(?!n|wasser)/i, 'Salatgurke', 'Obst & Gemüse', 1, 'stk'],
  [/zucchini/i, 'Zucchini', 'Obst & Gemüse', 1, 'stk'],
  [/weißer spargel/i, 'Weißer Spargel', 'Obst & Gemüse', 500, 'g'],
  [/grüner spargel/i, 'Grüner Spargel', 'Obst & Gemüse', 400, 'g'],
  [/champignon/i, 'Champignons', 'Obst & Gemüse', 250, 'g'],
  [/austernpilz/i, 'Austernpilze', 'Obst & Gemüse', 250, 'g'],
  [/steinpilz/i, 'Steinpilze (getrocknet)', 'Obst & Gemüse', 50, 'g'],
  [/brokkoli/i, 'Brokkoli', 'Obst & Gemüse', 1, 'stk'],
  [/spitzkohl/i, 'Spitzkohl', 'Obst & Gemüse', 1, 'stk'],
  [/spinat/i, 'Spinat', 'Obst & Gemüse', 250, 'g'],
  [/staudensellerie|knollensellerie|sellerie/i, 'Sellerie', 'Obst & Gemüse', 1, 'stk'],
  [/rote paprika/i, 'Rote Paprika', 'Obst & Gemüse', 1, 'stk'],
  [/grüne paprika/i, 'Grüne Paprika', 'Obst & Gemüse', 1, 'stk'],
  [/gelbe paprika/i, 'Gelbe Paprika', 'Obst & Gemüse', 1, 'stk'],
  [/paprikaschote|paprika(?!pulver)/i, 'Paprika', 'Obst & Gemüse', 1, 'stk'],
  [/chilischote|rote chili/i, 'Chilischote', 'Obst & Gemüse', 1, 'stk'],
  [/erbsen/i, 'Erbsen (TK)', 'Obst & Gemüse', 450, 'g'],
  [/suppengrün/i, 'Suppengrün', 'Obst & Gemüse', 1, 'stk'],
  [/pflücksalat|grüner salat/i, 'Grüner Salat', 'Obst & Gemüse', 150, 'g'],
  [/sprossen/i, 'Sprossen', 'Obst & Gemüse', 100, 'g'],
  [/petersilie/i, 'Petersilie', 'Obst & Gemüse', 1, 'bund'],
  [/frischer koriander|koriandergrün|koriander.*gehackt/i, 'Frischer Koriander', 'Obst & Gemüse', 1, 'bund'],
  [/schnittlauch/i, 'Schnittlauch', 'Obst & Gemüse', 1, 'bund'],
  [/getrocknet.*basilikum|basilikum.*getrocknet/i, 'Basilikum (getrocknet)', 'Vorrat & Gewürze', 50, 'g'],
  [/basilikum/i, 'Basilikum', 'Obst & Gemüse', 1, 'bund'],
  [/bärlauch/i, 'Bärlauch / Frühlingszwiebeln', 'Obst & Gemüse', 1, 'bund'],
  [/zitrone(?!nsaft|nschale)/i, 'Zitronen', 'Obst & Gemüse', 1, 'stk'],
  [/limette/i, 'Limetten', 'Obst & Gemüse', 1, 'stk'],
  [/meerrettich|kren/i, 'Meerrettich', 'Obst & Gemüse', 100, 'g'],

  // Kühlregal & Eier
  [/\bei\b|\beier\b|\beigelb\b/i, 'Eier', 'Kühlregal & Eier', 1, 'stk'],
  [/butterschmalz/i, 'Butterschmalz', 'Kühlregal & Eier', 250, 'g'],
  [/butter/i, 'Butter', 'Kühlregal & Eier', 250, 'g'],
  [/milch/i, 'Milch', 'Kühlregal & Eier', 1000, 'ml'],
  [/saure sahne|sauerrahm|schmand/i, 'Sauerrahm', 'Kühlregal & Eier', 200, 'g'],
  [/kochsahne|sahne|schlagobers/i, 'Sahne', 'Kühlregal & Eier', 250, 'ml'],
  [/crème fraîche|creme fraiche/i, 'Crème fraîche', 'Kühlregal & Eier', 200, 'g'],
  [/kajmak/i, 'Kajmak / Crème fraîche', 'Kühlregal & Eier', 200, 'g'],
  [/griechischer joghurt|joghurt/i, 'Joghurt', 'Kühlregal & Eier', 250, 'g'],
  [/frischkäse|kräuter-frischkäse/i, 'Frischkäse', 'Kühlregal & Eier', 200, 'g'],
  [/topfen|quark/i, 'Topfen / Quark', 'Kühlregal & Eier', 250, 'g'],
  [/feta/i, 'Feta', 'Kühlregal & Eier', 200, 'g'],
  [/mozzarella/i, 'Mozzarella', 'Kühlregal & Eier', 125, 'g'],
  [/parmesan/i, 'Parmesan', 'Kühlregal & Eier', 150, 'g'],
  [/cheddar|light käse|geriebener käse|lako topljiv|schmelzender.*käse|frischer käse|weißkäse|käse/i, 'Käse', 'Kühlregal & Eier', 200, 'g'],
  [/spätzle/i, 'Spätzle', 'Kühlregal & Eier', 500, 'g'],
  [/germ|frische hefe|\bhefe\b(?!.*trocken)/i, 'Frische Hefe', 'Kühlregal & Eier', 42, 'g'],

  // Vorrat & Gewürze
  [/weizenmehl|\bmehl\b/i, 'Mehl', 'Vorrat & Gewürze', 1000, 'g'],
  [/speisestärke|maisstärke|maizena|gussnel|soßenbinder/i, 'Speisestärke', 'Vorrat & Gewürze', 250, 'g'],
  [/polenta|maismehl|maisgrieß/i, 'Polenta / Maismehl', 'Vorrat & Gewürze', 500, 'g'],
  [/hartweizengrieß|weizengrieß|\bgrieß\b/i, 'Grieß', 'Vorrat & Gewürze', 500, 'g'],
  [/semmelbrösel/i, 'Semmelbrösel', 'Vorrat & Gewürze', 500, 'g'],
  [/semmeln/i, 'Semmeln', 'Vorrat & Gewürze', 1, 'stk'],
  [/backpulver/i, 'Backpulver', 'Vorrat & Gewürze', 1, 'stk'],
  [/basmatireis|basmati reis/i, 'Basmatireis', 'Vorrat & Gewürze', 500, 'g'],
  [/rundkornreis|\breis\b/i, 'Reis', 'Vorrat & Gewürze', 500, 'g'],
  [/spaghetti/i, 'Spaghetti', 'Vorrat & Gewürze', 500, 'g'],
  [/nudeln|pasta|tagliatelle/i, 'Nudeln', 'Vorrat & Gewürze', 500, 'g'],
  [/tortilla/i, 'Tortillas', 'Vorrat & Gewürze', 6, 'stk'],
  [/weiße bohnen|bohne/i, 'Bohnen', 'Vorrat & Gewürze', 400, 'g'],
  [/sauerkraut/i, 'Sauerkraut', 'Vorrat & Gewürze', 500, 'g'],
  [/gewürzgurke/i, 'Gewürzgurken', 'Vorrat & Gewürze', 1, 'glas'],
  [/kapern/i, 'Kapern', 'Vorrat & Gewürze', 1, 'glas'],
  [/oliven(?!öl)/i, 'Oliven', 'Vorrat & Gewürze', 150, 'g'],
  [/hühnerbrühe/i, 'Hühnerbrühe', 'Vorrat & Gewürze', 1000, 'ml'],
  [/rinderbrühe|rinderfond|rindsuppe/i, 'Rinderbrühe', 'Vorrat & Gewürze', 1000, 'ml'],
  [/gemüsebrühe|\bbrühe\b/i, 'Gemüsebrühe', 'Vorrat & Gewürze', 1000, 'ml'],
  [/olivenöl/i, 'Olivenöl', 'Vorrat & Gewürze', 500, 'ml'],
  [/sonnenblumenöl|pflanzenöl|speiseöl|öl(?:spray)?/i, 'Pflanzenöl', 'Vorrat & Gewürze', 500, 'ml'],
  [/apfelessig|weißweinessig|weinessig|balsamico|\bessig\b/i, 'Essig', 'Vorrat & Gewürze', 500, 'ml'],
  [/zitronensaft/i, 'Zitronensaft', 'Vorrat & Gewürze', 200, 'ml'],
  [/sojasoße|sojasauce/i, 'Sojasoße', 'Vorrat & Gewürze', 250, 'ml'],
  [/worcestershire/i, 'Worcestershiresauce', 'Vorrat & Gewürze', 150, 'ml'],
  [/tahini/i, 'Tahini', 'Vorrat & Gewürze', 250, 'g'],
  [/senf/i, 'Senf', 'Vorrat & Gewürze', 200, 'g'],
  [/mayonnaise/i, 'Mayonnaise', 'Vorrat & Gewürze', 250, 'g'],
  [/ketchup/i, 'Ketchup', 'Vorrat & Gewürze', 500, 'g'],
  [/honig/i, 'Honig', 'Vorrat & Gewürze', 250, 'g'],
  [/zucker/i, 'Zucker', 'Vorrat & Gewürze', 1000, 'g'],
  [/vegeta|gemüsewürze|universalgewürz|hühnergewürz/i, 'Vegeta / Gemüsewürze', 'Vorrat & Gewürze', 250, 'g'],
  [/paprikapulver|pul biber/i, 'Paprikapulver', 'Vorrat & Gewürze', 50, 'g'],
  [/currypulver/i, 'Currypulver', 'Vorrat & Gewürze', 50, 'g'],
  [/kreuzkümmel|cumin/i, 'Kreuzkümmel', 'Vorrat & Gewürze', 50, 'g'],
  [/kurkuma/i, 'Kurkuma', 'Vorrat & Gewürze', 50, 'g'],
  [/oregano/i, 'Oregano', 'Vorrat & Gewürze', 50, 'g'],
  [/thymian/i, 'Thymian', 'Vorrat & Gewürze', 50, 'g'],
  [/chiliflocken|cayenne/i, 'Chiliflocken', 'Vorrat & Gewürze', 50, 'g'],
  [/knoblauchpulver/i, 'Knoblauchpulver', 'Vorrat & Gewürze', 50, 'g'],
  [/italienische kräuter/i, 'Italienische Kräuter', 'Vorrat & Gewürze', 50, 'g'],
];

const SKIP_BASIS_RE = /^\s*(?:(?:frisch\s+(?:gemahlener|geschroteter)\s+)?(?:schwarzer\s+|weißer\s+)?pfeffer|salz|meersalz|wasser|kaltes wasser|warmes wasser|lauwarmes wasser|gurkenwasser)\b/i;
const FRAC_MAP = { '¼': 0.25, '½': 0.5, '¾': 0.75, '⅓': 0.333, '⅔': 0.667 };

function parseNum(s) {
  s = (s || '').trim().replace(/^ca\.?\s*/i, '');
  if (!s) return null;
  if (/[–-]/.test(s)) {
    const vals = s.split(/\s*[–-]\s*/).map(parseNum).filter(v => v !== null);
    return vals.length ? Math.max(...vals) : null;
  }
  const mm = s.match(/^(\d+)\s*([¼½¾⅓⅔])$/);
  if (mm) return parseFloat(mm[1]) + FRAC_MAP[mm[2]];
  if (FRAC_MAP[s]) return FRAC_MAP[s];
  const f = parseFloat(s.replace(',', '.'));
  return Number.isFinite(f) ? f : null;
}

function parseIngLine(raw) {
  if (!raw || raw.startsWith('### ')) return null;
  const clean = raw.replace(/\*\([^)]*\)\*/g, '').trim();
  const m = clean.match(/^\*\*(.+?)\*\*\s*(.+)$/);
  const qtyStr = m ? m[1].trim() : '';
  const rest = m ? m[2].trim() : clean;
  const restPlain = rest.replace(/\([^)]*\)/g, '').trim();

  if (SKIP_BASIS_RE.test(restPlain) || /^(?:salz\s*(?:und|&|,)\s*.*pfeffer|.*pfeffer\s*(?:und|&|,)\s*salz)/i.test(restPlain)) {
    return null;
  }

  let amt = null;
  let unit = '';
  if (qtyStr) {
    const um = qtyStr.match(/^((?:ca\.?\s*)?[0-9¼½¾⅓⅔]+(?:[.,][0-9]+)?(?:\s?[¼½¾⅓⅔])?(?:\s?[–-]\s?[0-9¼½¾⅓⅔]+(?:[.,][0-9]+)?)?)\s*(.*)$/i);
    if (um) {
      amt = parseNum(um[1]);
      unit = (um[2] || '').trim().toLowerCase().replace(/\.$/, '');
    }
  }

  if (unit === 'prise' || unit === 'prisen') return null;

  let matched = null;
  for (const rule of ING_RULES) {
    if (rule[0].test(restPlain)) { matched = rule; break; }
  }
  const name = matched ? matched[1] : restPlain.split(/[,(]/)[0].trim().replace(/^./, c => c.toUpperCase());
  if (!name || SKIP_BASIS_RE.test(name)) return null;
  const aisle = matched ? matched[2] : 'Vorrat & Gewürze';
  const packSize = matched ? matched[3] : 1;
  const baseUnit = matched ? matched[4] : 'stk';

  // Convert amt into baseUnit where possible
  let baseAmt = 0;
  if (amt !== null && amt > 0) {
    if (baseUnit === 'g') {
      if (unit === 'kg') baseAmt = amt * 1000;
      else if (unit === 'g' || unit === 'gr') baseAmt = amt;
      else if (unit === 'ml') baseAmt = amt;
      else if (unit === 'l' || unit === 'liter') baseAmt = amt * 1000;
      else if (unit === 'dl' || unit === 'dcl') baseAmt = amt * 100;
      else if (unit === 'el') baseAmt = amt * 15;
      else if (unit === 'tl') baseAmt = amt * 5;
      else if (unit === 'pck' || unit === 'päckchen' || unit === 'packung' || unit === 'dose' || unit === 'dosen') baseAmt = amt * packSize;
      else if (unit === '' || unit === 'stk' || unit === 'stück') baseAmt = amt * Math.min(packSize, 200);
      else baseAmt = amt * 15;
    } else if (baseUnit === 'ml') {
      if (unit === 'l' || unit === 'liter') baseAmt = amt * 1000;
      else if (unit === 'dl' || unit === 'dcl') baseAmt = amt * 100;
      else if (unit === 'ml' || unit === 'g') baseAmt = amt;
      else if (unit === 'el') baseAmt = amt * 15;
      else if (unit === 'tl') baseAmt = amt * 5;
      else baseAmt = amt * packSize;
    } else if (baseUnit === 'stk') {
      if (unit === 'g' || unit === 'gr') baseAmt = Math.ceil(amt / 120);
      else if (unit === 'kg') baseAmt = Math.ceil((amt * 1000) / 120);
      else if (unit === 'el' || unit === 'tl') baseAmt = 1;
      else baseAmt = amt;
    } else {
      // bund / glas
      if (unit === 'g' || unit === 'gr' || unit === 'ml') baseAmt = amt / 100;
      else if (unit === 'stange' || unit === 'stangen' || unit === 'stk' || unit === 'stück' || unit === '') baseAmt = amt / 4;
      else if (unit === 'el' || unit === 'tl') baseAmt = 0.25;
      else baseAmt = amt;
    }
  } else {
    baseAmt = baseUnit === 'stk' ? 1 : (baseUnit === 'g' || baseUnit === 'ml' ? Math.min(packSize, 50) : 0.5);
  }

  return { name, aisle, packSize, baseUnit, baseAmt };
}

function formatExactDetail(totalAmt, baseUnit) {
  if (!totalAmt) return '';
  if (baseUnit === 'g') return totalAmt >= 1000 ? `ca. ${(totalAmt / 1000).toFixed(1).replace('.', ',')} kg` : `ca. ${Math.round(totalAmt)} g`;
  if (baseUnit === 'ml') return totalAmt >= 1000 ? `ca. ${(totalAmt / 1000).toFixed(1).replace('.', ',')} l` : `ca. ${Math.round(totalAmt)} ml`;
  if (baseUnit === 'bund') return `ca. ${Math.ceil(totalAmt)} Bund`;
  if (baseUnit === 'glas') return `ca. ${Math.ceil(totalAmt)} Glas`;
  return '';
}

function parseCustomShopEntry(text) {
  const s = (text || '').trim();
  if (!s) return null;
  const m = s.match(/^(\d+)\s*[×x]?\s+(.+)$/i);
  if (m) return { count: Math.max(1, parseInt(m[1], 10)), name: m[2].trim() };
  return { count: 1, name: s };
}

function computeShoppingItems() {
  ensureWeekPlan();
  const map = new Map();
  const hidden = shopState.hidden || {};

  // 1) Collect from planned recipe slots & custom slot notes (unless list was manually cleared)
  if (!shopState.cleared) {
    DAYS.forEach(d => {
      (weekPlan.days[d.key] || []).forEach(slot => {
        if (slot.slug) {
          const rec = allRecipes.find(r => r.slug === slot.slug);
          if (!rec) return;
          (rec.zutaten || []).forEach(line => {
            const p = parseIngLine(line);
            if (!p) return;
            const key = p.name.toLowerCase();
            if (hidden[key]) return;
            if (!map.has(key)) {
              map.set(key, { key, name: p.name, aisle: p.aisle, packSize: p.packSize, baseUnit: p.baseUnit, totalAmt: 0, recipeCount: 0 });
            }
            const entry = map.get(key);
            entry.totalAmt += p.baseAmt;
            entry.recipeCount += 1;
          });
        } else if (slot.customShop) {
          slot.customShop.split(',').forEach(part => {
            const parsed = parseCustomShopEntry(part);
            if (!parsed) return;
            const key = 'custom:' + parsed.name.toLowerCase();
            if (hidden[key]) return;
            if (!map.has(key)) {
              map.set(key, { key, name: parsed.name, aisle: 'Eigene Artikel', packSize: 1, baseUnit: 'stk', totalAmt: 0, recipeCount: 1 });
            }
            map.get(key).totalAmt += parsed.count;
          });
        }
      });
    });
  }

  // 2) Add manually added shopping items
  (shopState.customItems || []).forEach(ci => {
    const key = 'manual:' + ci.id;
    map.set(key, { key, name: ci.name, aisle: 'Eigene Artikel', packSize: 1, baseUnit: 'stk', totalAmt: ci.count, recipeCount: 1, manualId: ci.id });
  });

  // Compute clean integer supermarket pack counts (1, 2, 3...)
  const items = [];
  map.forEach(entry => {
    const autoCount = Math.max(1, Math.ceil(entry.totalAmt / entry.packSize));
    const count = (shopState.qtyOverride && shopState.qtyOverride[entry.key] !== undefined)
      ? shopState.qtyOverride[entry.key]
      : autoCount;
    const checked = (shopState.checked && shopState.checked[entry.key] !== undefined)
      ? !!shopState.checked[entry.key]
      : true;
    const detail = formatExactDetail(entry.totalAmt, entry.baseUnit);
    items.push({ ...entry, autoCount, count, checked, detail });
  });

  return items;
}

function renderShoppingList() {
  const items = computeShoppingItems();
  const toggleEl = document.getElementById('show-exact-toggle');
  if (toggleEl) toggleEl.checked = !!shopState.showExact;

  const groupsEl = document.getElementById('shop-groups');
  const emptyEl = document.getElementById('shop-empty');
  const bringBar = document.getElementById('bring-bar');

  if (!items.length) {
    groupsEl.innerHTML = '';
    emptyEl.style.display = 'block';
    bringBar.style.display = 'none';
    updateNavBadges();
    return;
  }

  emptyEl.style.display = 'none';
  bringBar.style.display = 'flex';

  const aisleOrder = ['Fleisch & Fisch', 'Obst & Gemüse', 'Kühlregal & Eier', 'Vorrat & Gewürze', 'Eigene Artikel'];
  const grouped = {};
  items.forEach(it => { (grouped[it.aisle] = grouped[it.aisle] || []).push(it); });

  groupsEl.innerHTML = aisleOrder
    .filter(a => grouped[a] && grouped[a].length)
    .map(aisle => {
      const rows = grouped[aisle]
        .sort((a, b) => a.name.localeCompare(b.name, 'de'))
        .map(it => {
          const safeKey = it.key.replace(/'/g, "\\'");
          const detailHtml = (shopState.showExact && it.detail)
            ? `<span class="shop-detail">${esc(it.detail)}</span>`
            : '';
          const delCall = it.manualId
            ? `removeCustomShopItem('${it.manualId}')`
            : `hideShopItem('${safeKey}')`;
          return `
            <li class="shop-row${it.checked ? '' : ' unchecked'}">
              <input type="checkbox" ${it.checked ? 'checked' : ''} onchange="toggleShopItem('${safeKey}', this.checked)" aria-label="${esc(it.name)}" />
              <span class="qty-stepper">
                <button type="button" onclick="stepShopQty('${safeKey}', -1, ${it.count})" aria-label="Weniger">−</button>
                <span class="qty-val">${it.count}</span>
                <button type="button" onclick="stepShopQty('${safeKey}', 1, ${it.count})" aria-label="Mehr">+</button>
              </span>
              <span class="shop-name-wrap" onclick="toggleShopItem('${safeKey}', ${!it.checked})">
                <span class="shop-name">${esc(it.name)}</span>
                ${detailHtml}
              </span>
              <button class="slot-act-btn" onclick="${delCall}" title="Aus Liste entfernen" aria-label="Entfernen">×</button>
            </li>
          `;
        }).join('');

      const selCount = grouped[aisle].filter(x => x.checked).length;
      return `
        <div class="shop-group">
          <div class="shop-group-title">${esc(aisle)} <span>${selCount}/${grouped[aisle].length}</span></div>
          <ul class="shop-items">${rows}</ul>
        </div>
      `;
    }).join('');

  const selectedCount = items.filter(x => x.checked).length;
  const bringBtn = document.getElementById('bring-send-btn');
  bringBtn.textContent = `An Bring! senden (${selectedCount})`;
  bringBtn.disabled = selectedCount === 0;
  document.getElementById('bring-status').textContent = selectedCount
    ? `${selectedCount} von ${items.length} ausgewählten Artikeln → Bring! (${getBringListName()})`
    : 'Keine Artikel ausgewählt';
  updateNavBadges();
}

function toggleShopItem(key, isChecked) {
  shopState.checked = shopState.checked || {};
  shopState.checked[key] = isChecked;
  saveJSON('rezepte_shop_state_v1', shopState);
  renderShoppingList();
}

function stepShopQty(key, delta, current) {
  const next = Math.max(1, Math.min(99, current + delta));
  shopState.qtyOverride = shopState.qtyOverride || {};
  shopState.qtyOverride[key] = next;
  saveJSON('rezepte_shop_state_v1', shopState);
  renderShoppingList();
}

function toggleExactDetails(val) {
  shopState.showExact = val;
  saveJSON('rezepte_shop_state_v1', shopState);
  renderShoppingList();
}

function selectAllShopping(val) {
  const items = computeShoppingItems();
  shopState.checked = shopState.checked || {};
  items.forEach(it => { shopState.checked[it.key] = val; });
  saveJSON('rezepte_shop_state_v1', shopState);
  renderShoppingList();
}

function hideShopItem(key) {
  shopState.hidden = shopState.hidden || {};
  shopState.hidden[key] = true;
  saveJSON('rezepte_shop_state_v1', shopState);
  renderShoppingList();
}

function clearShoppingList() {
  shopState.cleared = true;
  shopState.customItems = [];
  shopState.checked = {};
  shopState.qtyOverride = {};
  shopState.hidden = {};
  saveJSON('rezepte_shop_state_v1', shopState);
  renderShoppingList();
  showToast('Einkaufsliste in der App geleert ✓');
}

function resetShoppingOverrides() {
  shopState.cleared = false;
  shopState.hidden = {};
  shopState.checked = {};
  shopState.qtyOverride = {};
  saveJSON('rezepte_shop_state_v1', shopState);
  renderShoppingList();
  showToast('Einkaufsliste aus Wochenplan geladen ✓');
}

function addCustomShoppingItem(e) {
  e.preventDefault();
  const inp = document.getElementById('custom-shop-input');
  const parsed = parseCustomShopEntry(inp.value);
  if (!parsed) return;
  shopState.customItems = shopState.customItems || [];
  shopState.customItems.push({ id: uid(), name: parsed.name, count: parsed.count });
  saveJSON('rezepte_shop_state_v1', shopState);
  inp.value = '';
  renderShoppingList();
}

function removeCustomShopItem(id) {
  shopState.customItems = (shopState.customItems || []).filter(x => x.id !== id);
  saveJSON('rezepte_shop_state_v1', shopState);
  renderShoppingList();
}

function buildPlainShoppingText() {
  const selected = computeShoppingItems().filter(x => x.checked);
  return selected.map(it => `${it.count} ${it.name}`).join('\n');
}

function copyShoppingList(btn) {
  const text = buildPlainShoppingText();
  if (!text) return;
  navigator.clipboard?.writeText(text);
  const old = btn.textContent;
  btn.textContent = 'Kopiert ✓';
  setTimeout(() => { btn.textContent = old; }, 1600);
}

function shareShoppingList() {
  const text = buildPlainShoppingText();
  if (!text) return;
  if (navigator.share) {
    navigator.share({ title: 'Einkaufsliste', text }).catch(() => {});
  } else {
    navigator.clipboard?.writeText(text);
    showToast('Liste in Zwischenablage kopiert ✓');
  }
}

async function sendSelectedToBring() {
  const selected = computeShoppingItems().filter(x => x.checked);
  if (!selected.length) return;

  const token = getGhToken();
  if (!token) {
    openSettings();
    showToast('Bitte einmalig GitHub Token für Bring! hinterlegen', 3200);
    return;
  }

  const btn = document.getElementById('bring-send-btn');
  const statusEl = document.getElementById('bring-status');
  btn.disabled = true;
  btn.textContent = 'Sende an Bring!…';
  statusEl.textContent = 'Übertrage ausgewählte Artikel über deinen privaten Workflow…';

  const payload = selected.map(it => ({
    name: it.name,
    spec: it.count > 1 ? `${it.count}×` : '',
  }));

  try {
    const startedAt = Date.now() - 5000;
    await ghApi(`/repos/${GITHUB_OWNER}/${REZEPTE_REPO}/actions/workflows/push_to_bring.yml/dispatches`, token, {
      method: 'POST',
      body: JSON.stringify({
        ref: 'main',
        inputs: {
          items_json: JSON.stringify(payload),
          list_name: getBringListName(),
        },
      }),
    });

    // Poll workflow run status for up to 35 seconds
    let outcome = null;
    for (let i = 0; i < 12; i++) {
      await new Promise(r => setTimeout(r, 3000));
      const runs = await ghApi(`/repos/${GITHUB_OWNER}/${REZEPTE_REPO}/actions/workflows/push_to_bring.yml/runs?per_page=3`, token);
      const run = (runs.workflow_runs || []).find(r => new Date(r.created_at).getTime() >= startedAt);
      if (run && run.status === 'completed') {
        outcome = run.conclusion;
        break;
      }
    }

    if (outcome === 'success') {
      statusEl.textContent = `✓ ${selected.length} Artikel direkt in deine Bring!-Liste „${getBringListName()}“ übertragen!`;
      showToast(`✓ ${selected.length} Artikel in Bring! gespeichert!`, 3200);
    } else if (outcome === null) {
      statusEl.textContent = `✓ Auftrag gestartet (${selected.length} Artikel) – erscheint in wenigen Sekunden in Bring!.`;
      showToast('Auftrag an Bring! gesendet ✓', 3000);
    } else {
      statusEl.textContent = `Fehler beim Bring!-Upload (${outcome}). Prüfe BRING_EMAIL & BRING_PASSWORD Secrets.`;
      showToast('Bring!-Upload fehlgeschlagen', 4000);
    }
  } catch (err) {
    console.error('Bring push failed:', err);
    statusEl.textContent = `Fehler: ${err.message}`;
    showToast(`Bring!-Fehler: ${err.message}`, 4000);
  } finally {
    btn.disabled = false;
    btn.textContent = `An Bring! senden (${selected.length})`;
  }
}

/* ===== SETTINGS MODAL ===== */
function updateSyncIndicator() {
  const btn = document.getElementById('settings-btn');
  if (btn) btn.classList.toggle('connected', !!getGhToken());
}

function openSettings() {
  document.getElementById('set-gh-token').value = getGhToken();
  document.getElementById('set-bring-list').value = getBringListName();
  document.getElementById('settings-status').textContent = getGhToken()
    ? 'Token lokal gespeichert. Du kannst die Verbindung unten testen.'
    : 'Noch kein Token gespeichert.';
  const bd = document.getElementById('settings-backdrop');
  bd.classList.add('open');
  document.body.style.overflow = 'hidden';
}

function closeSettings() {
  document.getElementById('settings-backdrop').classList.remove('open');
  document.body.style.overflow = '';
}

function saveSettings() {
  const tok = (document.getElementById('set-gh-token').value || '').trim();
  const listName = (document.getElementById('set-bring-list').value || '').trim();
  if (tok) localStorage.setItem('rezepte_gh_token', tok);
  else localStorage.removeItem('rezepte_gh_token');
  if (listName) localStorage.setItem('rezepte_bring_list', listName);
  else localStorage.removeItem('rezepte_bring_list');
  updateSyncIndicator();
  closeSettings();
  showToast('Einstellungen gespeichert ✓');
}

function clearSettings() {
  localStorage.removeItem('rezepte_gh_token');
  localStorage.removeItem('rezepte_bring_list');
  document.getElementById('set-gh-token').value = '';
  document.getElementById('set-bring-list').value = '';
  document.getElementById('settings-status').textContent = 'Verbindung getrennt.';
  updateSyncIndicator();
  showToast('Token entfernt');
}

async function testGitHubConnection() {
  const tok = (document.getElementById('set-gh-token').value || '').trim();
  const statusEl = document.getElementById('settings-status');
  if (!tok) {
    statusEl.textContent = 'Bitte zuerst ein GitHub Token eingeben.';
    return;
  }
  statusEl.textContent = 'Prüfe Zugriff auf mirzawork/rezepte & Bring!-Workflow…';
  try {
    const r1 = await ghApi(`/repos/${GITHUB_OWNER}/${REZEPTE_REPO}`, tok);
    const wf = await ghApi(`/repos/${GITHUB_OWNER}/${REZEPTE_REPO}/actions/workflows/push_to_bring.yml`, tok);
    statusEl.textContent = `✓ Verbunden mit ${r1.full_name} & Workflow „${wf.name}“! Jetzt auf „Speichern“ klicken.`;
  } catch (err) {
    statusEl.textContent = `✕ Zugriff fehlgeschlagen: ${err.message}`;
  }
}

/* ===== Nav Badges & Bootstrap ===== */
function updateNavBadges() {
  let mealsCount = 0;
  if (weekPlan && weekPlan.days) {
    DAYS.forEach(d => {
      (weekPlan.days[d.key] || []).forEach(s => { if (s.slug || s.customText) mealsCount++; });
    });
  }
  const planBadge = document.getElementById('plan-badge');
  if (planBadge) planBadge.textContent = mealsCount ? String(mealsCount) : '';

  const shopItems = allRecipes.length ? computeShoppingItems().filter(x => x.checked) : [];
  const shopBadge = document.getElementById('shop-badge');
  if (shopBadge) shopBadge.textContent = shopItems.length ? String(shopItems.length) : '';
}

function buildSearchString(r) {
  return [r.titel, r.kategorie, ...(r.tags || []), ...(r.zutaten || [])].join(' ').toLowerCase();
}

function handleConnectHash() {
  if (location.hash && location.hash.startsWith('#connect=')) {
    const tok = decodeURIComponent(location.hash.slice('#connect='.length)).trim();
    if (tok) {
      localStorage.setItem('rezepte_gh_token', tok);
      updateSyncIndicator();
      history.replaceState(null, '', location.pathname + location.search);
      setTimeout(() => showToast('✓ GitHub Sync & Bring! in diesem Browser verbunden!', 3400), 150);
    }
    return true;
  }
  return false;
}

window.addEventListener('hashchange', () => {
  if (handleConnectHash()) return;
  const slug = location.hash.replace(/^#/, '');
  if (slug) openRecipe(slug, false);
  else closeModal(false);
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    closePicker();
    closeSettings();
    closeModal();
  }
  if (e.key === '/' && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'TEXTAREA' && activeView === 'galerie') {
    e.preventDefault();
    document.getElementById('search').focus();
  }
});

handleConnectHash();
updateSyncIndicator();

fetch('data/recipes.json')
  .then(res => res.json())
  .then(data => {
    let ingOverridesDirty = false;
    allRecipes = data.map(r => {
      const mergedCat = catOverrides[r.slug] || r.kategorie;
      const serverIngHash = hashZutaten(r.zutaten);
      let mergedZutaten = r.zutaten;
      const ov = ingOverrides[r.slug];
      if (ov && Array.isArray(ov.zutaten)) {
        if (ov.baseHash === serverIngHash && hashZutaten(ov.zutaten) !== serverIngHash) {
          mergedZutaten = ov.zutaten;
        } else {
          delete ingOverrides[r.slug];
          ingOverridesDirty = true;
        }
      }
      const item = { ...r, kategorie: mergedCat, zutaten: mergedZutaten, _serverIngHash: serverIngHash };
      item._search = buildSearchString(item);
      return item;
    });
    if (ingOverridesDirty) saveJSON('rezepte_ing_overrides', ingOverrides);
    ensureWeekPlan();
    renderTabs();
    renderGrid();
    updateNavBadges();

    const initialSlug = location.hash.replace(/^#/, '');
    if (initialSlug && !initialSlug.startsWith('connect=')) openRecipe(initialSlug, false);
  });
