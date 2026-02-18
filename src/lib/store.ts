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

/**
 * Migrate old data: filter out non-corrections (Replacement/Amendment),
 * normalise correctionType to "Correction", add missing isVerifiedCorrection.
 */
function migrateData(data: StoredData): StoredData {
  data.announcements = data.announcements
    .filter((a) => {
      const lower = a.headline.toLowerCase();
      // Only keep genuine corrections
      return lower.includes("correction") || lower.includes("corrected");
    })
    .map((a) => {
      // Force correctionType to "Correction"
      (a as any).correctionType = "Correction";
      // Ensure correctionDetail has isVerifiedCorrection
      if (a.correctionDetail && a.correctionDetail.isVerifiedCorrection === undefined) {
        a.correctionDetail.isVerifiedCorrection = true;
      }
      return a;
    });
  return data;
}

export async function loadStore(): Promise<StoredData> {
  await ensureDir();
  try {
    const raw = await fs.readFile(DB_FILE, "utf-8");
    const data = JSON.parse(raw) as StoredData;
    return migrateData(data);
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
