import { timeClass } from "./scene/routes";
import { fetchConnections, OutsideTimetable, sbbLink } from "./sbb";
import { formatDuration, inSeason, seasonLabel, type Spot } from "./spots";

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;

export const els = {
  sidebar: $<HTMLElement>("#sidebar"),
  scrim: $<HTMLDivElement>("#scrim"),
  drawerOpen: $<HTMLButtonElement>("#drawer-open"),
  drawerClose: $<HTMLButtonElement>("#drawer-close"),
  list: $<HTMLUListElement>("#list"),
  detail: $<HTMLElement>("#detail"),
  date: $<HTMLInputElement>("#trip-date"),
  time: $<HTMLInputElement>("#trip-time"),
  maxTime: $<HTMLInputElement>("#max-time"),
  maxTimeOut: $<HTMLOutputElement>("#max-time-out"),
  sort: $<HTMLSelectElement>("#sort"),
  onlyOpen: $<HTMLInputElement>("#only-open"),
  modes: [...document.querySelectorAll<HTMLButtonElement>(".modes button")],
};

/** On small screens the sidebar is a bottom drawer. On desktop this has no visible effect. */
export const setDrawer = (open: boolean) => {
  document.body.classList.toggle("drawer", open);
  els.drawerOpen.setAttribute("aria-expanded", String(open));
};

els.drawerOpen.addEventListener("click", () => setDrawer(true));
els.drawerClose.addEventListener("click", () => setDrawer(false));
els.scrim.addEventListener("click", () => setDrawer(false));

// The handle can also be dragged down to close.
let dragFrom: number | null = null;
const dragBy = (ev: PointerEvent) => Math.max(0, ev.clientY - dragFrom!);
const endDrag = () => {
  dragFrom = null;
  els.sidebar.style.transform = "";
  els.sidebar.style.transition = "";
};
els.drawerClose.addEventListener("pointerdown", (ev) => {
  dragFrom = ev.clientY;
  els.drawerClose.setPointerCapture(ev.pointerId);
  els.sidebar.style.transition = "none";
});
els.drawerClose.addEventListener("pointermove", (ev) => {
  if (dragFrom !== null) els.sidebar.style.transform = `translateY(${dragBy(ev)}px)`;
});
els.drawerClose.addEventListener("pointerup", (ev) => {
  if (dragFrom === null) return;
  if (dragBy(ev) > 60) setDrawer(false);
  endDrag();
});
els.drawerClose.addEventListener("pointercancel", endDrag);

export const timePill = (min: number) => `<span class="pill ${timeClass(min)}">${formatDuration(min)}</span>`;

const gaSummary = (s: Spot) =>
  s.mode === "ski" ? `Pass from CHF ${s.gaDayCost}` : s.gaDayCost === 0 ? "Free with GA" : `CHF ${s.gaDayCost} w/ GA`;

export interface ListHandlers {
  select: (id: string) => void;
  hover: (id: string | null) => void;
}

export const renderList = (
  spots: Spot[],
  rank: Map<string, number>,
  date: Date,
  selectedId: string | null,
  h: ListHandlers,
) => {
  if (!spots.length) {
    els.list.innerHTML = `<li class="empty">Nothing matches — loosen the filters.</li>`;
    return;
  }
  els.list.innerHTML = spots
    .map((s) => {
      const open = inSeason(s, date);
      return `<li data-id="${s.id}" class="${s.id === selectedId ? "selected" : ""} ${open ? "" : "closed"}">
        <span class="num">${rank.get(s.id)}</span>
        <span class="name">${esc(s.name)}</span>
        ${timePill(s.travelMinutes).replace('class="pill', 'class="time pill')}
        <span class="sub">${esc(s.region)}${open ? "" : " · closed"}</span>
        <span class="price">${gaSummary(s)}</span>
      </li>`;
    })
    .join("");
  for (const li of els.list.querySelectorAll<HTMLLIElement>("li[data-id]")) {
    li.onclick = () => h.select(li.dataset.id!);
    li.onmouseenter = () => h.hover(li.dataset.id!);
    li.onmouseleave = () => h.hover(null);
  }
};

export const markListHover = (id: string | null) => {
  for (const li of els.list.querySelectorAll<HTMLLIElement>("li[data-id]")) {
    li.classList.toggle("hover", li.dataset.id === id);
  }
};

export const scrollListTo = (id: string) =>
  els.list.querySelector(`li[data-id="${id}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });

export interface DetailHandlers {
  close: () => void;
  prev?: () => void;
  next?: () => void;
}

/** Parse "08:30–16:30" (also "~08:00–17:30 (...)") into minutes. */
const parseHours = (hours: string): [number, number] | null => {
  const m = /(\d{1,2}):(\d{2})\s*[–-]\s*(\d{1,2}):(\d{2})/.exec(hours);
  return m ? [Number(m[1]) * 60 + Number(m[2]), Number(m[3]) * 60 + Number(m[4])] : null;
};

export const renderDetail = (spot: Spot, rank: number, date: string, time: string, h: DetailHandlers) => {
  const day = new Date(date + "T12:00:00");
  const open = inSeason(spot, day);
  const hours = parseHours(spot.hours);
  const [hh, mm] = time.split(":").map(Number);
  const arrival = hh * 60 + mm + spot.travelMinutes;
  const arrivalOk = !hours || arrival <= hours[1] - 120;
  const kind = spot.mode === "ski" ? "Ski" : "Hike";

  const gaLine =
    spot.mode === "ski"
      ? `<div class="big">CHF ${spot.gaDayCost}+</div>
         <div><span class="label">Your day with <span class="ga-badge">GA</span></span>
         <small>Train is free. You pay only the ski pass (no GA discount on passes).</small></div>`
      : `<div class="big">${spot.gaDayCost === 0 ? "FREE" : `CHF ${spot.gaDayCost}`}</div>
         <div><span class="label">Your day with <span class="ga-badge">GA</span></span>
         <small>Train is free. ${spot.gaDayCost === 0 ? "The mountain transport is covered too." : "This is the mountain transport at GA price."}</small></div>`;

  els.detail.innerHTML = `
    <div class="d-head">
      <button class="d-close" aria-label="Close">×</button>
      <div class="d-tags">${timePill(spot.travelMinutes)}<span>${kind} · Stop ${String(rank).padStart(2, "0")}</span><span>${esc(spot.region)}</span></div>
      <h2>${esc(spot.name)}</h2>
      <p class="lead">${esc(spot.highlight)}</p>
    </div>
    <div class="d-body">
      <div class="box ga-total">${gaLine}</div>

      <div class="box">
        <div class="stats">
          <div class="stat"><span>From Zürich HB</span><b>${formatDuration(spot.travelMinutes)}</b><span>${spot.changes === 0 ? "direct" : `${spot.changes} change${spot.changes > 1 ? "s" : ""}`}</span></div>
          <div class="stat"><span>Top</span><b>${spot.topAltitude.toLocaleString("de-CH")} m</b>${spot.baseAltitude ? `<span>base ${spot.baseAltitude} m</span>` : ""}</div>
          <div class="stat"><span>Season</span><b style="font-size:18px">${seasonLabel(spot)}</b>
            <span class="pill ${open ? "ok" : "no"}" style="font-size:13px">${open ? "Open on trip date" : "Closed on trip date"}</span></div>
          <div class="stat"><span>${spot.mode === "ski" ? "Lifts" : "Lifts / trains"}</span><b style="font-size:18px">${esc(spot.hours)}</b>
            ${hours ? `<span class="pill ${arrivalOk ? "ok" : "no"}" style="font-size:13px">${arrivalOk ? `Arrive ~${fmtMin(arrival)}` : `Late: arrive ${fmtMin(arrival)}`}</span>` : ""}</div>
        </div>
      </div>

      <div class="box">
        <h3>Prices <span class="muted" style="letter-spacing:0;text-transform:none;font-family:var(--body);font-weight:500">adult, CHF</span></h3>
        <table class="prices">
          <thead><tr><th></th><th>Regular</th><th>With GA</th></tr></thead>
          <tbody>${spot.prices
            .map(
              (p) => `<tr><td>${esc(p.label)}${p.note ? `<span class="note">${esc(p.note)}</span>` : ""}</td>
              <td class="reg">${esc(p.regular)}</td><td class="ga">${esc(p.ga)}</td></tr>`,
            )
            .join("")}</tbody>
        </table>
      </div>

      <div class="box">
        <h3>Getting there</h3>
        <p class="route">${esc(spot.route)}</p>
        <div class="conn-meta">Live SBB connections · ${day.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })} from ${time}</div>
        <div id="connections"><div class="muted">Loading timetable…</div></div>
        <a class="btn" target="_blank" rel="noopener" href="${sbbLink(spot, date, time)}">Open in SBB ↗</a>
      </div>

      <div class="box">
        <h3>Good to know</h3>
        <dl class="facts">${spot.facts.map((f) => `<dt>${esc(f.label)}</dt><dd>${esc(f.value)}</dd>`).join("")}</dl>
      </div>

      <div class="d-nav">
        <button data-nav="prev" ${h.prev ? "" : "disabled"}>‹ Previous</button>
        <button data-nav="next" ${h.next ? "" : "disabled"}>Next ›</button>
      </div>
    </div>`;

  els.detail.querySelector<HTMLButtonElement>(".d-close")!.onclick = h.close;
  els.detail.querySelector<HTMLButtonElement>('[data-nav="prev"]')!.onclick = () => h.prev?.();
  els.detail.querySelector<HTMLButtonElement>('[data-nav="next"]')!.onclick = () => h.next?.();
  els.detail.classList.add("open");
  els.detail.setAttribute("aria-hidden", "false");
  els.detail.scrollTop = 0;

  const target = els.detail.querySelector<HTMLDivElement>("#connections")!;
  fetchConnections(spot, date, time)
    .then((conns) => {
      if (!target.isConnected) return;
      target.innerHTML = conns.length
        ? conns
            .slice(0, 3)
            .map(
              (c) => `<div class="conn">
                <div class="top"><span>${c.departure} → ${c.arrival}</span><small>${formatDuration(c.minutes)} · ${c.transfers === 0 ? "direct" : `${c.transfers}×`}</small></div>
                <div class="legs">${c.legs
                  .map((l) => `<span class="leg ${l.label === "Walk" ? "" : "train"}" title="${esc(l.from)} → ${esc(l.to)}">${esc(l.label)}${l.platform ? ` · Pl. ${esc(l.platform)}` : ""}</span>`)
                  .join("")}</div>
              </div>`,
            )
            .join("")
        : `<div class="muted">No connections found for this time.</div>`;
    })
    .catch((err) => {
      if (!target.isConnected) return;
      target.innerHTML =
        err instanceof OutsideTimetable
          ? `<div class="muted">SBB has only published timetables up to ${new Date(err.until + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}. Live times show up closer to the date. The usual train to ${esc(spot.sbbStation)} takes ${formatDuration(spot.travelMinutes)}.</div>`
          : `<div class="muted">Couldn't reach the timetable — use the SBB link below.</div>`;
    });
};

const fmtMin = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

export const closeDetail = () => {
  els.detail.classList.remove("open");
  els.detail.setAttribute("aria-hidden", "true");
};

/** Next Saturday (or today if it is Saturday) as YYYY-MM-DD. */
export const nextSaturday = () => {
  const d = new Date();
  d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
