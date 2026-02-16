// Extract correction details from Investegate announcement pages
import * as cheerio from "cheerio";

const headers = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" };

// Scrape both pages to find correction links
const pages = ["https://www.investegate.co.uk", "https://www.investegate.co.uk?source=RNS"];
const correctionLinks = [];

for (const pageUrl of pages) {
  const res = await fetch(pageUrl, { headers });
  const html = await res.text();
  const $ = cheerio.load(html);
  
  $("tr").each((_, row) => {
    const cells = $(row).find("td");
    if (cells.length < 4) return;
    const headlineCell = $(cells[3]);
    const link = headlineCell.find("a.announcement-link");
    const text = link.text().trim();
    const href = link.attr("href");
    if (href && /\bcorrect|replac|amend/i.test(text)) {
      correctionLinks.push({ text, href });
    }
  });
}

console.log(`Found ${correctionLinks.length} correction links`);
for (const l of correctionLinks) console.log(`  ${l.text} -> ${l.href}`);

// Function to extract clean body text from an Investegate announcement page
function extractAnnouncementDetails(html) {
  const $ = cheerio.load(html);
  
  // 1. Try to get the AI summary (cleanest text)
  let aiSummary = "";
  const summaryEl = $("#modal-ai-summary-disclaimer, .ai-summary-disclaimer-modal");
  if (summaryEl.length) {
    const modalBody = summaryEl.find(".modal-body");
    if (modalBody.length) aiSummary = modalBody.text().trim();
  }
  // Also check for inline summary text
  const summaryTexts = $("*").filter((_, el) => {
    const text = $(el).text().trim();
    return text.startsWith("Summary by AI") || $(el).hasClass("ai-summary");
  });
  
  // 2. Get the main announcement body - try multiple selectors
  let bodyText = "";
  const bodySelectors = [".fnw-announcement", ".rns-announcement", ".announcement-body"];
  for (const sel of bodySelectors) {
    const el = $(sel);
    if (el.length) {
      // Remove style tags and scripts
      el.find("style, script").remove();
      bodyText = el.text().trim();
      break;
    }
  }
  
  // 3. If no specific body found, get the main content area
  if (!bodyText) {
    const mainContent = $(".col-md-8").first();
    if (mainContent.length) {
      mainContent.find("[id^='div-gpt'], style, script, nav").remove();
      bodyText = mainContent.text().trim();
    }
  }
  
  // Clean up: remove excessive whitespace and CSS
  bodyText = bodyText
    .replace(/\/\*[\s\S]*?\*\//g, "")  // Remove CSS comments
    .replace(/\{[^}]*\}/g, "")          // Remove CSS blocks
    .replace(/\n{3,}/g, "\n\n")         // Collapse multiple newlines
    .replace(/[ \t]{2,}/g, " ")         // Collapse spaces
    .trim();
  
  // 4. Extract correction-specific patterns from the body
  const patterns = {
    // "should have read" / "should read" pattern
    shouldRead: bodyText.match(/(?:should\s+have\s+read|should\s+read)[:\s]*["']?([^"'\n.]+)/gi),
    // "incorrectly stated" pattern
    incorrectly: bodyText.match(/(?:incorrectly\s+(?:stated|reported|shown|read))[:\s]*["']?([^"'\n.]+)/gi),
    // "was stated as X, should be Y" pattern
    statedAs: bodyText.match(/(?:was\s+(?:stated|reported|shown)\s+as)[:\s]*["']?([^"'\n.]+)/gi),
    // "amended from X to Y" pattern
    amendedFrom: bodyText.match(/(?:amended|changed|corrected)\s+from\s+["']?([^"'\n]+?)\s+to\s+["']?([^"'\n.]+)/gi),
    // "the correct X is Y" pattern
    correctIs: bodyText.match(/(?:the\s+correct\s+\w+\s+(?:is|are|was|were))[:\s]*["']?([^"'\n.]+)/gi),
    // "replaced by" pattern
    replacedBy: bodyText.match(/(?:replaced\s+(?:by|with))[:\s]*["']?([^"'\n.]+)/gi),
  };
  
  return { aiSummary, bodyText: bodyText.substring(0, 3000), patterns };
}

// Test with correction links or the amendment we found
const testUrls = correctionLinks.length > 0 
  ? correctionLinks.map(l => l.href.startsWith("http") ? l.href : `https://www.investegate.co.uk${l.href}`)
  : [];

// Also add the known amendment URL
testUrls.push("https://www.investegate.co.uk/announcement/rns/ceiba-investments-limited-npv/statement-re-second-amendment-of-bond-instrument/20260213070000H9440");

for (const url of testUrls.slice(0, 3)) {
  console.log(`\n${"=".repeat(60)}`);
  console.log(`Fetching: ${url}`);
  
  const detailRes = await fetch(url, { headers, redirect: "follow" });
  if (!detailRes.ok) { console.log(`HTTP ${detailRes.status}`); continue; }
  const detailHtml = await detailRes.text();
  
  const details = extractAnnouncementDetails(detailHtml);
  
  if (details.aiSummary) {
    console.log(`\nAI Summary: ${details.aiSummary.substring(0, 500)}`);
  }
  
  console.log(`\nBody (first 1500 chars):\n${details.bodyText.substring(0, 1500)}`);
  
  console.log(`\nExtracted patterns:`);
  for (const [name, matches] of Object.entries(details.patterns)) {
    if (matches && matches.length > 0) {
      console.log(`  ${name}:`);
      for (const m of matches) console.log(`    "${m}"`);
    }
  }
}
