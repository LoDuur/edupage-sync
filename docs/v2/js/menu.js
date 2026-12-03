import { fetchJSON, esc, stateHtml, shortDate, addDays, isOffline, DAY_LONG, parseIso } from "./store.js";

const MENU_URL = "../data/menu.json";
const MAX_STALE_DAYS = 6;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function safeImageUrl(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const url = new URL(value, new URL(MENU_URL, location.href));
    return ["https:", "http:"].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

export function pickMenu(items, iso) {
  const valid = (Array.isArray(items) ? items : [])
    .filter(item => DATE_PATTERN.test(item?.date) && item.date <= iso && safeImageUrl(item.image))
    .sort((a, b) => b.date.localeCompare(a.date));
  const newest = valid[0];
  if (!newest || newest.date < addDays(iso, -MAX_STALE_DAYS)) return null;
  return { date: newest.date, image: safeImageUrl(newest.image), isStale: newest.date !== iso };
}

export function createMenu({ sheet, title, body }) {
  let requestId = 0;
  let openedFor = null;

  const dayName = iso => `${DAY_LONG[(parseIso(iso).getDay() + 6) % 7]}, ${shortDate(iso)}`;
  const sourceLink = source => source ? `<p class="menu-source"><a href="${esc(source)}" target="_blank" rel="noopener noreferrer">Atvērt SIA Glazūra Facebook lapu</a></p>` : "";

  function showMenu(menu, iso, source) {
    const warning = menu.isStale ? `<p class="menu-warning" role="note">Šīs dienas piedāvājums vēl nav pievienots. Rādām jaunāko pieejamo (${shortDate(menu.date)}) — tas var būt novecojis.</p>` : "";
    body.innerHTML = `${warning}<img class="menu-image" src="${esc(menu.image)}" alt="Dienas piedāvājums ${esc(shortDate(menu.date))}" decoding="async">${sourceLink(source)}`;
    body.querySelector("img").addEventListener("error", () => {
      body.innerHTML = stateHtml("Attēlu neizdevās ielādēt", "Ēdienkartes attēls pašlaik nav pieejams.", "error") + sourceLink(source);
    }, { once: true });
  }

  async function open(iso) {
    const id = ++requestId;
    openedFor = iso;
    title.textContent = `Dienas piedāvājums · ${dayName(iso)}`;
    body.innerHTML = '<div class="skeleton" aria-label="Ielādē"></div>';
    if (!sheet.open) sheet.showModal();
    try {
      const { body: data } = await fetchJSON(`${MENU_URL}?t=${Date.now()}`);
      if (id !== requestId) return;
      const source = safeImageUrl(data?.source);
      const menu = pickMenu(data?.items, iso);
      if (menu) showMenu(menu, iso, source);
      else body.innerHTML = stateHtml("Ēdienkarte šai dienai nav pieejama", "Kad tā tiks pievienota, tā parādīsies šeit.") + sourceLink(source);
    } catch (error) {
      if (id !== requestId) return;
      body.innerHTML = stateHtml(isOffline(error) ? "Nav interneta savienojuma" : "Ēdienkarte nav pieejama", "Mēģini vēlreiz pēc brīža.", "error");
    }
  }

  sheet.addEventListener("click", event => { if (event.target === sheet) sheet.close(); });
  sheet.addEventListener("close", () => {
    requestId++;
    document.querySelector(`[data-menu="${openedFor}"]`)?.focus();
  });

  return { open };
}
