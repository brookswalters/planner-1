// The Golf Cards game (public/games/golf.html) was written for a small document database:
// db.collection("games").doc(id).set(...), db.doc("live/match").onSnapshot(...), and so on.
// golfDb() gives it that same shape on top of the golf_cards table, so the game file stays
// as it is and its scores sync between you and your person.

export type GolfKind = "game" | "config" | "live";
export type GolfRow = { key: string; data: unknown };

export interface GolfStore {
  list(kind: GolfKind): Promise<GolfRow[]>;
  get(kind: GolfKind, key: string): Promise<GolfRow | null>;
  put(kind: GolfKind, key: string, data: unknown): Promise<void>;
  del(kind: GolfKind, key: string): Promise<void>;
  /** Calls back when any golf row changes. Returns a stop function. */
  watch(onChange: () => void): () => void;
}

export class GolfError extends Error {
  constructor(
    public code: string,
    message?: string,
  ) {
    super(message ?? code);
  }
}

const COLLECTIONS: Record<string, GolfKind> = { games: "game", config: "config", live: "live" };
const MAX_BYTES = 190_000;
const POLL_MS = 15_000;

function kindOf(name: string): GolfKind {
  const k = COLLECTIONS[name];
  if (!k) throw new GolfError("invalid_argument", `Unknown collection ${name}`);
  return k;
}

function checkKey(key: string) {
  if (typeof key !== "string" || key.length < 1 || key.length > 60) throw new GolfError("invalid_argument", "Bad document id");
}

const clone = <T>(v: T): T => (v === undefined ? v : (JSON.parse(JSON.stringify(v)) as T));

function asError(e: unknown): GolfError {
  if (e instanceof GolfError) return e;
  const msg = e instanceof Error ? e.message : String(e);
  return new GolfError(/permission|policy|jwt|auth/i.test(msg) ? "permission_denied" : "unavailable", msg);
}

const docSnap = (id: string, row: GolfRow | null) => ({
  id,
  exists: !!row,
  data: () => (row ? clone(row.data) : undefined),
  metadata: { fromCache: false },
});

const querySnap = (rows: GolfRow[]) => ({
  docs: rows.map((r) => ({ id: r.key, exists: true, data: () => clone(r.data) })),
  size: rows.length,
  empty: rows.length === 0,
  metadata: { fromCache: false },
});

type Unsub = () => void;

/** Re-reads on every change and on a slow timer (in case a realtime event is missed). */
function live<T>(store: GolfStore, read: () => Promise<T>, cb: (v: T) => void, onErr?: (e: GolfError) => void): Unsub {
  let stopped = false;
  let busy = false;
  let again = false;
  const run = async () => {
    if (stopped) return;
    if (busy) {
      again = true;
      return;
    }
    busy = true;
    try {
      const v = await read();
      if (!stopped) cb(v);
    } catch (e) {
      if (!stopped) onErr?.(asError(e));
    } finally {
      busy = false;
      if (again) {
        again = false;
        void run();
      }
    }
  };
  void run();
  const stopWatch = store.watch(() => void run());
  const timer = setInterval(() => void run(), POLL_MS);
  return () => {
    stopped = true;
    clearInterval(timer);
    stopWatch();
  };
}

export function golfDb(store: GolfStore) {
  const docRef = (kind: GolfKind, key: string) => {
    checkKey(key);
    return {
      id: key,
      async get() {
        try {
          return docSnap(key, await store.get(kind, key));
        } catch (e) {
          throw asError(e);
        }
      },
      async set(data: unknown) {
        if (data === null || typeof data !== "object") throw new GolfError("invalid_argument", "Data must be an object");
        const body = clone(data);
        if (JSON.stringify(body).length > MAX_BYTES) throw new GolfError("invalid_argument", "Too big to save");
        try {
          await store.put(kind, key, body);
        } catch (e) {
          throw asError(e);
        }
      },
      async delete() {
        try {
          await store.del(kind, key);
        } catch (e) {
          throw asError(e);
        }
      },
      onSnapshot(cb: (s: ReturnType<typeof docSnap>) => void, onErr?: (e: GolfError) => void): Unsub {
        return live(store, () => store.get(kind, key), (row) => cb(docSnap(key, row)), onErr);
      },
    };
  };

  return {
    collection(name: string) {
      const kind = kindOf(name);
      return {
        doc: (id: string) => docRef(kind, id),
        async get() {
          try {
            return querySnap(await store.list(kind));
          } catch (e) {
            throw asError(e);
          }
        },
        onSnapshot(cb: (s: ReturnType<typeof querySnap>) => void, onErr?: (e: GolfError) => void): Unsub {
          return live(store, () => store.list(kind), (rows) => cb(querySnap(rows)), onErr);
        },
      };
    },
    /** "config/main" or "live/match". */
    doc(path: string) {
      const [name, id, ...rest] = String(path).split("/");
      if (!id || rest.length) throw new GolfError("invalid_argument", `Bad path ${path}`);
      return docRef(kindOf(name), id);
    },
  };
}

export type GolfDb = ReturnType<typeof golfDb>;

export const CARD_GAMES = [
  {
    id: "swoop",
    title: "Swoop",
    emoji: "🃏",
    blurb: "Shed your cards before anyone else. Play the bots or pass-and-play, and run bot-vs-bot simulations.",
  },
  {
    id: "poker",
    title: "Poker Spot Trainer",
    emoji: "♠️",
    blurb: "Practice hold'em decisions spot by spot and track how often you get them right.",
  },
  {
    id: "golf",
    title: "Golf Card Scores",
    emoji: "⛳",
    blurb: "Keep score at the table, play online 1v1 with your person, or practice against the computer.",
  },
] as const;

export type CardGameId = (typeof CARD_GAMES)[number]["id"];
export const cardGame = (id: string) => CARD_GAMES.find((g) => g.id === id) ?? null;
