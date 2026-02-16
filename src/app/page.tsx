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
  Filter,
  Download,
  ChevronDown,
  ChevronUp,
  Clock,
  FileWarning,
  Target,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type {
  RnsAnnouncement,
  LeadCompany,
  DashboardStats,
} from "@/lib/types";

interface ScrapeResponse {
  success: boolean;
  data?: {
    announcements: RnsAnnouncement[];
    leads: LeadCompany[];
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

type CorrectionFilter = "all" | "Correction" | "Replacement" | "Amendment";
type SortField = "correctionCount" | "lastCorrectionDate" | "company";
type TabView = "leads" | "announcements";

export default function Dashboard() {
  const [data, setData] = useState<ScrapeResponse["data"] | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingStored, setLoadingStored] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [correctionFilter, setCorrectionFilter] =
    useState<CorrectionFilter>("all");
  const [sortField, setSortField] = useState<SortField>("correctionCount");
  const [sortAsc, setSortAsc] = useState(false);
  const [expandedLead, setExpandedLead] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabView>("leads");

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
        setError(json.error || "Scrape failed");
        return;
      }

      setData(json.data!);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error");
    } finally {
      setLoading(false);
    }
  }, []);

  const [fetchingDetails, setFetchingDetails] = useState(false);

  const handleFetchDetails = useCallback(async () => {
    setFetchingDetails(true);
    setError(null);
    try {
      const res = await fetch("/api/scrape?action=fetch-details");
      const json: ScrapeResponse = await res.json();
      if (!json.success) {
        setError(json.error || "Failed to fetch details");
        return;
      }
      setData(json.data!);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error");
    } finally {
      setFetchingDetails(false);
    }
  }, []);

  const filteredLeads = data?.leads
    ?.filter((lead) => {
      const matchesSearch =
        !searchQuery ||
        lead.company.toLowerCase().includes(searchQuery.toLowerCase()) ||
        lead.ticker.toLowerCase().includes(searchQuery.toLowerCase());

      const matchesFilter =
        correctionFilter === "all" ||
        lead.correctionTypes.includes(correctionFilter);

      return matchesSearch && matchesFilter;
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

    const matchesFilter =
      correctionFilter === "all" || a.correctionType === correctionFilter;

    return matchesSearch && matchesFilter;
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
      "Correction Count",
      "Last Correction",
      "Correction Types",
    ];
    const rows = filteredLeads.map((lead) => [
      `"${lead.company}"`,
      lead.ticker,
      lead.correctionCount,
      lead.lastCorrectionDate,
      `"${lead.correctionTypes.join(", ")}"`,
    ]);

    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `rns-leads-${new Date().toISOString().split("T")[0]}.csv`;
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
                  Compliance lead generator from regulatory filing errors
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
                Scrapes the latest RNS announcements from Investegate and adds any new corrections to your lead database. Each scrape accumulates results — your list grows over time.
              </p>
            </div>

            <div className="flex gap-2">
              <button
                onClick={handleScrape}
                disabled={loading || fetchingDetails}
                className={cn(
                  "inline-flex items-center gap-2 rounded-lg px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition-all",
                  loading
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
                disabled={loading || fetchingDetails}
                className={cn(
                  "inline-flex items-center gap-2 rounded-lg px-6 py-2.5 text-sm font-semibold shadow-sm transition-all border",
                  fetchingDetails
                    ? "bg-slate-100 text-slate-400 cursor-not-allowed"
                    : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50 active:bg-slate-100"
                )}
              >
                <FileWarning
                  className={cn("h-4 w-4", fetchingDetails && "animate-pulse")}
                />
                {fetchingDetails ? "Fetching..." : "Fetch Details"}
              </button>
            </div>
          </div>
        </div>

        {/* Error */}
        {error && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-4 mb-6 flex items-center gap-3">
            <AlertTriangle className="h-5 w-5 text-red-500 flex-shrink-0" />
            <div>
              <p className="text-sm font-medium text-red-800">Scrape Failed</p>
              <p className="text-sm text-red-600">{error}</p>
            </div>
          </div>
        )}

        {/* Empty state */}
        {!data && !loading && !error && (
          <div className="bg-white rounded-xl shadow-sm border p-16 text-center">
            <Target className="h-12 w-12 text-slate-300 mx-auto mb-4" />
            <h2 className="text-lg font-semibold text-slate-700 mb-2">
              Ready to Scrape
            </h2>
            <p className="text-sm text-slate-500 max-w-md mx-auto mb-6">
              Click &quot;Scrape RNS&quot; to fetch announcements from
              Investegate and the London Stock Exchange. The tool will filter for
              corrections, replacements, and amendments to build your lead list.
            </p>
            <div className="flex justify-center gap-6 text-xs text-slate-400">
              <span className="flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-amber-400" />
                Corrections
              </span>
              <span className="flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-blue-400" />
                Replacements
              </span>
              <span className="flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-purple-400" />
                Amendments
              </span>
            </div>
          </div>
        )}

        {/* Stats */}
        {data?.stats && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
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
                      placeholder="Search company, ticker, or headline..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full sm:w-80 rounded-lg border border-slate-200 pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    />
                  </div>

                  <div className="flex items-center gap-1.5">
                    <Filter className="h-4 w-4 text-slate-400" />
                    {(
                      ["all", "Correction", "Replacement", "Amendment"] as const
                    ).map((f) => (
                      <button
                        key={f}
                        onClick={() => setCorrectionFilter(f)}
                        className={cn(
                          "px-3 py-1.5 rounded-md text-xs font-medium transition-colors",
                          correctionFilter === f
                            ? "bg-blue-100 text-blue-700"
                            : "text-slate-500 hover:bg-slate-100"
                        )}
                      >
                        {f === "all" ? "All" : f}
                      </button>
                    ))}
                  </div>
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
                      Lead List ({filteredLeads?.length || 0})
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
                      All Matches ({filteredAnnouncements?.length || 0})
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
                      <th
                        className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider cursor-pointer hover:text-slate-700"
                        onClick={() => handleSort("correctionCount")}
                      >
                        <span className="flex items-center gap-1">
                          Corrections <SortIcon field="correctionCount" />
                        </span>
                      </th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                        Types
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
                        Type
                      </th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                        Category
                      </th>
                      <th className="px-4 py-3" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredAnnouncements?.map((a) => (
                      <tr
                        key={a.id}
                        className="hover:bg-slate-50/50 transition-colors"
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
                          <div className="text-sm font-medium text-slate-900">
                            {a.company}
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
                        <td className="px-4 py-3">
                          <CorrectionBadge type={a.correctionType} />
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-500">
                          {a.category}
                        </td>
                        <td className="px-4 py-3">
                          {a.url && (
                            <a
                              href={a.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-blue-500 hover:text-blue-700"
                            >
                              <ExternalLink className="h-4 w-4" />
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
                          No announcements match your filters
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* Scrape metadata */}
            {data.meta && (
              <div className="mt-4 text-center text-xs text-slate-400">
                Scraped {data.meta.totalScraped.toLocaleString()} announcements
                from {data.meta.source} &middot; {data.meta.matchesFound}{" "}
                corrections found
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
        <div>
          <p className="text-xs text-slate-500">{label}</p>
          <p
            className={cn(
              "font-bold text-slate-900",
              isText ? "text-sm" : "text-2xl"
            )}
          >
            {typeof value === "number" ? value.toLocaleString() : value}
          </p>
        </div>
      </div>
    </div>
  );
}

function CorrectionBadge({
  type,
}: {
  type: "Correction" | "Replacement" | "Amendment";
}) {
  const styles = {
    Correction: "bg-amber-100 text-amber-700",
    Replacement: "bg-blue-100 text-blue-700",
    Amendment: "bg-purple-100 text-purple-700",
  };

  return (
    <span
      className={cn(
        "inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium",
        styles[type]
      )}
    >
      {type}
    </span>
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
  return (
    <>
      <tr
        className="hover:bg-slate-50/50 transition-colors cursor-pointer"
        onClick={onToggle}
      >
        <td className="px-4 py-3">
          <div className="text-sm font-medium text-slate-900">
            {lead.company}
          </div>
        </td>
        <td className="px-4 py-3 text-sm text-slate-500 font-mono">
          {lead.ticker || "—"}
        </td>
        <td className="px-4 py-3">
          <span className="inline-flex items-center justify-center h-7 w-7 rounded-full bg-red-100 text-red-700 text-sm font-bold">
            {lead.correctionCount}
          </span>
        </td>
        <td className="px-4 py-3">
          <div className="flex gap-1 flex-wrap">
            {lead.correctionTypes.map((t) => (
              <CorrectionBadge
                key={t}
                type={t as "Correction" | "Replacement" | "Amendment"}
              />
            ))}
          </div>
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
                Filing History
              </p>
              {lead.corrections.map((c) => (
                <div
                  key={c.id}
                  className="bg-white rounded-lg border px-3 py-2"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <CorrectionBadge type={c.correctionType} />
                      <span className="text-sm text-slate-700 truncate max-w-lg">
                        {c.headline}
                      </span>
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
                          className="text-blue-500 hover:text-blue-700"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                    </div>
                  </div>
                  {c.correctionDetail && (
                    <div className="mt-2 pt-2 border-t border-slate-100 space-y-1.5">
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
