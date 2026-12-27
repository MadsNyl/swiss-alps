import { ZURICH, type Spot } from "./spots";

export interface Leg {
  label: string; // "IR 75", "Walk"
  from: string;
  to: string;
  departure: string; // HH:MM
  arrival: string;
  platform?: string;
}

export interface Connection {
  departure: string;
  arrival: string;
  minutes: number;
  transfers: number;
  legs: Leg[];
}

const hhmm = (iso: string | null | undefined) => (iso ? iso.slice(11, 16) : "");

const parseDuration = (d: string) => {
  // "00d01:47:00"
  const m = /(\d+)d(\d+):(\d+)/.exec(d);
  return m ? Number(m[1]) * 1440 + Number(m[2]) * 60 + Number(m[3]) : 0;
};

/** The date is past the timetable SBB has published so far; `until` is the last day covered. */
export class OutsideTimetable extends Error {
  constructor(readonly until: string) {
    super(`Timetable only published until ${until}`);
  }
}

const cache = new Map<string, Promise<Connection[]>>();

/** Live timetable from the Swiss public transport API (opendata.ch, SBB data). */
export const fetchConnections = (spot: Spot, date: string, time: string): Promise<Connection[]> => {
  const key = `${spot.id}|${date}|${time}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const params = new URLSearchParams({ from: ZURICH.name, to: spot.sbbStation, date, time, limit: "4" });
  const req = fetch(`https://transport.opendata.ch/v1/connections?${params}`)
    .then(async (r) => {
      if (r.ok) return r.json();
      // e.g. "outside of loaded timetable window [2026-12-13 00:00, 2027-05-13 00:00["
      const body = await r.text();
      const end = body.match(/timetable window \[[^,]+, (\d{4}-\d{2}-\d{2})/)?.[1];
      if (end) throw new OutsideTimetable(new Date(Date.parse(end) - 864e5).toISOString().slice(0, 10));
      throw new Error(`Timetable API ${r.status}`);
    })
    .then((json: any) =>
      (json.connections ?? []).map(
        (c: any): Connection => ({
          departure: hhmm(c.from.departure),
          arrival: hhmm(c.to.arrival),
          minutes: parseDuration(c.duration),
          transfers: c.transfers,
          legs: c.sections.map(
            (s: any): Leg => ({
              label: s.journey ? `${s.journey.category} ${s.journey.number ?? ""}`.trim() : "Walk",
              from: s.departure.station?.name ?? "",
              to: s.arrival.station?.name ?? "",
              departure: hhmm(s.departure.departure),
              arrival: hhmm(s.arrival.arrival),
              platform: s.departure.platform ?? undefined,
            }),
          ),
        }),
      ),
    );
  req.catch(() => cache.delete(key));
  cache.set(key, req);
  return req;
};

/** Deep link into the SBB timetable with from/to pre-filled. */
export const sbbLink = (spot: Spot, date: string, time: string) => {
  const p = new URLSearchParams({ von: ZURICH.name, nach: spot.sbbStation, datum: date, zeit: time });
  return `https://www.sbb.ch/en/buying/pages/fahrplan/fahrplan.xhtml?${p}`;
};
