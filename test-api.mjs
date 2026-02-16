// Test the stored results endpoint
const res1 = await fetch("http://localhost:3000/api/scrape?action=stored");
const json1 = await res1.json();
console.log("=== Stored Results ===");
console.log("Success:", json1.success);
console.log("Leads:", json1.data?.leads?.length);
console.log("Announcements:", json1.data?.announcements?.length);
console.log("Stats:", JSON.stringify(json1.data?.stats));
if (json1.data?.leads?.length > 0) {
  console.log("\nLead list:");
  for (const lead of json1.data.leads) {
    console.log(`  ${lead.company} (${lead.ticker}) - ${lead.correctionCount} corrections [${lead.correctionTypes.join(", ")}]`);
  }
}
if (json1.error) console.log("Error:", json1.error);

// Test the scrape endpoint
console.log("\n=== Live Scrape ===");
const res2 = await fetch("http://localhost:3000/api/scrape?action=scrape");
const json2 = await res2.json();
console.log("Success:", json2.success);
console.log("Source:", json2.data?.meta?.source);
console.log("Leads:", json2.data?.leads?.length);
console.log("Announcements:", json2.data?.announcements?.length);
if (json2.error) console.log("Error:", json2.error);
