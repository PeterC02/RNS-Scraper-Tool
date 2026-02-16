// Try Investegate daily listing pages (not search) and check for full day content
const headers = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36", Accept: "text/html" };

const tests = [
  // The main homepage shows today's announcements
  { label: "Investegate homepage", url: "https://www.investegate.co.uk" },
  // Try date-based path patterns
  { label: "Date path /2026/02/13", url: "https://www.investegate.co.uk/2026/02/13" },
  // Try the Announcements page
  { label: "Announcements page", url: "https://www.investegate.co.uk/announcements" },
  // Try source=RNS filter on homepage
  { label: "Homepage ?source=RNS", url: "https://www.investegate.co.uk?source=RNS" },
  // Try the Index page with just source filter (no search params)
  { label: "Index source=RNS only", url: "https://www.investegate.co.uk/Index.aspx?source=RNS" },
];

for (const t of tests) {
  console.log(`\n=== ${t.label} ===`);
  try {
    const res = await fetch(t.url, { headers, redirect: 'follow' });
    const html = await res.text();
    const links = html.match(/class="announcement-link"/g) || [];
    console.log(`Status: ${res.status}, Length: ${html.length}, Announcements: ${links.length}`);
    console.log(`URL after redirect: ${res.url}`);
    
    // Count corrections
    const headlineRegex = /class="announcement-link"[^>]*>([^<]+)</g;
    let m;
    const headlines = [];
    while ((m = headlineRegex.exec(html)) !== null) headlines.push(m[1].trim());
    const corrections = headlines.filter(h => /\bcorrect|replac|amend|revis/i.test(h));
    if (corrections.length) {
      console.log(`Corrections: ${corrections.length}`);
      for (const c of corrections) console.log(`  >>> ${c}`);
    }
    
    // Check for "source" filter links (RNS vs all)
    const sourceLinks = html.match(/source=RNS/gi) || [];
    console.log(`RNS source links: ${sourceLinks.length}`);
    
    // Check total announcement count text
    const countMatch = html.match(/(\d+)\s*(?:announcements?|results?|items?)/i);
    if (countMatch) console.log(`Count text: ${countMatch[0]}`);
    
    // Show first 3 headlines
    for (const h of headlines.slice(0, 3)) console.log(`  ${h}`);
  } catch(e) { console.error(e.message); }
}
