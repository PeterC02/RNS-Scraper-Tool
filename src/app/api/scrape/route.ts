import { NextRequest, NextResponse } from "next/server";
import { scrapeLatest, getStoredResults, fetchDetailsForStored } from "@/lib/scraper";
import { LeadCompany, DashboardStats, RnsAnnouncement } from "@/lib/types";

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
  }

  return Array.from(companyMap.values()).sort(
    (a, b) => b.correctionCount - a.correctionCount
  );
}

function buildStats(
  announcements: RnsAnnouncement[],
  leads: LeadCompany[]
): DashboardStats {
  const today = new Date().toISOString().split("T")[0];
  const todayCorrections = announcements.filter(
    (a) => a.date === today
  ).length;

  return {
    totalCorrections: announcements.length,
    uniqueCompanies: leads.length,
    todayCorrections,
    mostFrequentOffender: leads.length > 0 ? leads[0].company : "N/A",
  };
}

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const action = searchParams.get("action") || "scrape";

  try {
    // action=fetch-details fetches announcement details for stored items missing them
    if (action === "fetch-details") {
      const fetched = await fetchDetailsForStored();
      const result = await getStoredResults();
      const leads = buildLeadList(result.announcements);
      const stats = buildStats(result.announcements, leads);
      return NextResponse.json({
        success: true,
        data: {
          announcements: result.announcements,
          leads,
          stats,
          meta: {
            totalScraped: 0,
            matchesFound: result.matchesFound,
            scrapedAt: result.scrapedAt,
            source: `Fetched details for ${fetched} announcements`,
          },
        },
      });
    }

    // action=stored returns cached results without scraping
    // action=scrape (default) scrapes live + merges with stored
    const result =
      action === "stored"
        ? await getStoredResults()
        : await scrapeLatest();

    const leads = buildLeadList(result.announcements);
    const stats = buildStats(result.announcements, leads);

    return NextResponse.json({
      success: true,
      data: {
        announcements: result.announcements,
        leads,
        stats,
        meta: {
          totalScraped: result.totalScraped,
          matchesFound: result.matchesFound,
          scrapedAt: result.scrapedAt,
          source: result.source,
        },
      },
    });
  } catch (error) {
    console.error("Scrape error:", error);
    return NextResponse.json(
      {
        success: false,
        error: "Failed to scrape RNS announcements",
        details: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}
