import { NextRequest, NextResponse } from "next/server";
import {
  scrapeLatest,
  scrapeDeep,
  getStoredResults,
  fetchDetailsForStored,
  lookupAuditFirmsForStored,
} from "@/lib/scraper";
import {
  LeadCompany,
  DashboardStats,
  AuditFirmSummary,
  RnsAnnouncement,
} from "@/lib/types";

function buildLeadList(announcements: RnsAnnouncement[]): LeadCompany[] {
  const companyMap = new Map<string, LeadCompany>();

  for (const a of announcements) {
    const key = a.company.toLowerCase();
    if (!companyMap.has(key)) {
      companyMap.set(key, {
        company: a.company,
        ticker: a.ticker,
        correctionCount: 0,
        corrections: [],
        lastCorrectionDate: a.date,
        correctionTypes: [],
        auditFirm: a.auditFirm,
      });
    }

    const lead = companyMap.get(key)!;
    lead.correctionCount++;
    lead.corrections.push(a);

    if (a.date > lead.lastCorrectionDate) {
      lead.lastCorrectionDate = a.date;
    }

    if (!lead.correctionTypes.includes(a.correctionType)) {
      lead.correctionTypes.push(a.correctionType);
    }

    // Update audit firm if available
    if (a.auditFirm && !lead.auditFirm) {
      lead.auditFirm = a.auditFirm;
    }
  }

  return Array.from(companyMap.values()).sort(
    (a, b) => b.correctionCount - a.correctionCount
  );
}

function buildAuditFirmSummary(leads: LeadCompany[]): AuditFirmSummary[] {
  const firmMap = new Map<string, AuditFirmSummary>();

  for (const lead of leads) {
    const firmName = lead.auditFirm?.auditFirm || "Unknown";
    if (!firmMap.has(firmName)) {
      firmMap.set(firmName, {
        auditFirm: firmName,
        correctionCount: 0,
        clientCount: 0,
        clients: [],
      });
    }
    const summary = firmMap.get(firmName)!;
    summary.correctionCount += lead.correctionCount;
    summary.clientCount++;
    summary.clients.push(lead);
  }

  return Array.from(firmMap.values()).sort(
    (a, b) => b.correctionCount - a.correctionCount
  );
}

function buildStats(
  announcements: RnsAnnouncement[],
  leads: LeadCompany[],
  auditFirms: AuditFirmSummary[]
): DashboardStats {
  const today = new Date().toISOString().split("T")[0];
  const todayCorrections = announcements.filter(
    (a) => a.date === today
  ).length;

  const knownFirms = auditFirms.filter((f) => f.auditFirm !== "Unknown");

  return {
    totalCorrections: announcements.length,
    uniqueCompanies: leads.length,
    todayCorrections,
    mostFrequentOffender: leads.length > 0 ? leads[0].company : "N/A",
    auditFirmCount: knownFirms.length,
    topAuditFirm:
      knownFirms.length > 0
        ? `${knownFirms[0].auditFirm} (${knownFirms[0].correctionCount})`
        : "N/A",
  };
}

function buildResponse(result: {
  announcements: RnsAnnouncement[];
  totalScraped: number;
  matchesFound: number;
  scrapedAt: string;
  source: string;
}) {
  const leads = buildLeadList(result.announcements);
  const auditFirms = buildAuditFirmSummary(leads);
  const stats = buildStats(result.announcements, leads, auditFirms);

  return {
    success: true,
    data: {
      announcements: result.announcements,
      leads,
      auditFirms,
      stats,
      meta: {
        totalScraped: result.totalScraped,
        matchesFound: result.matchesFound,
        scrapedAt: result.scrapedAt,
        source: result.source,
      },
    },
  };
}

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const action = searchParams.get("action") || "scrape";

  try {
    if (action === "fetch-details") {
      const fetched = await fetchDetailsForStored();
      const result = await getStoredResults();
      const resp = buildResponse({
        ...result,
        source: `Fetched details for ${fetched} announcements`,
      });
      return NextResponse.json(resp);
    }

    if (action === "lookup-auditors") {
      const looked = await lookupAuditFirmsForStored();
      const result = await getStoredResults();
      const resp = buildResponse({
        ...result,
        source: `Looked up audit firms for ${looked} companies`,
      });
      return NextResponse.json(resp);
    }

    // action=stored returns cached results without scraping
    // action=scrape (default) scrapes live + merges with stored
    // action=deep-scrape goes back ~200 pages for historical corrections
    let result;
    if (action === "stored") {
      result = await getStoredResults();
    } else if (action === "deep-scrape") {
      result = await scrapeDeep();
    } else {
      result = await scrapeLatest();
    }

    return NextResponse.json(buildResponse(result));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("Scrape error:", message, error);
    // Return stored data on error instead of failing completely
    try {
      const stored = await getStoredResults();
      if (stored.announcements.length > 0) {
        const resp = buildResponse({
          ...stored,
          source: `Stored (scrape had error: ${message})`,
        });
        return NextResponse.json(resp);
      }
    } catch {}

    return NextResponse.json(
      {
        success: false,
        error: message,
      },
      { status: 500 }
    );
  }
}
