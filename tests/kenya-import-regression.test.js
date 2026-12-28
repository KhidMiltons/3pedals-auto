import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { spawn } from "node:child_process";
import net from "node:net";
import vm from "node:vm";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const server = await readFile(path.join(root, "server.js"), "utf8");
const has = (text) => assert.ok(server.includes(text), `Missing regression safeguard: ${text}`);

test("fuel-economy comparisons mentioning imported variants do not activate Kenya import-law validators", () => {
  const detect = loadServerFunction(server, "isKenyaVehicleImportQuestion");
  const fuelEconomyPrompt = [
    "Compare fuel consumption in km/L for Mazda Axela 1.5L petrol, Mazda Axela 2.2L diesel,",
    "Toyota Corolla Fielder 1.5L petrol and Toyota Corolla Fielder 1.5L hybrid.",
    "Give exact engine variants, model years, transmission, test cycles and source links.",
    "Separate official manufacturer figures from secondary-source estimates.",
    "Do not claim these are the most commonly imported variants without import data.",
    "Do not invent Kenyan real-world averages or percentage adjustments.",
    "If figures are not comparable, explain why. Complete the comparison and conclusion."
  ].join(" ");
  assert.equal(detect(fuelEconomyPrompt), false);
  assert.equal(detect("Can I import a used car into Kenya in 2026, and what is the vehicle age limit?"), true);
  assert.equal(detect("Calculate import duty and taxes for a 1,500cc Mazda Axela petrol."), true);
});

test("fuel-economy Search mode requires exact variants, matching test cycles and source-backed figures", () => {
  has("const VEHICLE_FUEL_ECONOMY_SEARCH_INSTRUCTIONS = [");
  has("identify each exact vehicle variant before comparing figures");
  has("Never combine figures from different test cycles or markets into one like-for-like ranking");
  has("Do not relabel WLTC urban/suburban/highway as generic city/highway");
  has("Separate laboratory/test-cycle figures from real-world Kenyan fuel consumption");
  has("Do not claim a variant is 'most commonly imported into Kenya'");
  has("100 divided by the L/100 km value");
  has("isVehicleFuelEconomySearch");
  has("SEARCH_MODE_INSTRUCTIONS + \" \" + VEHICLE_FUEL_ECONOMY_SEARCH_INSTRUCTIONS");
});

test("vehicle-age policy preserves both official wordings and refuses inferred cutoffs", () => {
  has("less than 8 years old from the year of first registration");
  has("not more than 8 years old from the Year of First Registration");
  has("neither source explains the detailed age-calculation method or reconciles the difference");
  has("Never calculate a cutoff by subtracting 8 from the import year");
  has("No numerical age estimate or eligibility conclusion is therefore inferred");
});

test("age post-processor rebuilds section 1 from the official KRA and KEBS statements", () => {
  has("function enforceKenyaVehicleAgeSection(text)");
  has("Rebuild section 1 from the two source statements only");
  has("less than\\s*8\\s*years old\\s*from the year of first registration");
  has("not more than\\s*8");
});

test("RHD guidance stays limited to what the KRA procedure says", () => {
  has("KRA's procedure states that the vehicle must be right-hand drive; that page does not set out an exemption process or discuss exceptions.");
  has("A limited search result cannot establish the absence of exceptions");
});

test("inspection guidance distinguishes pre-export inspection from destination inspection", () => {
  has("pre-export roadworthiness inspection by a KEBS-appointed agent in the export country");
  has("vehicles with validated import documents will be subjected to destination inspection");
  has("Do not say every vehicle without a CoR is automatically inspected");
  has("KES 12,000 per-vehicle validation fee");
});

test("inspection post-processor rebuilds the CoR and QISJ section without malformed fragments or duplicate destination claims", () => {
  const rebuild = loadServerFunction(server, "enforceKenyaInspectionSection");
  const input = [
    "**3. Inspection & document validation**",
    "| CoR | KEBS | The July 2025 validation notice requires that “Importers of used motor For a vehicle not accompanied by a Certificate of Roadworthiness (CoR), the importer must submit copies of the logbook, de-registration certificate or export certificate to QISJ for validation.",
    "The KEBS notice describes document validation for vehicles not accompanied by a CoR and states that vehicles with validated import documents will be subjected to destination inspection; it does not establish whether other destination-inspection triggers apply.",
    "",
    "**4. Taxes and supported bases**"
  ].join("\n");
  const output = rebuild(input, { hasKebsNotice: true, includeMyGovUnverified: true });
  assert.match(output, /the importer must submit copies of the logbook, deregistration certificate or export certificate to Quality Inspection Services Inc\. Japan \(QISJ\) for validation/i);
  assert.match(output, /KES 12,000 per vehicle/);
  assert.match(output, /vehicles with validated import documents will be subjected to destination inspection/i);
  assert.match(output, /MyGov Novemba 18, 2025/);
  assert.doesNotMatch(output, /Importers of used motor For a vehicle/);
  assert.equal((output.match(/subjected to destination inspection/gi) || []).length, 1);
  assert.match(output, /\*\*4\. Taxes and supported bases\*\*/);
});

test("CoR wording assigns document submission to the importer", () => {
  has("the importer must submit copies of the logbook, de-registration certificate or export certificate to QISJ for validation");
  assert.ok(!server.toLowerCase().includes("importers not accompanied by"));
});

test("tax bases are not inferred for VAT, IDF or RDL", () => {
  has("VAT, IDF and RDL are separate from the KRA customs-value table");
  has("individual tax base not specified in the cited KRA procedure");
  has("Never infer a VAT base");
});

test("KRA FAQ rate conflict is reported only when the FAQ is actually retrieved", () => {
  has("https://www.kra.go.ke/component/kra_faq/faq/168");
  has("retrieved KRA FAQ");
  has("without deciding their legal status");
});

test("incomplete or unsafe Kenya import answers fail closed", () => {
  has("validateKenyaImportAnswerCompleteness(finalReply)");
  has("validateKenyaImportTaxSection(finalReply, groundingSources)");
  has("Kenya import answer guard triggered; unsafe answer withheld");
  has("incomplete_four_part_answer");
  has("incomplete_tax_table");
});

test("Kenya import source links are restricted to official Kenyan sources", () => {
  has("Kenya import answers expose only sources on official Kenyan government/legal domains");
  has("isOfficialKenyaSourceUrl(groundingSources[i].uri)");
});


test("fuel-economy Search mode rejects unsupported real-world labels, broad variant ranges and false official-source headings", () => {
  has("A secondary Kenyan review, dealer guide, aggregator or specifications website is not an official source");
  has("Never label a figure 'real-world', 'mixed-use', 'owner-reported' or 'Kenyan market average'");
  has("Do not use broad ranges such as 13–17 km/L or 20–28 km/L");
  has("For every numeric figure in a comparison table, the source must identify the same vehicle variant attributes");
  has("no reliable like-for-like winner can be established");
  has("never end with an unfinished heading, sentence or table");
  has("Never say a review's figures are manufacturer-provided, manufacturer-tested, laboratory figures or official specifications unless a primary manufacturer/homologation source is retrieved");
  has("const sourceListHeading = isVehicleFuelEconomySearch");
  has("Sources consulted (not necessarily manufacturer or official sources)");
});

test("fuel-economy attribution sanitizer downgrades unsupported origin and real-world claims", () => {
  const sanitize = loadServerFunction(server, "sanitizeFuelEconomyAttribution");
  const result = sanitize([
    "The Mazda figure is a manufacturer-quoted factory figure.",
    "The Toyota value is a real-world fuel-consumption result.",
    "**Official sources**"
  ].join("\n"));
  assert.match(result.text, /secondary-source figure \(manufacturer origin and test method not verified\)/i);
  assert.match(result.text, /reviewer-reported figure \(real-world method and sample not verified\)/i);
  assert.match(result.text, /Sources consulted \(not necessarily manufacturer or official sources\)/i);
  assert.ok(result.flags.includes("manufacturer_origin_unverified"));
  assert.ok(result.flags.includes("real_world_method_unverified"));
});

test("fuel-economy sanitizer catches the wording that escaped the prior attribution filter", () => {
  const sanitize = loadServerFunction(server, "sanitizeFuelEconomyAttribution");
  const result = sanitize([
    "| Vehicle | Official/Manufacturer figure* |",
    "The Mazda value is a manufacturer-published laboratory value, unverified as WLTC.",
    "The numbers above are therefore manufacturer specifications.",
    "The four variants that are most commonly imported into Kenya are listed below.",
    "Buyers should apply a realistic reduction (often 10-20% lower) to estimate Kenyan consumption.",
    "Actual km/L on Kenyan roads will be lower than the quoted laboratory numbers."
  ].join("\n"));
  assert.match(result.text, /Source-reported figure/i);
  assert.match(result.text, /secondary-source figure \(manufacturer origin and test method not verified\)/i);
  assert.match(result.text, /manufacturer origin is established only where a primary manufacturer source directly supports the exact variant/i);
  assert.match(result.text, /selected variants \(import-popularity ranking not verified\)/i);
  assert.match(result.text, /No percentage adjustment is applied/i);
  assert.match(result.text, /Actual consumption may differ from test figures/i);
  assert.ok(result.flags.includes("manufacturer_origin_unverified"));
  assert.ok(result.flags.includes("unsupported_local_adjustment_removed"));
  assert.ok(result.flags.includes("import_popularity_unverified"));
});

test("fuel-economy instructions prohibit unsupported popularity claims and Kenyan percentage adjustments", () => {
  has("Do not describe a secondary-site figure as manufacturer-published");
  has("Do not use a generic table heading such as 'Official/Manufacturer figure'");
  has("without import-volume or registration evidence");
  has("Do not apply a blanket percentage reduction (including 10–20%)");
  has("Do not state that actual Kenyan consumption will necessarily be lower");
});

test("fuel-economy completion audit rejects truncated sentences, token-limit stops and incomplete tables", () => {
  const audit = loadServerFunction(server, "auditFuelEconomyAnswer");
  assert.equal(audit("The Toyota Corolla", "stop").valid, false);
  assert.equal(audit("A complete comparison.", "length").valid, false);
  assert.equal(audit(["| Vehicle | km/L |", "|---|---|", "| Mazda Axela | 18.2 |"].join("\n"), "stop").valid, false);
  assert.equal(audit("The figures are not directly comparable. No overall winner is established.", "stop").valid, true);
  assert.equal(audit("The Toyota figure is WLTC combined. 【turn1search2】", "stop").valid, true);
  assert.equal(audit("See the Toyota catalogue: [official source](https://toyota.jp/catalog.pdf)", "stop").valid, true);
});

test("both Search providers apply fuel-economy safeguards and an expanded output budget", () => {
  has("...(isVehicleFuelEconomySearch ? { maxOutputTokens: 3000 } : {})");
  has("isVehicleFuelEconomySearch ? 3000 : 650");
  has("sanitizeFuelEconomyAttribution(finalReply)");
  has("auditFuelEconomyAnswer(");
  has("Gemini fuel-economy answer withheld by completion guard");
  has("Groq fuel-economy answer withheld by completion guard");
  has("Sources consulted (not necessarily manufacturer or official sources)");
});

function loadServerFunction(source, functionName) {
  const marker = `function ${functionName}(`;
  const start = source.indexOf(marker);
  assert.notEqual(start, -1, `Missing production function: ${functionName}`);
  const nextFunction = source.indexOf("\nfunction ", start + marker.length);
  const nextTopLevelConst = source.indexOf("\nconst ", start + marker.length);
  const candidates = [nextFunction, nextTopLevelConst].filter((index) => index !== -1);
  const end = candidates.length ? Math.min(...candidates) : source.length;
  const functionSource = source.slice(start, end).trim();
  const helperMarker = "function hasRetrievedTextEvidence(";
  const helperStart = source.indexOf(helperMarker);
  const helperEnd = helperStart >= 0 ? source.indexOf("\nfunction ", helperStart + helperMarker.length) : -1;
  const helperSource = helperStart >= 0
    ? source.slice(helperStart, helperEnd >= 0 ? helperEnd : source.length).trim()
    : "";
  const sandbox = { console: { info() {}, warn() {}, error() {} }, URL };
  vm.runInNewContext(`${helperSource}\n${functionSource}\nglobalThis.__testedFunction = ${functionName};`, sandbox);
  return sandbox.__testedFunction;
}

test("production age guard rebuilds the section and removes malformed fragments and 2027/2028 calculations", () => {
  const guard = loadServerFunction(server, "enforceKenyaVehicleAgeSection");
  const input = [
    "**1. Vehicle age**",
    "- KRA states the vehicle must be less than 8 years old from the year of first registration. [KRA citation]",
    "- KEBS states not more than 8 years old from the Year of First Registration. [KEBS citation]",
    "",
    "“not more than”) and neither document explains whether the calculation is based on exact anniversary dates.",
    "",
    "Consequently, the KRA wording would suggest 2027 or later whereas the KEBS wording would allow up to the end of 2028.",
    "The uncertainty remains unresolved because no further guidance was found.",
    "",
    "**2. Right-hand drive**",
    "Other section."
  ].join("\n");
  const output = guard(input);
  assert.match(output, /KRA states the vehicle must be less than 8 years old/);
  assert.match(output, /KEBS states not more than 8 years old/);
  assert.match(output, /KRA citation/);
  assert.match(output, /KEBS citation/);
  assert.doesNotMatch(output, /not more than”\)|2027|2028|Consequently|no further guidance was found/i);
  assert.equal((output.match(/do not provide enough information to determine eligibility conclusively/gi) || []).length, 1);
  assert.match(output, /No numerical age estimate or eligibility conclusion is therefore inferred/);
});

test("production age guard removes truncated comparison sharing a paragraph with official quotations", () => {
  const guard = loadServerFunction(server, "enforceKenyaVehicleAgeSection");
  const input = [
    "**1. Vehicle age**",
    "- KRA states the vehicle must be less than 8 years old from the year of first registration. [KRA citation]",
    "- KEBS states not more than 8 years old from the Year of First Registration. [KEBS citation]",
    "The two phrasings differ (less than 8 years vs.",
    "The cited sources do not establish a calendar-year or anniversary-based age calculation.",
    "",
    "**2. Right-hand drive**",
    "Other section."
  ].join("\n");
  const output = guard(input);
  assert.match(output, /KRA citation/);
  assert.match(output, /KEBS citation/);
  assert.doesNotMatch(output, /The two phrasings differ|calendar-year or anniversary-based/i);
  assert.match(output, /Their wording differs, and neither explains the detailed age-calculation method or reconciles the difference/);
});

test("production age guard keeps only one KRA and one KEBS age source statement", () => {
  const guard = loadServerFunction(server, "enforceKenyaVehicleAgeSection");
  const input = [
    "**1. Vehicle age**",
    "- KRA states the vehicle must be less than 8 years old from the year of first registration. [KRA citation]",
    "- KEBS states not more than 8 years old from the Year of First Registration. [KEBS citation]",
    "Separate KEBS wording: The July 2025 notice repeats that vehicles are not more than 8 years old from the Year of First Registration. [KEBS duplicate]",
    "",
    "**2. Right-hand drive**",
    "Other section."
  ].join("\n");
  const output = guard(input);
  assert.equal((output.match(/KEBS citation/g) || []).length, 1);
  assert.doesNotMatch(output, /KEBS duplicate|Separate KEBS wording/);
  assert.doesNotMatch(output, /Both refer to the calendar year|calendar-year cut-off|calendar year counting/i);
  assert.equal((output.match(/Their wording differs/g) || []).length, 1);
});

test("production age guard removes inferred 2020-to-2026 eligibility and duplicate conclusions", () => {
  const guard = loadServerFunction(server, "enforceKenyaVehicleAgeSection");
  const input = [
    "**1. Vehicle age**",
    "- KRA says less than 8 years old from first registration.",
    "- KEBS says not more than 8 years from Year of First Registration.",
    "The two wordings differ (less than 8 years vs.",
    "For a vehicle first registered in 2020 and imported in 2026, it is eligible.",
    "",
    "**2. Right-hand drive**",
    "Other section."
  ].join("\n");
  const output = guard(input);
  assert.equal((output.match(/do not provide enough information to determine eligibility conclusively/gi) || []).length, 1);
  assert.match(output, /do not provide enough information to determine eligibility conclusively/i);
  assert.match(output, /No numerical age estimate or eligibility conclusion is therefore inferred/);
  assert.doesNotMatch(output, /it is eligible/i);
  assert.doesNotMatch(output, /The two wordings differ/);
});

test("production RHD sanitizer does not turn a limited search into a claim that no exceptions exist", () => {
  const sanitize = loadServerFunction(server, "sanitizeKenyaRhdClaims");
  const result = sanitize("The vehicle must be right-hand drive, and there are no RHD exceptions or exemptions.");
  assert.equal(result.changed, true);
  assert.doesNotMatch(result.text, /there are no RHD exceptions/i);
  assert.match(result.text, /KRA's procedure states that the vehicle must be right-hand drive/i);
  assert.match(result.text, /wider position on any exceptions is not established/i);
});

test("production tax sanitizer rebuilds unsupported VAT, IDF and RDL bases", () => {
  const sanitize = loadServerFunction(server, "sanitizeKenyaTaxAndFaqClaims");
  const input = [
    "| Tax | Rate | Basis |",
    "| VAT | 16% | CIF plus import duty and excise |",
    "| IDF | 3.5% | CIF |",
    "| RDL | 2% | Customs value |",
    "VAT is normally calculated on customs value plus duties.",
    "IDF is charged on CIF and RDL is calculated on customs value."
  ].join("\n");
  const output = sanitize(input);
  for (const tax of ["Value-Added Tax (VAT)", "Import Declaration Fee (IDF)", "Railway Development Levy (RDL)"]) {
    const row = output.split("\n").find((line) => line.includes(tax));
    assert.ok(row, `Missing rebuilt row for ${tax}`);
    assert.match(row, /individual tax base not specified in the (?:current|cited) KRA procedure/i);
    assert.doesNotMatch(row, /\bCIF\b|customs value|plus import duty/i);
  }
  assert.doesNotMatch(output, /VAT is normally calculated on customs value plus duties/i);
  assert.match(output, /does not specify an individual VAT tax base/i);
});

test("production CoR sanitizer assigns QISJ document validation to the importer", () => {
  const sanitize = loadServerFunction(server, "sanitizeKenyaTaxAndFaqClaims");
  const output = sanitize("Vehicles not accompanied by a Certificate of Roadworthiness (CoR) must submit their logbook to QISJ.");
  assert.match(output, /the importer must submit copies of the logbook, de-registration certificate or export certificate to QISJ for validation/i);
  assert.doesNotMatch(output, /Vehicles not accompanied by a Certificate of Roadworthiness[^.]*must submit/i);
});

test("production tax sanitizer keeps KRA FAQ status neutral rather than inventing chronology", () => {
  const sanitize = loadServerFunction(server, "sanitizeKenyaTaxAndFaqClaims");
  const output = sanitize("The draft KRA FAQ was superseded by the current procedure.");
  assert.match(output, /publication date and the status and legal effect of the difference are not established/i);
  assert.doesNotMatch(output, /superseded by the current procedure/i);
});

test("API starts and serves its health endpoint", { timeout: 15000 }, async () => {
  const portProbe = net.createServer();
  await new Promise((resolve, reject) => {
    portProbe.once("error", reject);
    portProbe.listen(0, "127.0.0.1", resolve);
  });
  const address = portProbe.address();
  const port = address.port;
  await new Promise((resolve) => portProbe.close(resolve));

  const child = spawn(process.execPath, [path.join(root, "server.js")], {
    cwd: root,
    env: { ...process.env, PORT: String(port) },
    stdio: "ignore"
  });

  try {
    let response;
    let lastError;
    for (let attempt = 0; attempt < 40; attempt += 1) {
      if (child.exitCode !== null) {
        throw new Error(`API process exited before health check (code ${child.exitCode})`);
      }
      try {
        response = await fetch(`http://127.0.0.1:${port}/api/health`);
        break;
      } catch (error) {
        lastError = error;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    }
    assert.ok(response, `API did not become ready: ${lastError?.message || "unknown startup error"}`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ok: true, service: "3 Pedals Auto API" });

    // Exercise the real /api/chat route without invoking a paid model call.
    // Kenya import questions in Auto mode must be routed to the Search-mode
    // safety notice instead of generating unsupported legal or tax claims.
    const safeChatResponse = await fetch(`http://127.0.0.1:${port}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        messages: [{
          role: "user",
          text: "Can I import a used car into Kenya in 2026, and what is the vehicle age limit?"
        }],
        mode: "auto",
        role: "buyer_advisor",
        lang: "en"
      })
    });
    assert.equal(safeChatResponse.status, 200);
    const safeChat = await safeChatResponse.json();
    assert.equal(safeChat.model, "3 Pedals Auto source-safety check");
    assert.equal(safeChat.groundingMode, "auto");
    assert.deepEqual(safeChat.groundingSources, []);
    assert.match(safeChat.reply, /Please use Search mode/i);
    assert.match(safeChat.reply, /I won't generate legal or tax figures here/i);

    const emptyChatResponse = await fetch(`http://127.0.0.1:${port}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ messages: [], mode: "auto" })
    });
    assert.equal(emptyChatResponse.status, 400);
    assert.match((await emptyChatResponse.json()).error, /Please enter a message/i);
  } finally {
    child.kill("SIGTERM");
  }
});

 
test("Search source links require retrieved page text, not just an official-looking URL", () => {
  const select = loadServerFunction(server, "selectKenyaImportDisplaySources");
  const faqUrl = "https://www.kra.go.ke/component/kra_faq/faq/168";
  const urlOnly = [{ uri: faqUrl, title: "KRA FAQ", snippet: "" }];
  assert.equal(select("**KRA FAQ conflict** IDF 2%, RDL 1.5%", urlOnly).length, 0);
  const withEvidence = [{
    uri: faqUrl,
    title: "KRA FAQ",
    snippet: "The Import Declaration Fee (IDF) is 2% of CIF and the Railway Development Levy (RDL) is 1.5% of CIF."
  }];
  assert.equal(select("**KRA FAQ conflict** IDF 2%, RDL 1.5%", withEvidence).length, 1);
});

test("Search source selector rejects a KEBS PDF URL when no document text was extracted", () => {
  const select = loadServerFunction(server, "selectKenyaImportDisplaySources");
  const urlOnly = [{
    uri: "https://www.kebs.org/wp-content/uploads/2025/07/PUBLIC-NOTICE-VALIDATION-OF-USED-MOTOR-VEHICLES.pdf",
    title: "Validation of Used Motor Vehicle Importation Documents for Vehicles Subject to Destination Inspection",
    snippet: ""
  }];
  assert.equal(select("QISJ validation and destination inspection", urlOnly).length, 0);
});
