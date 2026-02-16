import * as cheerio from "cheerio";
import { RnsAnnouncement, ScrapeResult, CorrectionDetail } from "./types";
import { loadStore, mergeAnnouncements, saveStore } from "./store";

function matchesCorrectionKeyword(
  headline: string
): "Correction" | "Replacement" | "Amendment" | null {
  const lower = headline.toLowerCase();
  if (lower.includes("correction") || lower.includes("corrected")) return "Correction";
  if (lower.includes("replacement") || lower.includes("replaced")) return "Replacement";
  if (lower.includes("amendment") || lower.includes("amended")) return "Amendment";
  return null;
}

function generateId(company: string, headline: string): string {
  const raw = `${company}-${headline}`;
  let hash = 0;
  for (let i = 0; i < raw.length; i++) {
    const char = raw.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash |= 0;
  }
  return Math.abs(hash).toString(36);
}

function parseInvestegatePage(
  html: string
): RnsAnnouncement[] {
  const $ = cheerio.load(html);
  const results: RnsAnnouncement[] = [];

  // Investegate HTML: td[0]=datetime, td[1]=source, td[2]=company, td[3]=headline
  $("tr").each((_: number, row: any) => {
    const cells = $(row).find("td");
    if (cells.length < 4) return;

    const dateTimeText = $(cells[0]).text().trim();
    const companyCell = $(cells[2]);
    const headlineCell = $(cells[3]);

    const companyLinks = companyCell.find("a");
    let company = "";
    let ticker = "";
    companyLinks.each((_i: number, el: any) => {
      const text = $(el).text().trim();
      const tickerMatch = text.match(/^(.+?)\s*\(([A-Z0-9.]+)\)$/);
      if (tickerMatch) {
        company = tickerMatch[1].trim();
        ticker = tickerMatch[2];
      } else if (!company && text.length > 1) {
        company = text;
      }
      if (!ticker) {
        const href = $(el).attr("href") || "";
        const hrefMatch = href.match(/\/company\/([A-Z0-9.]+)/i);
        if (hrefMatch) ticker = hrefMatch[1].toUpperCase();
      }
    });

    const headlineLink = headlineCell.find("a.announcement-link");
    const headline =
      headlineLink.text().trim() ||
      headlineCell.find("a").first().text().trim();
    const announcementUrl =
      headlineLink.attr("href") ||
      headlineCell.find("a").first().attr("href") ||
      "";

    if (!company || !headline) return;

    const correctionType = matchesCorrectionKeyword(headline);
    if (!correctionType) return;

    const fullUrl = announcementUrl.startsWith("http")
      ? announcementUrl
      : `https://www.investegate.co.uk${announcementUrl}`;

    const timePart = dateTimeText.match(/\d{1,2}:\d{2}\s*(?:AM|PM)?/i);
    const timeText = timePart ? timePart[0] : "";

    // Parse date from "14 Feb 2026 08:57 AM"
    const dateMatch = dateTimeText.match(
      /(\d{1,2})\s+(\w+)\s+(\d{4})/
    );
    let dateStr = new Date().toISOString().split("T")[0];
    if (dateMatch) {
      const months: Record<string, string> = {
        jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06",
        jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12",
      };
      const m = months[dateMatch[2].toLowerCase().substring(0, 3)] || "01";
      dateStr = `${dateMatch[3]}-${m}-${dateMatch[1].padStart(2, "0")}`;
    }

    results.push({
      id: generateId(company, headline),
      company,
      ticker,
      headline,
      date: dateStr,
      time: timeText,
      category: extractCategory(headline),
      url: fullUrl,
      source: "Investegate (RNS)",
      correctionType,
    });
  });

  return results;
}

const FETCH_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  Accept:
    "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
};

async function fetchCorrectionDetail(
  url: string
): Promise<CorrectionDetail | null> {
  try {
    const response = await fetch(url, {
      headers: FETCH_HEADERS,
      signal: AbortSignal.timeout(15000),
      redirect: "follow",
    });
    if (!response.ok) return null;

    const html = await response.text();
    const $ = cheerio.load(html);

    // 1. Extract AI summary if available
    let summary = "";
    const mainContent = $(".col-md-8").first();
    if (mainContent.length) {
      const fullText = mainContent.text();
      // AI summary appears between "Summary by AI BETA" and "Disclaimer*"
      const summaryMatch = fullText.match(
        /Summary by AI\s*BETA\s*Close\s*X\s*([\s\S]*?)Disclaimer\*/i
      );
      if (summaryMatch) {
        summary = summaryMatch[1].trim().replace(/\s+/g, " ");
      }
    }

    // 2. Extract announcement body text
    let bodyText = "";
    const bodySelectors = [
      ".fnw-announcement",
      ".rns-announcement",
      ".announcement-body",
    ];
    for (const sel of bodySelectors) {
      const el = $(sel);
      if (el.length) {
        el.find("style, script").remove();
        bodyText = el.text().trim();
        break;
      }
    }

    if (!bodyText && mainContent.length) {
      mainContent.find("[id^='div-gpt'], style, script, nav").remove();
      bodyText = mainContent.text().trim();
    }

    // Clean CSS noise from body
    bodyText = bodyText
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\{[^}]*\}/g, "")
      .replace(/\n{3,}/g, "\n\n")
      .replace(/[ \t]{2,}/g, " ")
      .trim();

    // 3. Extract correction-specific patterns
    let originalText: string | undefined;
    let correctedText: string | undefined;

    // Pattern: "should have read X" / "should read X"
    const shouldRead = bodyText.match(
      /should\s+(?:have\s+)?read[:\s]+["']?(.+?)["']?(?:\.|$)/im
    );
    if (shouldRead) correctedText = shouldRead[1].trim();

    // Pattern: "incorrectly stated/reported/shown as X"
    const incorrectly = bodyText.match(
      /incorrectly\s+(?:stated|reported|shown|read)\s+(?:as\s+)?["']?(.+?)["']?(?:\.\s|,\s|$)/im
    );
    if (incorrectly) originalText = incorrectly[1].trim();

    // Pattern: "was stated/reported as X"
    if (!originalText) {
      const statedAs = bodyText.match(
        /was\s+(?:stated|reported|shown)\s+as\s+["']?(.+?)["']?(?:\.\s|,\s|$)/im
      );
      if (statedAs) originalText = statedAs[1].trim();
    }

    // Pattern: "amended/changed/corrected from X to Y"
    const fromTo = bodyText.match(
      /(?:amended|changed|corrected)\s+from\s+["']?(.+?)["']?\s+to\s+["']?(.+?)["']?(?:\.|,|$)/im
    );
    if (fromTo) {
      originalText = fromTo[1].trim();
      correctedText = fromTo[2].trim();
    }

    // Pattern: "the correct X is/was Y"
    if (!correctedText) {
      const correctIs = bodyText.match(
        /the\s+correct\s+\w+\s+(?:is|are|was|were)\s+["']?(.+?)["']?(?:\.|,|$)/im
      );
      if (correctIs) correctedText = correctIs[1].trim();
    }

    // Pattern: "replaced by/with X"
    if (!correctedText) {
      const replacedBy = bodyText.match(
        /replaced\s+(?:by|with)\s+["']?(.+?)["']?(?:\.|,|$)/im
      );
      if (replacedBy) correctedText = replacedBy[1].trim();
    }

    // Pattern: "read 'X' instead of 'Y'"
    const insteadOf = bodyText.match(
      /read\s+["'](.+?)["']\s+instead\s+of\s+["'](.+?)["']/im
    );
    if (insteadOf) {
      originalText = insteadOf[2].trim();
      correctedText = insteadOf[1].trim();
    }

    // If no specific patterns found, use the AI summary or first meaningful paragraph
    if (!summary && !originalText && !correctedText) {
      // Use first 500 chars of body as excerpt-based summary
      const lines = bodyText.split("\n").filter((l) => l.trim().length > 20);
      summary = lines.slice(0, 5).join(" ").substring(0, 500);
    }

    // Truncate body excerpt to keep storage reasonable
    const bodyExcerpt = bodyText.substring(0, 1000);

    return {
      summary: summary || "Detail page fetched but no AI summary available.",
      bodyExcerpt,
      originalText,
      correctedText,
      fetchedAt: new Date().toISOString(),
    };
  } catch (error) {
    console.error(`Error fetching detail for ${url}:`, error);
    return null;
  }
}

export async function scrapeLatest(): Promise<ScrapeResult> {
  const announcements: RnsAnnouncement[] = [];
  let totalScraped = 0;

  const fetchOpts = {
    headers: FETCH_HEADERS,
    signal: AbortSignal.timeout(15000),
  };

  // Scrape both the default Investegate page and the RNS-filtered page
  const urls = [
    "https://www.investegate.co.uk",
    "https://www.investegate.co.uk?source=RNS",
  ];

  for (const url of urls) {
    try {
      const response = await fetch(url, fetchOpts);
      if (!response.ok) continue;
      const html = await response.text();
      const trCount = (html.match(/<tr/g) || []).length;
      totalScraped += trCount;
      const found = parseInvestegatePage(html);
      announcements.push(...found);
    } catch (error) {
      console.error(`Error scraping ${url}:`, error);
    }
  }

  // Deduplicate
  const seen = new Set<string>();
  const deduplicated = announcements.filter((a) => {
    const key = `${a.company.toLowerCase()}-${a.headline.toLowerCase().replace(/\.{3}$/, "")}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  // Fetch correction details for each new announcement
  for (const announcement of deduplicated) {
    if (announcement.url && !announcement.url.endsWith("investegate.co.uk")) {
      console.log(`Fetching detail for: ${announcement.headline}`);
      const detail = await fetchCorrectionDetail(announcement.url);
      if (detail) {
        announcement.correctionDetail = detail;
      }
    }
  }

  // Merge into persistent store
  const { added, total } = await mergeAnnouncements(deduplicated);

  // Load full store for response
  const store = await loadStore();

  return {
    announcements: store.announcements,
    totalScraped,
    matchesFound: total,
    scrapedAt: new Date().toISOString(),
    source: `Investegate (${added} new, ${total} total)`,
  };
}

async function resolveAnnouncementUrl(
  company: string,
  headline: string,
  ticker: string
): Promise<string | null> {
  try {
    // Try searching Investegate company page for matching announcement
    const companySlug = company
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "");
    const tickerPart = ticker ? `--${ticker.toLowerCase()}` : "";
    const companyPageUrl = `https://www.investegate.co.uk/company/${ticker || companySlug}`;

    console.log(`  Searching for URL at: ${companyPageUrl}`);
    const response = await fetch(companyPageUrl, {
      headers: FETCH_HEADERS,
      signal: AbortSignal.timeout(15000),
      redirect: "follow",
    });
    if (!response.ok) return null;

    const html = await response.text();
    const $ = cheerio.load(html);

    // Normalise headline for fuzzy matching
    const normHeadline = headline
      .toLowerCase()
      .replace(/[^a-z0-9]/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    let bestHref: string | null = null;
    let bestScore = 0;

    $("a").each((_: number, el: any) => {
      const linkText = $(el).text().trim();
      const href = $(el).attr("href") || "";
      if (!href || !linkText) return;
      // Only consider announcement-like links
      if (!href.includes("/announcement/") && !href.includes("/rns/")) return;

      const normLink = linkText
        .toLowerCase()
        .replace(/[^a-z0-9]/g, " ")
        .replace(/\s+/g, " ")
        .trim();

      // Check if the headline words appear in the link text
      const headlineWords = normHeadline.split(" ").filter((w) => w.length > 2);
      const matchingWords = headlineWords.filter((w) => normLink.includes(w));
      const score = matchingWords.length / Math.max(headlineWords.length, 1);

      if (score > bestScore && score >= 0.5) {
        bestScore = score;
        bestHref = href.startsWith("http")
          ? href
          : `https://www.investegate.co.uk${href}`;
      }
    });

    if (bestHref) {
      console.log(`  Resolved URL (score ${bestScore.toFixed(2)}): ${bestHref}`);
    }
    return bestHref;
  } catch (error) {
    console.error(`  Error resolving URL for ${company}:`, error);
    return null;
  }
}

export async function fetchDetailsForStored(): Promise<number> {
  const store = await loadStore();
  let fetched = 0;
  let dirty = false;

  for (const a of store.announcements) {
    if (a.correctionDetail) continue;

    let url = a.url;
    const isPlaceholder = !url || url === "https://www.investegate.co.uk";

    // Try to resolve a real URL if we only have the placeholder
    if (isPlaceholder) {
      console.log(`Resolving URL for: ${a.headline} (${a.company})`);
      const resolved = await resolveAnnouncementUrl(
        a.company,
        a.headline,
        a.ticker
      );
      if (resolved) {
        url = resolved;
        a.url = resolved;
        dirty = true;
      } else {
        console.log(`  Could not resolve URL, skipping`);
        continue;
      }
      // Small delay to be polite
      await new Promise((r) => setTimeout(r, 300));
    }

    console.log(`Fetching detail for: ${a.headline}`);
    const detail = await fetchCorrectionDetail(url);
    if (detail) {
      a.correctionDetail = detail;
      fetched++;
      dirty = true;
    }

    // Save incrementally so progress isn't lost on timeout
    if (dirty) {
      await saveStore(store);
      dirty = false;
    }

    // Small delay to be polite to the server
    await new Promise((r) => setTimeout(r, 300));
  }

  return fetched;
}

export async function getStoredResults(): Promise<ScrapeResult> {
  const store = await loadStore();
  return {
    announcements: store.announcements,
    totalScraped: 0,
    matchesFound: store.announcements.length,
    scrapedAt: store.lastScrapedAt || new Date().toISOString(),
    source: `Stored (${store.totalScrapeRuns} scrape runs)`,
  };
}

function extractCategory(headline: string): string {
  const lower = headline.toLowerCase();
  if (lower.includes("result") || lower.includes("earnings"))
    return "Results";
  if (lower.includes("trading update") || lower.includes("trading statement"))
    return "Trading Update";
  if (lower.includes("director") || lower.includes("board") || lower.includes("pdmr"))
    return "Director/Board";
  if (lower.includes("placing") || lower.includes("share") || lower.includes("holding") || lower.includes("voting"))
    return "Share Capital";
  if (lower.includes("acquisition") || lower.includes("disposal"))
    return "M&A";
  if (lower.includes("dividend")) return "Dividend";
  if (lower.includes("agm") || lower.includes("general meeting"))
    return "Meeting";
  if (lower.includes("contract") || lower.includes("award"))
    return "Contract";
  if (lower.includes("block listing"))
    return "Block Listing";
  return "Other";
}
