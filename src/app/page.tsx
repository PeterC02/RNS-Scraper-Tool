"use client";

import { useState, useCallback, useEffect } from "react";
import {
  Search,
  RefreshCw,
  AlertTriangle,
  Building2,
  TrendingUp,
  Calendar,
  ExternalLink,
  Download,
  ChevronDown,
  ChevronUp,
  Clock,
  FileWarning,
  Target,
  Shield,
  Star,
  BarChart3,
  Users,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type {
  RnsAnnouncement,
  LeadCompany,
  DashboardStats,
  AuditFirmSummary,
} from "@/lib/types";

interface ScrapeResponse {
  success: boolean;
  data?: {
    announcements: RnsAnnouncement[];
    leads: LeadCompany[];
    auditFirms: AuditFirmSummary[];
    stats: DashboardStats;
    meta: {
      totalScraped: number;
      matchesFound: number;
      scrapedAt: string;
      source: string;
    };
  };
  error?: string;
}

type SortField = "correctionCount" | "lastCorrectionDate" | "company";
type TabView = "leads" | "announcements" | "auditFirms";

export default function Dashboard() {
  const [data, setData] = useState<ScrapeResponse["data"] | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingStored, setLoadingStored] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [auditFirmFilter, setAuditFirmFilter] = useState<string>("all");
  const [sortField, setSortField] = useState<SortField>("correctionCount");
  const [sortAsc, setSortAsc] = useState(false);
  const [expandedLead, setExpandedLead] = useState<string | null>(null);
  const [expandedFirm, setExpandedFirm] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabView>("leads");
  const [fetchingDetails, setFetchingDetails] = useState(false);
  const [lookingUpAuditors, setLookingUpAuditors] = useState(false);
  const [deepScraping, setDeepScraping] = useState(false);

  // Load stored results on mount
  const loadStored = useCallback(async () => {
    try {
      const res = await fetch("/api/scrape?action=stored");
      const json: ScrapeResponse = await res.json();
      if (json.success && json.data) setData(json.data);
    } catch {} finally {
      setLoadingStored(false);
    }
  }, []);

  useEffect(() => { loadStored(); }, [loadStored]);

  const handleScrape = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/scrape?action=scrape");
      const json: ScrapeResponse = await res.json();
      if (!json.success) {
        setError(json.error || "Scrape encountered an issue");
      }
      if (json.data) setData(json.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error");
    } finally {
      setLoading(false);
    }
  }, []);

  const handleFetchDetails = useCallback(async () => {
    setFetchingDetails(true);
    setError(null);
    try {
      const res = await fetch("/api/scrape?action=fetch-details");
      const json: ScrapeResponse = await res.json();
      if (!json.success) {
        setError(json.error || "Failed to fetch details");
      }
      if (json.data) setData(json.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error");
    } finally {
      setFetchingDetails(false);
    }
  }, []);

  const handleLookupAuditors = useCallback(async () => {
    setLookingUpAuditors(true);
    setError(null);
    try {
      const res = await fetch("/api/scrape?action=lookup-auditors");
      const json: ScrapeResponse = await res.json();
      if (!json.success) {
        setError(json.error || "Failed to lookup auditors");
      }
      if (json.data) setData(json.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error");
    } finally {
      setLookingUpAuditors(false);
    }
  }, []);

  const handleDeepScrape = useCallback(async () => {
    setDeepScraping(true);
    setError(null);
    try {
      const res = await fetch("/api/scrape?action=deep-scrape");
      const json: ScrapeResponse = await res.json();
      if (!json.success) {
        setError(json.error || "Deep scrape encountered an issue");
      }
      if (json.data) setData(json.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error");
    } finally {
      setDeepScraping(false);
    }
  }, []);

  const anyLoading = loading || fetchingDetails || lookingUpAuditors || deepScraping;

  const filteredLeads = data?.leads
    ?.filter((lead) => {
      const matchesSearch =
        !searchQuery ||
        lead.company.toLowerCase().includes(searchQuery.toLowerCase()) ||
        lead.ticker.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (lead.auditFirm?.auditFirm || "").toLowerCase().includes(searchQuery.toLowerCase());

      const matchesFirm =
        auditFirmFilter === "all" ||
        (lead.auditFirm?.auditFirm || "Unknown") === auditFirmFilter;

      return matchesSearch && matchesFirm;
    })
    .sort((a, b) => {
      let cmp = 0;
      switch (sortField) {
        case "correctionCount":
          cmp = a.correctionCount - b.correctionCount;
          break;
        case "lastCorrectionDate":
          cmp =
            new Date(a.lastCorrectionDate).getTime() -
            new Date(b.lastCorrectionDate).getTime();
          break;
        case "company":
          cmp = a.company.localeCompare(b.company);
          break;
      }
      return sortAsc ? cmp : -cmp;
    });

  const filteredAnnouncements = data?.announcements?.filter((a) => {
    const matchesSearch =
      !searchQuery ||
      a.company.toLowerCase().includes(searchQuery.toLowerCase()) ||
      a.headline.toLowerCase().includes(searchQuery.toLowerCase()) ||
      a.ticker.toLowerCase().includes(searchQuery.toLowerCase());

    const matchesFirm =
      auditFirmFilter === "all" ||
      (a.auditFirm?.auditFirm || "Unknown") === auditFirmFilter;

    return matchesSearch && matchesFirm;
  });

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortAsc(!sortAsc);
    } else {
      setSortField(field);
      setSortAsc(false);
    }
  };

  const exportCSV = () => {
    if (!filteredLeads?.length) return;

    const headers = [
      "Company",
      "Ticker",
      "Audit Firm",
      "Correction Date",
      "Original Filing Date",
      "Type of Error",
      "Companies House Link",
      "Headline",
      "Verified",
      "RNS URL",
    ];

    const rows: string[][] = [];
    for (const lead of filteredLeads) {
      for (const c of lead.corrections) {
        rows.push([
          `"${c.company}"`,
          c.ticker,
          `"${c.auditFirm?.auditFirm || "Unknown"}"`,
          c.date,
          c.correctionDetail?.originalFilingDate || "",
          `"${c.correctionDetail?.errorType || "General Correction"}"`,
          c.auditFirm?.companiesHouseUrl || "",
          `"${c.headline.replace(/"/g, '""')}"`,
          c.correctionDetail?.isVerifiedCorrection ? "Yes" : "Pending",
          c.url,
        ]);
      }
    }

    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const bom = "\uFEFF";
    const blob = new Blob([bom + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `rns-corrections-${auditFirmFilter !== "all" ? auditFirmFilter.replace(/\s+/g, "-") + "-" : ""}${new Date().toISOString().split("T")[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportFirmReport = (firmName: string) => {
    const firmLeads = data?.leads?.filter(
      (l) => (l.auditFirm?.auditFirm || "Unknown") === firmName
    );
    if (!firmLeads?.length) return;

    const headers = [
      "Company",
      "Ticker",
      "Audit Firm",
      "Correction Date",
      "Original Filing Date",
      "Type of Error",
      "Companies House Link",
      "Headline",
      "Verified",
      "RNS URL",
    ];

    const rows: string[][] = [];
    for (const lead of firmLeads) {
      for (const c of lead.corrections) {
        rows.push([
          `"${c.company}"`,
          c.ticker,
          `"${firmName}"`,
          c.date,
          c.correctionDetail?.originalFilingDate || "",
          `"${c.correctionDetail?.errorType || "General Correction"}"`,
          c.auditFirm?.companiesHouseUrl || "",
          `"${c.headline.replace(/"/g, '""')}"`,
          c.correctionDetail?.isVerifiedCorrection ? "Yes" : "Pending",
          c.url,
        ]);
      }
    }

    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const bom = "\uFEFF";
    const blob = new Blob([bom + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `shame-report-${firmName.replace(/\s+/g, "-")}-${new Date().toISOString().split("T")[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const SortIcon = ({ field }: { field: SortField }) => {
    if (sortField !== field)
      return <ChevronDown className="h-3 w-3 opacity-30" />;
    return sortAsc ? (
      <ChevronUp className="h-3 w-3" />
    ) : (
      <ChevronDown className="h-3 w-3" />
    );
  };

  const uniqueAuditFirms = data?.auditFirms
    ?.filter((f) => f.auditFirm !== "Unknown")
    .map((f) => f.auditFirm) || [];

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50">
      {/* Header */}
      <header className="border-b bg-white/80 backdrop-blur-sm sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-lg bg-blue-600 flex items-center justify-center">
                <FileWarning className="h-5 w-5 text-white" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-slate-900">
                  RNS Correction Scraper
                </h1>
                <p className="text-sm text-slate-500">
                  Verified corrections with audit firm cross-reference
                </p>
              </div>
            </div>

            {data?.meta && (
              <div className="hidden md:flex items-center gap-2 text-xs text-slate-500">
                <Clock className="h-3.5 w-3.5" />
                Last scraped:{" "}
                {new Date(data.meta.scrapedAt).toLocaleString()}
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Controls */}
        <div className="bg-white rounded-xl shadow-sm border p-6 mb-6">
          <div className="flex flex-col sm:flex-row gap-4 items-end">
            <div className="flex-1">
              <p className="text-sm text-slate-600">
                Scrapes verified RNS corrections from Investegate, cross-references audit firms via Companies House, and generates per-firm shame reports for sales outreach.
              </p>
            </div>

            <div className="flex gap-2 flex-wrap justify-end">
              <button
                onClick={handleScrape}
                disabled={anyLoading}
                className={cn(
                  "inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-all",
                  anyLoading
                    ? "bg-blue-400 cursor-not-allowed"
                    : "bg-blue-600 hover:bg-blue-700 active:bg-blue-800"
                )}
              >
                <RefreshCw
                  className={cn("h-4 w-4", loading && "animate-spin")}
                />
                {loading ? "Scraping..." : "Scrape RNS"}
              </button>
              <button
                onClick={handleFetchDetails}
                disabled={anyLoading}
                className={cn(
                  "inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold shadow-sm transition-all border",
                  anyLoading
                    ? "bg-slate-100 text-slate-400 cursor-not-allowed"
                    : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50 active:bg-slate-100"
                )}
              >
                <FileWarning
                  className={cn("h-4 w-4", fetchingDetails && "animate-pulse")}
                />
                {fetchingDetails ? "Fetching..." : "Fetch Details"}
              </button>
              <button
                onClick={handleLookupAuditors}
                disabled={anyLoading}
                className={cn(
                  "inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold shadow-sm transition-all border",
                  anyLoading
                    ? "bg-slate-100 text-slate-400 cursor-not-allowed"
                    : "bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50 active:bg-emerald-100"
                )}
              >
                <Shield
                  className={cn("h-4 w-4", lookingUpAuditors && "animate-pulse")}
                />
                {lookingUpAuditors ? "Looking up..." : "Lookup Auditors"}
              </button>
              <button
                onClick={handleDeepScrape}
                disabled={anyLoading}
                className={cn(
                  "inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold shadow-sm transition-all border",
                  anyLoading
                    ? "bg-slate-100 text-slate-400 cursor-not-allowed"
                    : "bg-white text-purple-700 border-purple-200 hover:bg-purple-50 active:bg-purple-100"
                )}
              >
                <Search
                  className={cn("h-4 w-4", deepScraping && "animate-pulse")}
                />
                {deepScraping ? "Deep scraping..." : "Deep Scrape (Historical)"}
              </button>
            </div>
          </div>
        </div>

        {/* Error */}
        {error && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 mb-6 flex items-center gap-3">
            <AlertTriangle className="h-5 w-5 text-amber-500 flex-shrink-0" />
            <div>
              <p className="text-sm font-medium text-amber-800">Notice</p>
              <p className="text-sm text-amber-600">{error}</p>
            </div>
          </div>
        )}

        {/* Empty state */}
        {!data && !loading && !loadingStored && !error && (
          <div className="bg-white rounded-xl shadow-sm border p-16 text-center">
            <Target className="h-12 w-12 text-slate-300 mx-auto mb-4" />
            <h2 className="text-lg font-semibold text-slate-700 mb-2">
              Ready to Scrape
            </h2>
            <p className="text-sm text-slate-500 max-w-md mx-auto mb-6">
              Click &quot;Scrape RNS&quot; to fetch verified corrections from
              Investegate. Only genuine published corrections are captured — no replacements or amendments.
            </p>
          </div>
        )}

        {/* Stats */}
        {data?.stats && (
          <div className="grid grid-cols-2 lg:grid-cols-6 gap-4 mb-6">
            <StatCard
              icon={<AlertTriangle className="h-5 w-5 text-amber-500" />}
              label="Total Corrections"
              value={data.stats.totalCorrections}
              bg="bg-amber-50"
            />
            <StatCard
              icon={<Building2 className="h-5 w-5 text-blue-500" />}
              label="Unique Companies"
              value={data.stats.uniqueCompanies}
              bg="bg-blue-50"
            />
            <StatCard
              icon={<Calendar className="h-5 w-5 text-green-500" />}
              label="Today's Corrections"
              value={data.stats.todayCorrections}
              bg="bg-green-50"
            />
            <StatCard
              icon={<TrendingUp className="h-5 w-5 text-red-500" />}
              label="Top Offender"
              value={data.stats.mostFrequentOffender}
              bg="bg-red-50"
              isText
            />
            <StatCard
              icon={<Shield className="h-5 w-5 text-emerald-500" />}
              label="Audit Firms"
              value={data.stats.auditFirmCount}
              bg="bg-emerald-50"
            />
            <StatCard
              icon={<BarChart3 className="h-5 w-5 text-purple-500" />}
              label="Top Audit Firm"
              value={data.stats.topAuditFirm}
              bg="bg-purple-50"
              isText
            />
          </div>
        )}

        {/* Filters + Tabs */}
        {data && (
          <>
            <div className="bg-white rounded-xl shadow-sm border p-4 mb-6">
              <div className="flex flex-col sm:flex-row gap-4 items-center justify-between">
                <div className="flex items-center gap-3 w-full sm:w-auto">
                  <div className="relative flex-1 sm:flex-initial">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Search company, ticker, audit firm..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full sm:w-72 rounded-lg border border-slate-200 pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    />
                  </div>

                  {uniqueAuditFirms.length > 0 && (
                    <select
                      value={auditFirmFilter}
                      onChange={(e) => setAuditFirmFilter(e.target.value)}
                      className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="all">All Audit Firms</option>
                      {uniqueAuditFirms.map((f) => (
                        <option key={f} value={f}>
                          {f}
                        </option>
                      ))}
                      <option value="Unknown">Unknown</option>
                    </select>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <div className="flex bg-slate-100 rounded-lg p-0.5">
                    <button
                      onClick={() => setActiveTab("leads")}
                      className={cn(
                        "px-3 py-1.5 rounded-md text-xs font-medium transition-colors",
                        activeTab === "leads"
                          ? "bg-white shadow-sm text-slate-900"
                          : "text-slate-500"
                      )}
                    >
                      Leads ({filteredLeads?.length || 0})
                    </button>
                    <button
                      onClick={() => setActiveTab("announcements")}
                      className={cn(
                        "px-3 py-1.5 rounded-md text-xs font-medium transition-colors",
                        activeTab === "announcements"
                          ? "bg-white shadow-sm text-slate-900"
                          : "text-slate-500"
                      )}
                    >
                      Corrections ({filteredAnnouncements?.length || 0})
                    </button>
                    <button
                      onClick={() => setActiveTab("auditFirms")}
                      className={cn(
                        "px-3 py-1.5 rounded-md text-xs font-medium transition-colors",
                        activeTab === "auditFirms"
                          ? "bg-white shadow-sm text-slate-900"
                          : "text-slate-500"
                      )}
                    >
                      <span className="flex items-center gap-1">
                        <Shield className="h-3 w-3" />
                        Audit Firms ({data.auditFirms?.filter(f => f.auditFirm !== "Unknown").length || 0})
                      </span>
                    </button>
                  </div>

                  <button
                    onClick={exportCSV}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50 transition-colors"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Export CSV
                  </button>
                </div>
              </div>
            </div>

            {/* Lead List View */}
            {activeTab === "leads" && (
              <div className="bg-white rounded-xl shadow-sm border overflow-hidden">
                <table className="w-full">
                  <thead>
                    <tr className="border-b bg-slate-50/50">
                      <th
                        className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider cursor-pointer hover:text-slate-700"
                        onClick={() => handleSort("company")}
                      >
                        <span className="flex items-center gap-1">
                          Company <SortIcon field="company" />
                        </span>
                      </th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                        Ticker
                      </th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                        Audit Firm
                      </th>
                      <th
                        className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider cursor-pointer hover:text-slate-700"
                        onClick={() => handleSort("correctionCount")}
                      >
                        <span className="flex items-center gap-1">
                          Corrections <SortIcon field="correctionCount" />
                        </span>
                      </th>
                      <th
                        className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider cursor-pointer hover:text-slate-700"
                        onClick={() => handleSort("lastCorrectionDate")}
                      >
                        <span className="flex items-center gap-1">
                          Last Correction{" "}
                          <SortIcon field="lastCorrectionDate" />
                        </span>
                      </th>
                      <th className="px-4 py-3" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredLeads?.map((lead) => (
                      <LeadRow
                        key={lead.company}
                        lead={lead}
                        expanded={expandedLead === lead.company}
                        onToggle={() =>
                          setExpandedLead(
                            expandedLead === lead.company
                              ? null
                              : lead.company
                          )
                        }
                      />
                    ))}
                    {filteredLeads?.length === 0 && (
                      <tr>
                        <td
                          colSpan={6}
                          className="px-4 py-12 text-center text-sm text-slate-400"
                        >
                          No leads match your filters
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* Announcements View */}
            {activeTab === "announcements" && (
              <div className="bg-white rounded-xl shadow-sm border overflow-hidden">
                <table className="w-full">
                  <thead>
                    <tr className="border-b bg-slate-50/50">
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                        Date / Time
                      </th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                        Company
                      </th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                        Headline
                      </th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                        Error Type
                      </th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                        Verified
                      </th>
                      <th className="px-4 py-3" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredAnnouncements?.map((a) => (
                      <tr
                        key={a.id}
                        className={cn(
                          "hover:bg-slate-50/50 transition-colors",
                          a.isCaseStudy && "bg-yellow-50/50 border-l-4 border-l-yellow-400"
                        )}
                      >
                        <td className="px-4 py-3 text-sm text-slate-600 whitespace-nowrap">
                          <div>{a.date}</div>
                          {a.time && (
                            <div className="text-xs text-slate-400">
                              {a.time}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5">
                            <span className="text-sm font-medium text-slate-900">
                              {a.company}
                            </span>
                            {a.isCaseStudy && (
                              <Star className="h-3.5 w-3.5 text-yellow-500 fill-yellow-500" />
                            )}
                          </div>
                          {a.ticker && (
                            <div className="text-xs text-slate-400">
                              {a.ticker}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-sm text-slate-700 max-w-md truncate">
                          {a.headline}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-500">
                          {a.correctionDetail?.errorType || a.category}
                        </td>
                        <td className="px-4 py-3">
                          {a.correctionDetail?.isVerifiedCorrection ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700">
                              <Shield className="h-3 w-3" /> Verified
                            </span>
                          ) : a.correctionDetail ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-700">
                              Unverified
                            </span>
                          ) : (
                            <span className="text-xs text-slate-400">Pending</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {a.url && (
                            <a
                              href={a.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200 transition-colors"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                              View Document
                            </a>
                          )}
                        </td>
                      </tr>
                    ))}
                    {filteredAnnouncements?.length === 0 && (
                      <tr>
                        <td
                          colSpan={6}
                          className="px-4 py-12 text-center text-sm text-slate-400"
                        >
                          No corrections match your filters
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* Audit Firms View */}
            {activeTab === "auditFirms" && (
              <div className="space-y-4">
                {data.auditFirms
                  ?.filter((f) => f.auditFirm !== "Unknown")
                  .map((firm) => (
                    <div
                      key={firm.auditFirm}
                      className="bg-white rounded-xl shadow-sm border overflow-hidden"
                    >
                      <div
                        className="flex items-center justify-between px-6 py-4 cursor-pointer hover:bg-slate-50/50 transition-colors"
                        onClick={() =>
                          setExpandedFirm(
                            expandedFirm === firm.auditFirm
                              ? null
                              : firm.auditFirm
                          )
                        }
                      >
                        <div className="flex items-center gap-4">
                          <div className="h-10 w-10 rounded-lg bg-emerald-100 flex items-center justify-center">
                            <Shield className="h-5 w-5 text-emerald-600" />
                          </div>
                          <div>
                            <h3 className="text-sm font-bold text-slate-900">
                              {firm.auditFirm}
                            </h3>
                            <p className="text-xs text-slate-500">
                              {firm.clientCount} client{firm.clientCount !== 1 ? "s" : ""} with corrections
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-4">
                          <div className="text-right">
                            <p className="text-2xl font-bold text-red-600">
                              {firm.correctionCount}
                            </p>
                            <p className="text-xs text-slate-500">corrections</p>
                          </div>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              exportFirmReport(firm.auditFirm);
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 text-xs font-medium text-red-600 hover:bg-red-50 transition-colors"
                          >
                            <Download className="h-3.5 w-3.5" />
                            Shame Report
                          </button>
                          {expandedFirm === firm.auditFirm ? (
                            <ChevronUp className="h-4 w-4 text-slate-400" />
                          ) : (
                            <ChevronDown className="h-4 w-4 text-slate-400" />
                          )}
                        </div>
                      </div>
                      {expandedFirm === firm.auditFirm && (
                        <div className="border-t px-6 py-4">
                          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">
                            Clients with RNS Corrections
                          </p>
                          <div className="space-y-2">
                            {firm.clients.map((client) => (
                              <div
                                key={client.company}
                                className="flex items-center justify-between bg-slate-50 rounded-lg px-4 py-2.5"
                              >
                                <div className="flex items-center gap-3">
                                  <span className="inline-flex items-center justify-center h-6 w-6 rounded-full bg-red-100 text-red-700 text-xs font-bold">
                                    {client.correctionCount}
                                  </span>
                                  <div>
                                    <span className="text-sm font-medium text-slate-900">
                                      {client.company}
                                    </span>
                                    {client.ticker && (
                                      <span className="ml-2 text-xs text-slate-400 font-mono">
                                        {client.ticker}
                                      </span>
                                    )}
                                  </div>
                                </div>
                                <div className="flex items-center gap-3">
                                  <span className="text-xs text-slate-500">
                                    Last: {client.lastCorrectionDate}
                                  </span>
                                  {client.auditFirm?.companiesHouseUrl && (
                                    <a
                                      href={client.auditFirm.companiesHouseUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="text-blue-500 hover:text-blue-700"
                                    >
                                      <ExternalLink className="h-3.5 w-3.5" />
                                    </a>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                          <div className="mt-4 p-3 bg-blue-50 rounded-lg">
                            <p className="text-xs text-blue-700">
                              <strong>Sales pitch:</strong> &quot;{firm.correctionCount} of your clients had to resubmit RNS filings — our Vocalyse doc comparison tool catches these errors before they go live.&quot;
                            </p>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                {(!data.auditFirms || data.auditFirms.filter(f => f.auditFirm !== "Unknown").length === 0) && (
                  <div className="bg-white rounded-xl shadow-sm border p-12 text-center">
                    <Users className="h-10 w-10 text-slate-300 mx-auto mb-3" />
                    <p className="text-sm text-slate-500">
                      No audit firms found yet. Click &quot;Lookup Auditors&quot; to cross-reference via Companies House.
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Scrape metadata */}
            {data.meta && (
              <div className="mt-4 text-center text-xs text-slate-400">
                {data.meta.source} &middot; {data.meta.matchesFound}{" "}
                verified corrections
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}

function StatCard({
  icon,
  label,
  value,
  bg,
  isText,
}: {
  icon: React.ReactNode;
  label: string;
  value: number | string;
  bg: string;
  isText?: boolean;
}) {
  return (
    <div className="bg-white rounded-xl shadow-sm border p-4">
      <div className="flex items-center gap-3">
        <div className={cn("h-10 w-10 rounded-lg flex items-center justify-center", bg)}>
          {icon}
        </div>
        <div className="min-w-0">
          <p className="text-xs text-slate-500">{label}</p>
          <p
            className={cn(
              "font-bold text-slate-900 truncate",
              isText ? "text-xs" : "text-xl"
            )}
          >
            {typeof value === "number" ? value.toLocaleString() : value}
          </p>
        </div>
      </div>
    </div>
  );
}

function LeadRow({
  lead,
  expanded,
  onToggle,
}: {
  lead: LeadCompany;
  expanded: boolean;
  onToggle: () => void;
}) {
  const isCaseStudy = lead.corrections.some((c) => c.isCaseStudy);

  return (
    <>
      <tr
        className={cn(
          "hover:bg-slate-50/50 transition-colors cursor-pointer",
          isCaseStudy && "bg-yellow-50/30 border-l-4 border-l-yellow-400"
        )}
        onClick={onToggle}
      >
        <td className="px-4 py-3">
          <div className="flex items-center gap-1.5">
            <span className="text-sm font-medium text-slate-900">
              {lead.company}
            </span>
            {isCaseStudy && (
              <Star className="h-3.5 w-3.5 text-yellow-500 fill-yellow-500" />
            )}
          </div>
        </td>
        <td className="px-4 py-3 text-sm text-slate-500 font-mono">
          {lead.ticker || "\u2014"}
        </td>
        <td className="px-4 py-3">
          {lead.auditFirm ? (
            <a
              href={lead.auditFirm.companiesHouseUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full font-medium hover:bg-emerald-100 transition-colors"
              onClick={(e) => e.stopPropagation()}
            >
              {lead.auditFirm.auditFirm}
            </a>
          ) : (
            <span className="text-xs text-slate-400">\u2014</span>
          )}
        </td>
        <td className="px-4 py-3">
          <span className="inline-flex items-center justify-center h-7 w-7 rounded-full bg-red-100 text-red-700 text-sm font-bold">
            {lead.correctionCount}
          </span>
        </td>
        <td className="px-4 py-3 text-sm text-slate-600">
          {lead.lastCorrectionDate}
        </td>
        <td className="px-4 py-3">
          {expanded ? (
            <ChevronUp className="h-4 w-4 text-slate-400" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          )}
        </td>
      </tr>
      {expanded && (
        <tr>
          <td colSpan={6} className="bg-slate-50 px-4 py-3">
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
                Correction History
              </p>
              {lead.corrections.map((c) => (
                <div
                  key={c.id}
                  className={cn(
                    "bg-white rounded-lg border px-3 py-2",
                    c.isCaseStudy && "border-yellow-300 bg-yellow-50/30"
                  )}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      {c.correctionDetail?.isVerifiedCorrection ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700">
                          <Shield className="h-3 w-3" /> Verified
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-700">
                          Correction
                        </span>
                      )}
                      <span className="text-sm text-slate-700 truncate max-w-lg">
                        {c.headline}
                      </span>
                      {c.isCaseStudy && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-yellow-100 text-yellow-700">
                          <Star className="h-3 w-3" /> Case Study
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-xs text-slate-400">
                        {c.date} {c.time}
                      </span>
                      {c.url && (
                        <a
                          href={c.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200 transition-colors"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <ExternalLink className="h-3 w-3" />
                          View
                        </a>
                      )}
                    </div>
                  </div>
                  {c.correctionDetail && (
                    <div className="mt-2 pt-2 border-t border-slate-100 space-y-1.5">
                      {c.correctionDetail.errorType && (
                        <p className="text-xs">
                          <span className="font-semibold text-slate-500">Error Type: </span>
                          <span className="text-slate-600">{c.correctionDetail.errorType}</span>
                        </p>
                      )}
                      {c.correctionDetail.summary && (
                        <p className="text-xs text-slate-600 leading-relaxed">
                          <span className="font-semibold text-slate-500">Summary: </span>
                          {c.correctionDetail.summary}
                        </p>
                      )}
                      {c.correctionDetail.originalText && (
                        <p className="text-xs">
                          <span className="font-semibold text-red-500">Original: </span>
                          <span className="text-slate-600 bg-red-50 px-1 rounded">
                            {c.correctionDetail.originalText}
                          </span>
                        </p>
                      )}
                      {c.correctionDetail.correctedText && (
                        <p className="text-xs">
                          <span className="font-semibold text-green-600">Corrected: </span>
                          <span className="text-slate-600 bg-green-50 px-1 rounded">
                            {c.correctionDetail.correctedText}
                          </span>
                        </p>
                      )}
                      {!c.correctionDetail.summary &&
                        !c.correctionDetail.originalText &&
                        !c.correctionDetail.correctedText &&
                        c.correctionDetail.bodyExcerpt && (
                        <p className="text-xs text-slate-500 leading-relaxed line-clamp-3">
                          {c.correctionDetail.bodyExcerpt}
                        </p>
                      )}
                    </div>
                  )}
                  {!c.correctionDetail && (
                    <p className="mt-1 text-xs text-slate-400 italic">
                      No detail fetched yet — click &quot;Fetch Details&quot; to load
                    </p>
                  )}
                </div>
              ))}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
