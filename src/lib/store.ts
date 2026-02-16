import { promises as fs } from "fs";
import path from "path";
import { RnsAnnouncement } from "./types";

const DATA_DIR = path.join(process.cwd(), "data");
const DB_FILE = path.join(DATA_DIR, "corrections.json");

interface StoredData {
  announcements: RnsAnnouncement[];
  lastScrapedAt: string;
  totalScrapeRuns: number;
}

async function ensureDir() {
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
  } catch {}
}

export async function loadStore(): Promise<StoredData> {
  await ensureDir();
  try {
    const raw = await fs.readFile(DB_FILE, "utf-8");
    return JSON.parse(raw);
  } catch {
    return { announcements: [], lastScrapedAt: "", totalScrapeRuns: 0 };
  }
}

export async function saveStore(data: StoredData): Promise<void> {
  await ensureDir();
  await fs.writeFile(DB_FILE, JSON.stringify(data, null, 2), "utf-8");
}

export async function mergeAnnouncements(
  newAnnouncements: RnsAnnouncement[]
): Promise<{ added: number; total: number }> {
  const store = await loadStore();

  const existingKeys = new Set(
    store.announcements.map((a) =>
      `${a.company.toLowerCase()}-${a.headline.toLowerCase().replace(/\.{3}$/, "")}`
    )
  );

  let added = 0;
  for (const a of newAnnouncements) {
    const key = `${a.company.toLowerCase()}-${a.headline.toLowerCase().replace(/\.{3}$/, "")}`;
    if (!existingKeys.has(key)) {
      store.announcements.push(a);
      existingKeys.add(key);
      added++;
    }
  }

  store.announcements.sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
  );
  store.lastScrapedAt = new Date().toISOString();
  store.totalScrapeRuns++;

  await saveStore(store);
  return { added, total: store.announcements.length };
}
