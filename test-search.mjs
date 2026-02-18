import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const cheerio = require('cheerio');

const headers = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36", Accept: "text/html" };

// Test 1: Check what the existing parseInvestegatePage actually sees
console.log("=== Investegate homepage deep analysis ===");
const res = await fetch("https://www.investegate.co.uk", { headers });
const html = await res.text();
const ch = cheerio.load(html);

// Show all table rows with their content
console.log(`\nTotal <tr> elements: ${ch('tr').length}`);
let rowNum = 0;
ch('tr').each((_, el) => {
  const cells = ch(el).find('td');
  if (cells.length >= 3) {
    rowNum++;
    const c0 = ch(cells[0]).text().trim().substring(0, 20);
    const c1 = ch(cells[1]).text().trim().substring(0, 10);
    const c2 = ch(cells[2]).text().trim().substring(0, 30);
    const c3 = cells.length > 3 ? ch(cells[3]).text().trim().substring(0, 60) : '';
    const link = ch(el).find('a').attr('href') || '';
    if (rowNum <= 5 || /correct/i.test(c3) || /correct/i.test(c2)) {
      console.log(`Row ${rowNum}: [${c0}] [${c1}] [${c2}] [${c3}]`);
      if (link) console.log(`  Link: ${link.substring(0, 100)}`);
    }
  }
});
console.log(`Total data rows: ${rowNum}`);

// Show all announcement-style links
console.log(`\n=== All announcement links ===`);
let annCount = 0;
ch('a[href*="/announcement/"]').each((_, el) => {
  const text = ch(el).text().trim();
  const href = ch(el).attr('href') || '';
  if (text.length > 5) {
    annCount++;
    if (annCount <= 5 || /correct/i.test(text)) {
      console.log(`  ${text.substring(0, 100)}`);
      console.log(`    -> ${href.substring(0, 120)}`);
    }
  }
});
console.log(`Total announcement links: ${annCount}`);

// Test 2: Check Investegate paginated pages
console.log("\n=== Investegate page=5 ===");
const res2 = await fetch("https://www.investegate.co.uk?page=5", { headers });
const html2 = await res2.text();
const ch2 = cheerio.load(html2);
let rowNum2 = 0;
ch2('tr').each((_, el) => {
  const cells = ch2(el).find('td');
  if (cells.length >= 3) {
    rowNum2++;
    if (rowNum2 <= 3) {
      const c0 = ch2(cells[0]).text().trim().substring(0, 20);
      const c2 = ch2(cells[2]).text().trim().substring(0, 30);
      const c3 = cells.length > 3 ? ch2(cells[3]).text().trim().substring(0, 60) : '';
      console.log(`Row ${rowNum2}: [${c0}] [${c2}] [${c3}]`);
    }
  }
});
console.log(`Page 5 data rows: ${rowNum2}`);

// Test 3: Check if different pages have different content
console.log("\n=== Comparing page 1 vs page 5 ===");
const firstLink1 = ch('a[href*="/announcement/"]').first().attr('href') || 'none';
const firstLink5 = ch2('a[href*="/announcement/"]').first().attr('href') || 'none';
console.log(`Page 1 first link: ${firstLink1.substring(0, 100)}`);
console.log(`Page 5 first link: ${firstLink5.substring(0, 100)}`);
console.log(`Same content: ${firstLink1 === firstLink5}`);

