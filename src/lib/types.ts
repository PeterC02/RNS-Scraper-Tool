export interface CorrectionDetail {
  summary: string;
  bodyExcerpt: string;
  originalText?: string;
  correctedText?: string;
  fetchedAt: string;
}

export interface RnsAnnouncement {
  id: string;
  company: string;
  ticker: string;
  headline: string;
  date: string;
  time: string;
  category: string;
  url: string;
  source: string;
  correctionType: "Correction" | "Replacement" | "Amendment";
  correctionDetail?: CorrectionDetail;
}

export interface ScrapeResult {
  announcements: RnsAnnouncement[];
  totalScraped: number;
  matchesFound: number;
  scrapedAt: string;
  source: string;
}

export interface LeadCompany {
  company: string;
  ticker: string;
  correctionCount: number;
  corrections: RnsAnnouncement[];
  lastCorrectionDate: string;
  correctionTypes: string[];
}

export interface DashboardStats {
  totalCorrections: number;
  uniqueCompanies: number;
  todayCorrections: number;
  mostFrequentOffender: string;
}
