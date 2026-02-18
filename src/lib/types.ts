export interface CorrectionDetail {
  summary: string;
  bodyExcerpt: string;
  originalText?: string;
  correctedText?: string;
  errorType?: string;
  originalFilingDate?: string;
  isVerifiedCorrection: boolean;
  fetchedAt: string;
}

export interface AuditFirmInfo {
  auditFirm: string;
  companiesHouseUrl: string;
  companyNumber: string;
  lookupDate: string;
  accountsDate?: string;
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
  correctionType: "Correction";
  correctionDetail?: CorrectionDetail;
  auditFirm?: AuditFirmInfo;
  isCaseStudy?: boolean;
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
  auditFirm?: AuditFirmInfo;
}

export interface AuditFirmSummary {
  auditFirm: string;
  correctionCount: number;
  clientCount: number;
  clients: LeadCompany[];
}

export interface DashboardStats {
  totalCorrections: number;
  uniqueCompanies: number;
  todayCorrections: number;
  mostFrequentOffender: string;
  auditFirmCount: number;
  topAuditFirm: string;
}
