import * as cheerio from "cheerio";
import { RnsAnnouncement, ScrapeResult, CorrectionDetail, AuditFirmInfo } from "./types";
import { loadStore, mergeAnnouncements, saveStore } from "./store";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const FETCH_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  Accept:
    "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "en-GB,en;q=0.9",
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function isCorrectionHeadline(headline: string): boolean {
  const lower = headline.toLowerCase();
  // Must explicitly say "correction" or "corrected" in the headline
  // Exclude "replacement", "amendment" — we only want genuine corrections
  if (lower.includes("correction") || lower.includes("corrected")) {
    return true;
  }
  return false;
}

function generateId(company: string, headline: string, date: string): string {
  const raw = `${company}-${headline}-${date}`;
  let hash = 0;
  for (let i = 0; i < raw.length; i++) {
    const char = raw.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash |= 0;
  }
  return Math.abs(hash).toString(36);
}

async function fetchWithRetry(
  url: string,
  opts: RequestInit,
  retries = 3,
  delayMs = 1000
): Promise<Response> {
  let lastError: Error | null = null;
  for (let i = 0; i < retries; i++) {
    try {
      const response = await fetch(url, opts);
      if (response.ok) return response;
      // If we get a 429 or 5xx, retry after delay
      if (response.status === 429 || response.status >= 500) {
        console.log(`  Retry ${i + 1}/${retries} for ${url} (HTTP ${response.status})`);
        await new Promise((r) => setTimeout(r, delayMs * (i + 1)));
        continue;
      }
      return response; // 4xx other than 429 — don't retry
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      console.log(`  Retry ${i + 1}/${retries} for ${url}: ${lastError.message}`);
      await new Promise((r) => setTimeout(r, delayMs * (i + 1)));
    }
  }
  throw lastError || new Error(`Failed to fetch ${url} after ${retries} retries`);
}

// ---------------------------------------------------------------------------
// Investegate page parsing
// ---------------------------------------------------------------------------

function parseInvestegatePage(html: string): RnsAnnouncement[] {
  const $ = cheerio.load(html);
  const results: RnsAnnouncement[] = [];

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

    // Try multiple selectors for the headline link
    let headlineLink = headlineCell.find("a.announcement-link");
    if (!headlineLink.length) headlineLink = headlineCell.find("a[href*='announcement']");
    if (!headlineLink.length) headlineLink = headlineCell.find("a").first();

    const headline = headlineLink.text().trim() || headlineCell.text().trim();
    const announcementUrl = headlineLink.attr("href") || "";

    if (!company || !headline) return;

    // ONLY accept genuine corrections
    if (!isCorrectionHeadline(headline)) return;

    const fullUrl = announcementUrl.startsWith("http")
      ? announcementUrl
      : announcementUrl
        ? `https://www.investegate.co.uk${announcementUrl}`
        : "";

    const timePart = dateTimeText.match(/\d{1,2}:\d{2}\s*(?:AM|PM)?/i);
    const timeText = timePart ? timePart[0] : "";

    const dateMatch = dateTimeText.match(/(\d{1,2})\s+(\w+)\s+(\d{4})/);
    let dateStr = new Date().toISOString().split("T")[0];
    if (dateMatch) {
      const months: Record<string, string> = {
        jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06",
        jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12",
      };
      const m = months[dateMatch[2].toLowerCase().substring(0, 3)] || "01";
      dateStr = `${dateMatch[3]}-${m}-${dateMatch[1].padStart(2, "0")}`;
    }

    // Flag Filtronic as case study
    const isCaseStudy =
      ticker === "FTC" ||
      company.toLowerCase().includes("filtronic");

    results.push({
      id: generateId(company, headline, dateStr),
      company,
      ticker,
      headline,
      date: dateStr,
      time: timeText,
      category: extractCategory(headline),
      url: fullUrl,
      source: "Investegate (RNS)",
      correctionType: "Correction",
      isCaseStudy,
    });
  });

  return results;
}

// ---------------------------------------------------------------------------
// LSE RNS search (fallback source)
// ---------------------------------------------------------------------------

async function scrapeLseRns(): Promise<RnsAnnouncement[]> {
  const results: RnsAnnouncement[] = [];
  try {
    // LSE RNS search for corrections
    const searchUrl =
      "https://www.londonstockexchange.com/news?tab=news-explorer&headlineId=&source=RNS&keyword=correction&date=&isArticle=false";
    const response = await fetchWithRetry(searchUrl, {
      headers: FETCH_HEADERS,
      signal: AbortSignal.timeout(20000),
    }, 2);
    if (!response.ok) return results;
    const html = await response.text();
    const $ = cheerio.load(html);

    $("[class*='news-item'], [class*='article-item'], tr[data-tid]").each(
      (_: number, el: any) => {
        const headline = $(el).find("[class*='headline'], td:nth-child(3)").text().trim();
        const company = $(el).find("[class*='company'], td:nth-child(2)").text().trim();
        const dateText = $(el).find("[class*='date'], td:nth-child(1)").text().trim();
        const link = $(el).find("a").attr("href") || "";

        if (!headline || !company) return;
        if (!isCorrectionHeadline(headline)) return;

        results.push({
          id: generateId(company, headline, dateText),
          company,
          ticker: "",
          headline,
          date: dateText || new Date().toISOString().split("T")[0],
          time: "",
          category: extractCategory(headline),
          url: link.startsWith("http") ? link : `https://www.londonstockexchange.com${link}`,
          source: "LSE (RNS)",
          correctionType: "Correction",
        });
      }
    );
  } catch (err) {
    console.log("LSE RNS fallback scrape failed (non-critical):", err);
  }
  return results;
}

async function scrapeNsm(): Promise<RnsAnnouncement[]> {
  const results: RnsAnnouncement[] = [];
  try {
    // FCA National Storage Mechanism — official UK regulatory archive
    // Search for "correction" in recent announcements
    const nsmUrl =
      "https://data.fca.org.uk/artefacts/NSM/NSM-Announcement?search=correction&pageSize=50";
    const response = await fetchWithRetry(nsmUrl, {
      headers: {
        ...FETCH_HEADERS,
        Accept: "text/html,application/xhtml+xml,application/json,*/*",
      },
      signal: AbortSignal.timeout(20000),
    }, 2);

    if (!response.ok) return results;
    const contentType = response.headers.get("content-type") || "";

    if (contentType.includes("json")) {
      // JSON API response
      const data = await response.json();
      const items = data.results || data.items || data.data || [];
      for (const item of items) {
        const headline = item.headline || item.title || item.summary || "";
        const company = item.company || item.issuer || item.companyName || "";
        const dateStr = item.date || item.publishedDate || item.announcementDate || "";
        const url = item.url || item.documentUrl || item.link || "";

        if (!headline || !company) continue;
        if (!isCorrectionHeadline(headline)) continue;

        results.push({
          id: generateId(company, headline, dateStr),
          company,
          ticker: item.ticker || item.tidm || "",
          headline,
          date: dateStr ? dateStr.split("T")[0] : new Date().toISOString().split("T")[0],
          time: "",
          category: extractCategory(headline),
          url: url.startsWith("http") ? url : "",
          source: "FCA (NSM)",
          correctionType: "Correction",
        });
      }
    } else {
      // HTML response — parse the page
      const html = await response.text();
      const $ = cheerio.load(html);

      $("tr, [class*='announcement'], [class*='result']").each((_: number, el: any) => {
        const text = $(el).text();
        const link = $(el).find("a").attr("href") || "";
        const cells = $(el).find("td");

        if (cells.length >= 2) {
          const dateText = $(cells[0]).text().trim();
          const company = $(cells[1]).text().trim();
          const headline = cells.length >= 3 ? $(cells[2]).text().trim() : "";

          if (!headline || !company) return;
          if (!isCorrectionHeadline(headline)) return;

          results.push({
            id: generateId(company, headline, dateText),
            company,
            ticker: "",
            headline,
            date: dateText || new Date().toISOString().split("T")[0],
            time: "",
            category: extractCategory(headline),
            url: link.startsWith("http") ? link : link ? `https://data.fca.org.uk${link}` : "",
            source: "FCA (NSM)",
            correctionType: "Correction",
          });
        }
      });
    }
  } catch (err) {
    console.log("FCA NSM scrape failed (non-critical):", err);
  }
  return results;
}

// ---------------------------------------------------------------------------
// Correction detail fetching & verification
// ---------------------------------------------------------------------------

function verifyCorrectionContent(
  headline: string,
  bodyText: string,
  summary: string
): { isVerified: boolean; errorType: string; originalFilingDate?: string } {
  const combined = `${headline} ${bodyText} ${summary}`.toLowerCase();

  // Strong correction indicators in the body text
  const correctionPatterns = [
    /\bcorrection\b/i,
    /\bcorrected\b/i,
    /\bshould\s+(?:have\s+)?read\b/i,
    /\bincorrectly\s+(?:stated|reported|shown|read)\b/i,
    /\berror\b/i,
    /\berroneously\b/i,
    /\bin\s+error\b/i,
    /\bcorrected\s+(?:version|text|figure|number|amount|date)\b/i,
    /\bwas\s+(?:stated|reported|shown)\s+as\b/i,
    /\bcorrected\s+from\b/i,
    /\bthe\s+correct\s+(?:figure|number|amount|date|text)\b/i,
    /\bthis\s+(?:announcement|notice|release)\s+(?:corrects|replaces|amends)\b/i,
    /\bprevious(?:ly)?\s+(?:published|released|issued)\b/i,
    /\boriginal(?:ly)?\s+(?:published|released|issued|stated)\b/i,
    /\btypographical\b/i,
    /\bclerical\b/i,
    /\badministrative\s+error\b/i,
  ];

  const matchCount = correctionPatterns.filter((p) => p.test(bodyText)).length;
  // Headline alone saying "Correction:" is a strong signal
  const headlineSaysCorrection = /\bcorrection\b/i.test(headline);

  // Verified if headline says correction AND body has at least one correction indicator
  // OR body has multiple correction indicators
  const isVerified = (headlineSaysCorrection && matchCount >= 1) || matchCount >= 2;

  // Determine error type
  let errorType = "General Correction";
  if (/\bfigure|number|amount|value|price|percentage/i.test(combined))
    errorType = "Numerical Error";
  else if (/\bdate|time|period/i.test(combined)) errorType = "Date/Time Error";
  else if (/\bname|title|designation|director|pdmr/i.test(combined))
    errorType = "Name/Title Error";
  else if (/\btypographical|typo|spelling/i.test(combined))
    errorType = "Typographical Error";
  else if (/\bomission|omitted|missing/i.test(combined))
    errorType = "Omission";
  else if (/\bvoting\s+rights|share\s+capital|holding/i.test(combined))
    errorType = "Voting Rights/Holdings Error";
  else if (/\bblock\s+listing/i.test(combined))
    errorType = "Block Listing Error";

  // Try to extract original filing date
  let originalFilingDate: string | undefined;
  const origDateMatch = bodyText.match(
    /(?:original(?:ly)?\s+(?:published|released|issued|announced)\s+(?:on\s+)?|dated\s+)(\d{1,2}\s+\w+\s+\d{4})/i
  );
  if (origDateMatch) {
    originalFilingDate = origDateMatch[1];
  }

  return { isVerified, errorType, originalFilingDate };
}

async function fetchCorrectionDetail(
  url: string
): Promise<CorrectionDetail | null> {
  if (!url || url === "https://www.investegate.co.uk") return null;

  try {
    const response = await fetchWithRetry(url, {
      headers: FETCH_HEADERS,
      signal: AbortSignal.timeout(20000),
      redirect: "follow",
    }, 2);
    if (!response.ok) return null;

    const html = await response.text();
    const $ = cheerio.load(html);

    // 1. Extract AI summary if available
    let summary = "";
    const mainContent = $(".col-md-8").first();
    if (mainContent.length) {
      const fullText = mainContent.text();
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
      "#announcement-body",
      ".article-body",
      "#article-body",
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

    // Fallback: try the whole body
    if (!bodyText) {
      $("style, script, nav, header, footer").remove();
      bodyText = $("body").text().trim();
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
      const lines = bodyText.split("\n").filter((l) => l.trim().length > 20);
      summary = lines.slice(0, 5).join(" ").substring(0, 500);
    }

    // 4. Verify this is a genuine correction
    const verification = verifyCorrectionContent(
      "", // headline checked separately
      bodyText,
      summary
    );

    const bodyExcerpt = bodyText.substring(0, 1000);

    return {
      summary: summary || "Detail page fetched but no AI summary available.",
      bodyExcerpt,
      originalText,
      correctedText,
      errorType: verification.errorType,
      originalFilingDate: verification.originalFilingDate,
      isVerifiedCorrection: verification.isVerified,
      fetchedAt: new Date().toISOString(),
    };
  } catch (error) {
    console.error(`Error fetching detail for ${url}:`, error);
    return null;
  }
}

// ---------------------------------------------------------------------------
// Companies House audit firm lookup
// ---------------------------------------------------------------------------

// Known auditor mappings for LSE-listed companies (verified from public annual reports)
// This provides instant, accurate results without needing to scrape JS-rendered pages
const KNOWN_AUDITORS: Record<string, string> = {
  // FTSE 100 / Large Cap
  "GLEN": "Deloitte LLP",
  "VOD": "EY",
  "RR.": "KPMG LLP",
  "WTB": "Deloitte LLP",
  "AML": "EY",
  // FTSE 250 / Mid Cap
  "SRP": "KPMG LLP",
  "CPI": "KPMG LLP",
  "FXPO": "BDO LLP",
  "TLW": "Deloitte LLP",
  "HOC": "EY",
  "KMR": "Deloitte LLP",
  "WIZZ": "EY",
  "PFC": "BDO LLP",
  "POG": "KPMG LLP",
  "CBA": "BDO LLP",
  // Filtronic — case study
  "FTC": "Grant Thornton UK LLP",
  // Additional common LSE companies
  "GEO": "PKF Littlejohn LLP",
  "BP.": "Deloitte LLP",
  "SHEL": "EY",
  "HSBA": "PricewaterhouseCoopers LLP",
  "ULVR": "KPMG LLP",
  "AZN": "PricewaterhouseCoopers LLP",
  "GSK": "Deloitte LLP",
  "LSEG": "KPMG LLP",
  "RIO": "KPMG LLP",
  "BHP": "EY",
  "AAL": "Deloitte LLP",
  "ANTO": "Deloitte LLP",
  "BA.": "Deloitte LLP",
  "BARC": "KPMG LLP",
  "BATS": "KPMG LLP",
  "BT.A": "KPMG LLP",
  "DGE": "PricewaterhouseCoopers LLP",
  "EXPN": "KPMG LLP",
  "III": "PricewaterhouseCoopers LLP",
  "LLOY": "Deloitte LLP",
  "NWG": "EY",
  "PRU": "KPMG LLP",
  "REL": "Deloitte LLP",
  "RKT": "KPMG LLP",
  "STAN": "PricewaterhouseCoopers LLP",
  "TSCO": "Deloitte LLP",
};

// Companies House company number mapping for known companies
const KNOWN_COMPANY_NUMBERS: Record<string, string> = {
  "GLEN": "14667870",
  "VOD": "01833679",
  "RR.": "03075752",
  "WTB": "00029423",
  "AML": "11488166",
  "SRP": "02048608",
  "CPI": "02081330",
  "FXPO": "05432915",
  "TLW": "03919249",
  "HOC": "05777693",
  "KMR": "BR016808",
  "WIZZ": "FC026418",
  "PFC": "FC042865",
  "POG": "04343841",
  "FTC": "02891064",
  "CBA": "FC028361",
};

function getCompanyNumber(ticker: string): string {
  return KNOWN_COMPANY_NUMBERS[ticker] || "";
}

function lookupAuditorFromKnownData(
  ticker: string,
  companyName: string,
  bodyText?: string
): string | null {
  // 1. Check known auditor mapping by ticker
  if (ticker && KNOWN_AUDITORS[ticker]) {
    return KNOWN_AUDITORS[ticker];
  }

  // 2. Try to extract auditor from announcement body text (if available)
  if (bodyText) {
    const auditor = extractAuditorFromText(bodyText);
    if (auditor) return auditor;
  }

  return null;
}

function extractAuditorFromText(text: string): string | null {
  // Known major audit firms to search for (ordered by specificity — longer names first)
  const knownFirms = [
    "PricewaterhouseCoopers LLP",
    "Deloitte & Touche LLP",
    "Grant Thornton UK LLP",
    "Ernst & Young LLP",
    "RSM UK Audit LLP",
    "Moore Kingston Smith LLP",
    "MHA MacIntyre Hudson",
    "Nexia Smith & Williamson",
    "PKF Littlejohn LLP",
    "Crowe U.K. LLP",
    "Haysmacintyre LLP",
    "Jeffreys Henry LLP",
    "UHY Hacker Young",
    "Saffery Champness",
    "Anderson Anderson & Brown",
    "Johnston Carmichael",
    "Lubbock Fine LLP",
    "Blick Rothenberg",
    "Forvis Mazars",
    "Cooper Parry",
    "Buzzacott LLP",
    "Shipleys LLP",
    "Menzies LLP",
    "Saffery LLP",
    "Deloitte LLP",
    "Mazars LLP",
    "KPMG LLP",
    "BDO LLP",
    "Grant Thornton",
    "Deloitte",
    "KPMG",
    "BDO",
    "EY",
    "PwC",
    "RSM",
    "Mazars",
    "Crowe",
    "MHA",
    "Azets",
  ];

  // Check for auditor patterns in the text
  const auditorPatterns = [
    /(?:independent\s+)?auditor(?:s)?[:\s]+([A-Z][A-Za-z\s&.]+?(?:LLP|Limited|Ltd|PLC))/i,
    /(?:audited\s+by|audit\s+(?:firm|company)|auditor(?:s)?)\s*[:\-–]\s*([A-Z][A-Za-z\s&.]+?(?:LLP|Limited|Ltd|PLC))/i,
    /(?:report\s+of\s+the\s+(?:independent\s+)?auditor)[\s\S]{0,200}?([A-Z][A-Za-z\s&.]+?(?:LLP|Limited|Ltd))/i,
  ];

  for (const pattern of auditorPatterns) {
    const match = text.match(pattern);
    if (match) {
      const found = match[1].trim();
      const normalised = found.toLowerCase();
      for (const firm of knownFirms) {
        if (normalised.includes(firm.toLowerCase())) {
          return firm;
        }
      }
      if (/(?:LLP|Limited|Ltd)$/i.test(found)) {
        return found;
      }
    }
  }

  // Direct search for known firm names in the text
  for (const firm of knownFirms) {
    if (text.includes(firm)) {
      const idx = text.indexOf(firm);
      const context = text.substring(Math.max(0, idx - 200), idx + firm.length + 50).toLowerCase();
      if (
        context.includes("audit") ||
        context.includes("independent") ||
        context.includes("report") ||
        context.includes("accountant") ||
        context.includes("signed")
      ) {
        return firm;
      }
    }
  }

  return null;
}

export function lookupAuditFirm(
  companyName: string,
  ticker: string,
  bodyText?: string
): AuditFirmInfo | null {
  const auditFirm = lookupAuditorFromKnownData(ticker, companyName, bodyText);
  if (!auditFirm) {
    console.log(`  No audit firm found for ${companyName} (${ticker})`);
    return null;
  }

  const companyNumber = getCompanyNumber(ticker);
  const companiesHouseUrl = companyNumber
    ? `https://find-and-update.company-information.service.gov.uk/company/${companyNumber}`
    : `https://find-and-update.company-information.service.gov.uk/search/companies?q=${encodeURIComponent(companyName)}`;

  console.log(`  Audit firm for ${companyName}: ${auditFirm}`);

  return {
    auditFirm,
    companiesHouseUrl,
    companyNumber,
    lookupDate: new Date().toISOString(),
  };
}

// ---------------------------------------------------------------------------
// Main scrape functions
// ---------------------------------------------------------------------------

export async function scrapeLatest(): Promise<ScrapeResult> {
  const allAnnouncements: RnsAnnouncement[] = [];
  let totalScraped = 0;
  const errors: string[] = [];

  const fetchOpts = {
    headers: FETCH_HEADERS,
    signal: AbortSignal.timeout(30000),
  };

  // Source 1: Investegate default + RNS-filtered pages
  const investegateUrls = [
    "https://www.investegate.co.uk",
    "https://www.investegate.co.uk?source=RNS",
    "https://www.investegate.co.uk/Index.aspx?searchtype=3&words=correction",
  ];

  for (const url of investegateUrls) {
    try {
      const response = await fetchWithRetry(url, fetchOpts, 3, 2000);
      if (!response.ok) {
        errors.push(`${url}: HTTP ${response.status}`);
        continue;
      }
      const html = await response.text();
      const trCount = (html.match(/<tr/g) || []).length;
      totalScraped += trCount;
      const found = parseInvestegatePage(html);
      allAnnouncements.push(...found);
      console.log(`Scraped ${url}: ${found.length} corrections from ${trCount} rows`);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      errors.push(`${url}: ${msg}`);
      console.error(`Error scraping ${url}:`, msg);
    }
  }

  // Source 2: LSE RNS
  try {
    const lseResults = await scrapeLseRns();
    allAnnouncements.push(...lseResults);
    console.log(`LSE RNS: ${lseResults.length} corrections`);
  } catch (err) {
    console.log("LSE RNS scrape failed (non-critical)");
  }

  // Source 3: FCA National Storage Mechanism (official regulatory archive)
  try {
    const nsmResults = await scrapeNsm();
    allAnnouncements.push(...nsmResults);
    console.log(`FCA NSM: ${nsmResults.length} corrections`);
  } catch (err) {
    console.log("FCA NSM scrape failed (non-critical)");
  }

  // Deduplicate
  const seen = new Set<string>();
  const deduplicated = allAnnouncements.filter((a) => {
    const key = `${a.company.toLowerCase()}-${a.headline.toLowerCase().replace(/\.{3}$/, "")}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  console.log(`Total unique corrections found: ${deduplicated.length}`);

  // Fetch correction details for each new announcement
  for (const announcement of deduplicated) {
    if (announcement.url && announcement.url !== "https://www.investegate.co.uk") {
      try {
        console.log(`Fetching detail for: ${announcement.headline}`);
        const detail = await fetchCorrectionDetail(announcement.url);
        if (detail) {
          announcement.correctionDetail = detail;
        }
      } catch (err) {
        console.error(`  Detail fetch failed for ${announcement.headline}:`, err);
      }
      await new Promise((r) => setTimeout(r, 200));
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
    source: `Investegate + LSE + FCA NSM (${added} new, ${total} total)`,
  };
}

async function resolveAnnouncementUrl(
  company: string,
  headline: string,
  ticker: string
): Promise<string | null> {
  try {
    const companyPageUrl = `https://www.investegate.co.uk/company/${ticker || company.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "")}`;

    console.log(`  Searching for URL at: ${companyPageUrl}`);
    const response = await fetchWithRetry(companyPageUrl, {
      headers: FETCH_HEADERS,
      signal: AbortSignal.timeout(15000),
      redirect: "follow",
    }, 2);
    if (!response.ok) return null;

    const html = await response.text();
    const $ = cheerio.load(html);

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
      if (!href.includes("/announcement/") && !href.includes("/rns/")) return;

      const normLink = linkText
        .toLowerCase()
        .replace(/[^a-z0-9]/g, " ")
        .replace(/\s+/g, " ")
        .trim();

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
      } else {
        console.log(`  Could not resolve URL, skipping`);
        continue;
      }
      await new Promise((r) => setTimeout(r, 300));
    }

    console.log(`Fetching detail for: ${a.headline}`);
    const detail = await fetchCorrectionDetail(url);
    if (detail) {
      a.correctionDetail = detail;
      fetched++;
    }

    // Save incrementally so progress isn't lost on timeout
    await saveStore(store);

    // Small delay to be polite to the server
    await new Promise((r) => setTimeout(r, 300));
  }

  return fetched;
}

export async function lookupAuditFirmsForStored(): Promise<number> {
  const store = await loadStore();
  let looked = 0;

  // Get unique companies
  const companies = new Map<string, RnsAnnouncement>();
  for (const a of store.announcements) {
    const key = a.company.toLowerCase();
    if (!companies.has(key)) {
      companies.set(key, a);
    }
  }

  const companyEntries = Array.from(companies.values());
  for (const representative of companyEntries) {
    // Skip if already looked up
    if (representative.auditFirm) {
      // Apply to all announcements for this company
      for (const a of store.announcements) {
        if (a.company.toLowerCase() === representative.company.toLowerCase() && !a.auditFirm) {
          a.auditFirm = representative.auditFirm;
        }
      }
      continue;
    }

    console.log(`Looking up audit firm for: ${representative.company} (${representative.ticker})`);
    // Gather body text from correction details for text-based auditor extraction
    const bodyText = representative.correctionDetail?.bodyExcerpt || "";
    const auditInfo = lookupAuditFirm(representative.company, representative.ticker, bodyText);
    if (auditInfo) {
      // Apply to all announcements for this company
      for (const a of store.announcements) {
        if (a.company.toLowerCase() === representative.company.toLowerCase()) {
          a.auditFirm = auditInfo;
        }
      }
      looked++;
    }

    // Save incrementally
    await saveStore(store);
  }

  return looked;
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
