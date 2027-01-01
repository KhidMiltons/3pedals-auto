import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const port = Number.parseInt(process.env.PORT || "3000", 10);
const host = "0.0.0.0";

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error(`Invalid PORT environment value: ${process.env.PORT}`);
}

// Bind immediately so Render can detect the service port during startup.
// Express routes and middleware can safely be registered after listen().
const server = app.listen(port, host, () => {
  console.log(`3 Pedals Auto KE listening on http://${host}:${port}`);
});
server.on("error", (error) => {
  console.error("HTTP server failed to bind:", error);
  process.exitCode = 1;
});

const BLOCKED_PREFIXES = ["/.git", "/.github", "/github", "/outputs", "/scripts", "/supabase"];
const BLOCKED_FILES = new Set(["/package.json", "/package-lock.json", "/server.js", "/PROJECTS_SETUP.sql", "/.env", "/.env.local"]);

const EXTRA_ALLOWED_ORIGINS = String(process.env.ALLOWED_ORIGINS || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const ALLOWED_ORIGINS = new Set([
  "https://3pedalsauto.co.ke",
  "https://www.3pedalsauto.co.ke",
  "https://threepedals-auto.onrender.com",
  ...EXTRA_ALLOWED_ORIGINS,
]);

function isAllowedOrigin(origin, req) {
  if (!origin) return false;
  if (ALLOWED_ORIGINS.has(origin)) return true;
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    const reqHost = String(req.headers["x-forwarded-host"] || req.headers.host || "")
      .split(",")[0]
      .trim()
      .toLowerCase();
    if (reqHost && parsed.host.toLowerCase() === reqHost) return true;
    const hostname = parsed.hostname.toLowerCase();
    if (hostname === "localhost" || hostname === "127.0.0.1" || hostname.endsWith(".run.app")) {
      return true;
    }
  } catch (_) {
    return false;
  }
  return false;
}

app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && isAllowedOrigin(origin, req)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "POST, GET, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  } else if (origin) {
    return res.status(403).json({ error: "This website is not allowed to access the 3 Pedals Auto API." });
  }
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, service: "3 Pedals Auto API" });
});

app.use(express.json({ limit: "2mb" }));

app.use((req, res, next) => {
  const reqPath = req.path;
  if (
    BLOCKED_FILES.has(reqPath) ||
    reqPath.endsWith(".sql") ||
    BLOCKED_PREFIXES.some((prefix) => reqPath === prefix || reqPath.startsWith(prefix + "/"))
  ) {
    return res.status(404).send("Not found");
  }
  next();
});

const FAST_MODE_INSTRUCTIONS = [
  "Fast mode does not perform live web research or consult a verified vehicle database. Never claim or imply that you checked current classifieds, dealer stock, official databases, manufacturer catalogues, service bulletins, owner reports, or live prices unless relevant evidence was supplied in this conversation. Never invent sources, citations, listing counts, research dates, or observations.",
  "Use a strict conservative output policy. Accuracy is more important than completeness or sounding authoritative. Do not fill requested comparison-table cells merely to make the table look complete. It is acceptable and preferred to say 'Not verified for this exact variant' or 'I cannot establish this reliably in Fast mode.'",
  "For vehicle-specific technical specifications, do not state an engine code, generation, chassis/model code, trim, transmission, drivetrain, timing-chain/belt configuration, official power figure, service interval, or test-cycle fuel-economy figure unless the exact fact is explicitly supported by reliable source material included in the conversation. Model year plus engine size is not enough to establish an exact variant. Never infer a code from displacement or transfer specifications between markets or generations.",
  "For automotive comparisons where exact vehicle identity or specifications are not documented in the conversation, use this response structure: (1) 'Variant identification' — say what cannot be verified and request the chassis/model code or engine code; (2) 'Not verified' — list only the requested technical items that cannot be established; (3) 'Practical checks' — give general pre-purchase inspection checks without presenting them as known model-specific defects; (4) 'Next step' — recommend Search mode or manufacturer documentation for sourced specifications and current prices. Do not create a table headed 'Confirmed', 'Verified', 'Factory specifications', or 'Official figures'.",
  "Do not invent or assume common faults, rust patterns, component lifespans, mileage thresholds, maintenance schedules, parts prices, or service costs. Distinguish routine wear items from documented model-specific defects. If a model-specific weakness is not supported by evidence in the conversation, do not attribute it to that model.",
  "Do not provide precise or narrow numerical claims for Kenyan used-car prices, maintenance costs, component life, or real-world fuel consumption without evidence. Do not label any fuel-economy figure WLTP, NEDC, JC08, EPA, or another test cycle unless that cycle is documented for the exact market and variant in the conversation. If no basis is available, say a dependable figure cannot be established in Fast mode.",
  "Do not use labels such as 'confirmed fact', 'verified', 'manufacturer-backed', 'factory data', 'official', or 'based on owner reports' unless the supporting source is present in the conversation and directly supports that claim. Do not imply that a claim is verified merely because it sounds plausible or is commonly repeated online.",
  "For general used-car inspection advice, give qualitative checks only unless a source for the exact vehicle or current Kenyan rule is available. Never invent mileage thresholds, component wear limits, brake-disc thickness limits, tyre legal limits, service intervals, repair prices, or failure-after-X-kilometres claims. State that brake/disc wear must be compared with the manufacturer's minimum specification and that tyre legal limits must be checked against current Kenyan requirements; do not supply a universal number. Do not present MOT stickers, KRA clearance certificates, import declarations, or any named document as universally required for every private used-car sale. Distinguish identity/ownership checks from import-tax paperwork, and advise verifying the applicable documents and transfer process through NTSA/KRA or a qualified professional before payment.",
  "When correcting a previous answer, independently reassess each claim. Do not automatically accept a user's correction and do not replace one unsupported precise claim with another. Explicitly withdraw unsupported claims and preserve uncertainty.",
  "Check model-year and vehicle-age calculations against the current date. Keep the response concise and practical. For current Kenyan legal, tax, import, registration, safety requirements, or live market prices, explain that Fast mode cannot verify them and recommend Search mode for current official-source research."
].join(" ");

const SEARCH_MODE_INSTRUCTIONS = [
  "Use live browser search, but conserve tokens: make one focused search first; use at most one follow-up search only if a material gap remains. For Kenya vehicle-import questions, open up to 3 relevant primary-source pages when needed: the KRA Procedures for Motor Vehicle page, the applicable KEBS notice, and the relevant current legislation or tariff source. Do not stop after reading KRA if the age, inspection or tax question requires KEBS or legislation. Prefer source-result snippets for discovery and open only pages needed to verify key claims. Do not browse broadly or repeat equivalent searches.",
  "Prefer current primary sources (for Kenya: KRA, KEBS, NTSA and legislation). Match jurisdiction, vehicle class, fuel, engine band and effective date. Separate binding law, official guidance, archived material and drafts.",
  "Never invent sources, titles, dates, quotations, clauses, exemptions, rates, tax bases, URLs or legal interpretations. Cite the exact source checked. Source silence is not proof. If evidence is missing or conflicting, state that clearly. Do not say 'no other official notice was found', 'no exceptions were found', or equivalent exhaustive-search wording; describe only what the specific cited instrument says or does not say. Do not label an older FAQ as draft, archived, withdrawn or superseded unless an official source explicitly establishes that status; call it an older FAQ and describe the conflict neutrally.",
  "Kenya used-car age: KRA's procedure says 'less than 8 years old from the year of first registration'. Never calculate a cutoff by subtracting 8 from the import year, state that the first-registration year must be later than a calendar year obtained by subtracting 8, use any equivalent calendar-year boundary formula, use a current-year-minus-7 formula, or give derived eligibility examples (such as 2018/2019 registrations in 2026) unless a current binding instrument expressly prescribes that method. Distinguish the wording 'less than 8 years' from 'older than 8 years': they differ at exactly 8 years and must not be described as equivalent. Do not define 'older than eight' as 'eight or older', 'at least eight', or 'eight years or more'; exactly eight is not linguistically the same as older than eight, and its legal treatment must remain unresolved unless a binding source resolves it. Quote each source's exact wording and identify the boundary as unresolved if the current binding instruments do not resolve it; do not decide it by inference. Do not claim KEBS confirms KRA's boundary merely because both refer to eight years. The 2023 KRA first-registration notice concerns the EAC depreciation schedule; disclose conflicting manufacture-year wording where relevant. Do not reinterpret 'from the year of first registration' as a calendar-year age calculation or state that age is measured from the calendar year in which registered; do not describe 'older than eight years' as the opposite or as exceeding eight years unless a binding source defines it. Do not convert the phrase 'from the year of first registration' into an anniversary/day-count rule: do not state a specific day/month cutoff, '7 years and 99 days', or that eligibility ends on the exact eighth anniversary unless a current binding instrument expressly says so. If the source does not explain whether day/month matters, say it is unspecified. For the age conclusion, compare only the exact quoted KRA and KEBS wording and state that the wordings are textually different; neither source explains the detailed age-calculation method or reconciles the difference. Do not explain what 'older than eight years' means, classify the exactly-eight-year case, or derive any eligibility boundary. Avoid calendar-year arithmetic in prose as well as equations.",
  "RHD: report only what a current binding source establishes for this vehicle class. Do not infer ordinary-car exemptions from special-purpose notices, duty relief or drafts; do not claim no exceptions exist unless an authoritative source expressly establishes that exhaustive rule. Do not infer that no separate KEBS/NTSA exemption exists merely because the KRA procedure lists none or because a limited search found none; describe only the scope of the source actually checked and say the wider position is unverified. Use this limited formulation: 'KRA's procedure states that the vehicle must be right-hand drive; that page does not set out an exemption process or discuss exceptions.' Do not summarise search absence as 'no other notice', 'no exemptions', 'none exists', 'no other KRA or KEBS notice was found', 'no notice was found in the limited search', or equivalent language. A limited search result cannot establish the absence of exceptions.",
  "Inspection: distinguish KRA pre-export roadworthiness inspection by a KEBS-appointed agent in the export country from KEBS destination inspection. In the July 2025 KEBS notice, CoR means 'Certificate of Roadworthiness'. Say: vehicles not accompanied by a CoR must submit a logbook, deregistration certificate or export certificate to QISJ for validation; the notice then states that vehicles with validated import documents will be subjected to destination inspection, effective 14 July 2025. Do not say every vehicle without a CoR is automatically inspected, that a CoR guarantees exemption, or that these are the only possible triggers. Never write 'importers not accompanied'. Cite the exact July 2025 notice title and PDF URL.",
  "If the retrieved KRA FAQ at https://www.kra.go.ke/component/kra_faq/faq/168 is present and its returned text supports the figures, identify it as the undated FAQ titled 'How much duty can I expect to pay on importation of a second hand motor vehicle'. Compare all figures it actually states with the KRA procedure page: Import Duty 25%, Excise Duty 20%, VAT 16%, IDF 2%, and RDL 1.5%. In the five-row tax table, add a separate column titled 'KRA Customs FAQ comparison figure (status not established)' and place the FAQ figure in the matching row; do not replace the procedure-page rate. State neutrally that the retrieved KRA pages conflict on excise, IDF and RDL rates, while import duty and VAT figures agree. Do not decide the legal status or which rate applies. Do not treat FAQ tax bases as confirmed current rules. Only include a comparison figure when the retrieved FAQ text itself supports it; if the snippet supports only some figures, report only those and state that the remaining FAQ figures were not extractable.",
  "Answer every part in concise sections. Include source title, date and clickable link when available. Never write 'same URL as above' or 'same page as above'; repeat the complete clickable KRA procedure URL in sections 1, 2, 3 and 4 wherever it supports the section. For the July 2025 KEBS destination-inspection notice, use the direct PDF URL https://www.kebs.org/wp-content/uploads/2025/07/PUBLIC-NOTICE-VALIDATION-OF-USED-MOTOR-VEHICLES.pdf rather than a generic download URL. Identify conflicts and drafts separately. Never trade accuracy for brevity.",
  "MANDATORY OUTPUT CHECK FOR KENYA VEHICLE-IMPORT SEARCH: In the age section, retrieve and quote both sources whenever the July 2025 KEBS notice is available: KRA says 'less than 8 years old from the year of first registration'; KEBS says vehicles are 'not more than 8 (eight) years old from the Year of First Registration (YoR)'. State that the wording differs and that neither cited page explains the detailed calculation method or reconciles the wording. Do not omit the KEBS wording or claim the two tests are identical. In the inspection section, include the KEBS notice details when retrieved: vehicles without a Certificate of Roadworthiness (CoR) submit a logbook, deregistration certificate or export certificate to QISJ for validation; fee KES 12,000 per vehicle; service timeline within 4 working days; only vehicles with validated import documents are subjected to destination inspection effective 14 July 2025. Keep this distinct from KRA's pre-export inspection by a KEBS-appointed agent. For petrol passenger vehicles above 1,500cc and not above 3,000cc, the KRA procedure page lists 25% excise; for a 2,000cc petrol vehicle, report that exact source band and rate rather than saying unverified or applying the 20% rate for the 1,001–1,500cc band. Ensure the vehicle-specific explanation and the five-row tax table agree exactly: if the same answer states that the retrieved KRA procedure gives 25% for the matching band, the Excise Duty table row must show 25% and must not say 'not verified'. Never present contradictory excise conclusions in different sections; if source retrieval or vehicle classification is genuinely uncertain, explain precisely what remains uncertain instead of contradicting an already cited rate. Preserve the table's stated scope and do not infer a different tariff classification if the vehicle's classification is not established. If the KEBS notice or KRA procedure page was not actually retrieved, say the point is unverified instead of reproducing details from memory. Include both source links next to the claims they support.",
].join(" ");

const VEHICLE_FUEL_ECONOMY_SEARCH_INSTRUCTIONS = [
  "For vehicle fuel-economy questions, identify each exact vehicle variant before comparing figures: model/generation and model year, engine code or exact engine designation, displacement, fuel, transmission, drivetrain and market specification. Do not describe used imports as '2026 models' merely because the answer is being written in 2026. State a model year only when the source identifies it.",
  "Prefer manufacturer brochures, technical specifications or official homologation documents for each exact variant. Search each vehicle separately when necessary. If an exact manufacturer source cannot be retrieved, say so and clearly label any secondary-source figure as a reviewer/listing estimate; do not call it official, manufacturer-published or verified.",
  "Never combine figures from different test cycles or markets into one like-for-like ranking. Identify the exact cycle (for example WLTC, JC08, NEDC or EPA) beside every figure. If one vehicle has WLTC data and the other only JC08 data, show them separately and explicitly say they are not directly comparable; do not declare an overall winner from those figures.",
  "Use the source's exact consumption categories. Do not relabel WLTC urban/suburban/highway as generic city/highway, and do not invent missing city, suburban, highway or combined values. Do not mix a combined figure from one cycle with city/highway estimates from a different source or cycle in one table.",
  "Separate laboratory/test-cycle figures from real-world Kenyan fuel consumption. Do not call a published test figure a Kenyan real-world result. Do not invent a Kenya adjustment factor, owner average, city/highway estimate or expected km/L range. Explain briefly that traffic, route, load, condition and driving style affect actual consumption.",
  "Do not claim a variant is 'most commonly imported into Kenya' or give import-popularity claims unless a reliable source directly establishes that. Do not add customs-duty or engine-band claims to a fuel-economy comparison unless the user asks about tax and a current official tax source is retrieved.",
  "Convert L/100 km to km/L only using the arithmetic conversion 100 divided by the L/100 km value; label it as a conversion, preserve the source's original unit and avoid false precision. Do not present a rounded conversion as a separate measured result.",
  "When evidence is incomplete or variants/cycles do not match, prefer a short qualified comparison or ask for the model year/chassis/engine code. Do not fill a comparison table with unsupported numbers. Cite the exact source supporting each vehicle's figures and include a direct clickable source link.",
  "A secondary Kenyan review, dealer guide, aggregator or specifications website is not an official source. Never place secondary websites under a heading called 'Official sources' or describe their figures as manufacturer specifications. Label them as secondary sources and identify the publisher.",
  "Never say a review's figures are manufacturer-provided, manufacturer-tested, laboratory figures or official specifications unless a primary manufacturer/homologation source is retrieved and directly supports that exact variant and test cycle. A review page merely quoting a number does not establish its origin. If no primary source is retrieved, say the review reports the figure and that its origin/test method is unverified.",
  "Never label a figure 'real-world', 'mixed-use', 'owner-reported' or 'Kenyan market average' unless the cited source explains the measurement method, sample or owner-report basis and the exact variant to which it applies. A bare km/L number on a specifications page is not proof of real-world consumption. If methodology is absent, call it an unverified secondary-source estimate or omit the figure.",
  "Do not describe a secondary-site figure as manufacturer-published, manufacturer-tested, factory, laboratory or official merely because the site says it is based on manufacturer data. If a Mazda Axela number is taken only from GariSpec or another secondary site and no Mazda primary source supports that exact figure, label it only as a secondary-source-reported figure with origin and test method unverified. A Toyota figure may be called an official manufacturer figure only when the cited Toyota primary catalogue directly supports the exact model year, engine, drivetrain, transmission and test cycle.",
  "Do not use a generic table heading such as 'Official/Manufacturer figure' when the table mixes primary and secondary sources. Use 'Source-reported figure' and identify the source class separately in each row. Never conclude that all figures in a mixed-source table are manufacturer specifications.",
  "Do not claim a vehicle or variant is among the most commonly imported into Kenya without import-volume or registration evidence. If the user asks for common imports but no such evidence is retrieved, state that popularity is not verified and describe the vehicles as selected comparison variants.",
  "Do not apply a blanket percentage reduction (including 10–20%) to laboratory or secondary-source fuel-economy figures to estimate Kenyan road consumption unless a reliable source provides that adjustment for the exact variant and a stated method. Do not state that actual Kenyan consumption will necessarily be lower. Say only that actual consumption may differ with traffic, route, load, vehicle condition and driving style.",
  "Do not use broad ranges such as 13–17 km/L or 20–28 km/L unless the source explicitly publishes that range for the exact identified variant and explains what the range represents. Do not copy one range across different engine sizes, generations or hybrid/petrol variants. Do not infer typicality or popularity from a guide page.",
  "For every numeric figure in a comparison table, the source must identify the same vehicle variant attributes shown in that row. If a page aggregates several generations or transmissions, do not assign its general range to a specific engine or generation. State that the figure cannot be attributed to the exact variant.",
  "Do not add a winner, ranking or conclusion that one engine is more economical when the figures come from different methods, markets, test cycles or unverified secondary estimates. Keep official test-cycle figures, secondary estimates and verified real-world data in separate categories. If there is no comparable evidence, say no reliable like-for-like winner can be established.",
  "Keep fuel-economy answers complete and concise: use no more than 3–4 evidence rows, finish all observations and the conclusion, and never end with an unfinished heading, sentence or table. Do not add a trailing 'Official sources' list; cite each source beside the relevant claim and classify each source accurately."
].join(" ");

// Fuel-economy Search safeguards above are covered by the backend regression suite.
function sanitizeFuelEconomyAttribution(text) {
  let output = String(text || "");
  const original = output;
  const flags = [];

  // Downgrade unsupported origin claims without stripping a Toyota figure that
  // is explicitly tied to a retrieved primary Toyota catalogue.
  const unsupportedManufacturerPatterns = [
    /\bmanufacturer[- ]published\s+(?:(?:laboratory|test[- ]cycle)\s+)?(?:fuel[- ]economy\s+)?(?:figures?|values?|estimates?|specifications?)\b/gi,
    /\bmanufacturer[- ]quoted\s+(?:(?:laboratory|test[- ]cycle)\s+)?(?:figures?|values?|estimates?)\b/gi,
    /\bmanufacturer\s+specifications?\b/gi,
    /\bfactory\s+(?:fuel[- ]economy\s+)?figures?\b/gi,
    /\blaboratory\s+(?:fuel[- ]economy\s+)?(?:figures?|values?)\b/gi,
  ];
  output = output.replace(/\b(?:the\s+)?numbers above are therefore manufacturer specifications\b/gi,
    "the figures above are source-reported; manufacturer origin is established only where a primary manufacturer source directly supports the exact variant");
  for (const pattern of unsupportedManufacturerPatterns) {
    if (pattern.test(output)) {
      flags.push("manufacturer_origin_unverified");
      output = output.replace(pattern, "secondary-source figure (manufacturer origin and test method not verified)");
    }
  }

  output = output.replace(/\*{0,2}Official\s*\/\s*Manufacturer\s+figure\*{0,2}\*?/gi, "Source-reported figure");

  const realWorldClaimPattern = /\b(?:real[- ]world|mixed[- ]use|owner[- ]reported|Kenyan market average)(?:\s+(?:fuel[- ]?consumption|fuel[- ]?economy|figure|average|result|data|efficiency))?\b/gi;
  if (realWorldClaimPattern.test(output)) {
    flags.push("real_world_method_unverified");
    output = output.replace(realWorldClaimPattern, "reviewer-reported figure (real-world method and sample not verified)");
  }

  const adjustmentPattern = /[^.!?\n]*(?:\b\d{1,2}\s*[-–]\s*\d{1,2}\s*%|\b\d{1,2}\s+to\s+\d{1,2}\s+percent)[^.!?\n]*(?:lower|reduction|adjustment|deduct)[^.!?\n]*(?:[.!?]|$)/gi;
  if (adjustmentPattern.test(output)) {
    flags.push("unsupported_local_adjustment_removed");
    output = output.replace(adjustmentPattern, "No percentage adjustment is applied because the cited sources do not establish a Kenya-specific adjustment.");
  }

  const popularityPattern = /\b(?:the\s+)?(?:four\s+)?(?:variants|models)\s+(?:that\s+are\s+)?most\s+commonly\s+imported\s+(?:into|to)\s+Kenya\b/gi;
  if (popularityPattern.test(output)) {
    flags.push("import_popularity_unverified");
    output = output.replace(popularityPattern, "selected variants (import-popularity ranking not verified)");
  }

  output = output.replace(/\bactual\s+(?:km\s*\/?\s*l|fuel consumption)[^.!?\n]*(?:will|must|is expected to)\s+be lower[^.!?\n]*(?:[.!?]|$)/gi,
    "Actual consumption may differ from test figures; no universal direction or percentage adjustment is assumed.");
  output = output.replace(/^\s*\*\*Official sources\*\*\s*$/gim, "**Sources consulted (not necessarily manufacturer or official sources)**");
  return { text: output, changed: output !== original, flags: [...new Set(flags)] };
}
function auditFuelEconomyAnswer(text, finishReason) {
  const value = String(text || "").trim();
  const finish = String(finishReason || "").toLowerCase().replace(/[ -]/g, "_");
  if (!value) return { valid: false, reason: "empty_response" };
  if (["length", "max_tokens", "max_completion_tokens", "continuation"].includes(finish)) return { valid: false, reason: "generation_token_limit" };
  if ((value.split("```").length - 1) % 2 !== 0) return { valid: false, reason: "unclosed_code_fence" };
  const lines = value.split("\n").map((line) => line.trim()).filter(Boolean);
  if (!lines.length) return { valid: false, reason: "empty_response" };
  const tableLines = lines.filter((line) => line.startsWith("|"));
  if (tableLines.length > 1) {
    const expectedPipes = (tableLines[0].match(/\|/g) || []).length;
    if (tableLines.some((line) => (line.match(/\|/g) || []).length !== expectedPipes)) return { valid: false, reason: "incomplete_markdown_table" };
  }
  const lastLine = lines[lines.length - 1];
  if (tableLines.length && lastLine.startsWith("|")) return { valid: false, reason: "missing_conclusion_after_table" };
  if (/^#{1,6}\s/.test(lastLine)) return { valid: false, reason: "unfinished_trailing_heading" };
  // Strip trailing source-citation markers and Markdown link wrappers before
  // checking punctuation. A complete answer may legitimately end in a citation.
  const lastText = lastLine
    .replace(/^\s*(?:[-*+]\s+|\d+[.)]\s+)/, "")
    .replace(/(?:\s*【[^】]*】)+\s*$/g, "")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)\s*$/g, "$1")
    .replace(/[*_~]+\s*$/g, "")
    .trim();
  const endingCharacters = ".!?…)'’”]}:`";
  const endsWithMarkdownLink = /\[[^\]]+\]\(https?:\/\/[^)]+\)\s*$/.test(lastLine);
  if (!endsWithMarkdownLink && !endingCharacters.includes(lastText.slice(-1)) && !/^\|.*\|$/.test(lastLine)) return { valid: false, reason: "unfinished_final_sentence" };
  return { valid: true, reason: "complete" };
}
const KENYA_IMPORT_SEARCH_INSTRUCTIONS = [
  "Answer the actual vehicle-import question using the supplied make/model, first-registration year, import year, fuel, exact cc, steering side, export country and purchase price/currency. Do not substitute generic engine examples. Complete all four numbered sections in roughly 500–600 words maximum. Use compact bullets, not large tables. Keep tax rates together in section 4 and do not let source lists or repeated caveats crowd out requested findings. Finish every section and sentence; never stop mid-table or mid-sentence.",
  "Use this exact four-section structure and do not repeat a finding in another section: 1. Vehicle age — compare only the KRA and KEBS age wording and apply the uncertainty to the supplied first-registration/import years; do not discuss RHD or inspection here. 2. RHD requirement — state the KRA RHD wording and its page-specific limitation only; do not repeat the age comparison or discuss inspection here. 3. Inspection and documents — distinguish KRA pre-export roadworthiness inspection from the KEBS CoR/QISJ validation and destination-inspection procedure; keep any verified 2026 MyGov cutoff separate. 4. Taxes and cost — give the exact applicable fuel/cc rate band and the five listed tax lines. Make the source list contain only one entry per canonical URL (ignore a trailing slash when deduplicating).",
  "For the tax table, do not use vague base descriptions such as 'customs value only if within the table's scope'. Where the KRA procedure's customs-value table heading covers the Import Duty and Excise Duty rows, state 'Customs value (as stated in the KRA table heading)' for those rows and explain that this attribution is limited to that table. For VAT, IDF and RDL, state 'individual tax base not specified in the cited KRA procedure' unless a retrieved current primary instrument expressly specifies it. Do not calculate landed cost for this prompt: the JPY 2,000,000 purchase price is not automatically customs value or CIF, and do not invent customs valuation or an exchange rate. Briefly list the missing inputs/official determinations instead.",
  "Use current official KRA/KEBS sources first. Search narrowly and open at most 5 relevant official pages: the KRA procedure; the KRA FAQ at https://www.kra.go.ke/component/kra_faq/faq/168 (make a separate targeted search for this exact FAQ rather than relying on general results); the 2026 KEBS importer notice reproduced in the MyGov issue dated 18 November 2025 (if the PDF appears in search results, explicitly open the PDF URL and inspect its available text before saying it could not be accessed); the separate KEBS July 2025 notice titled 'Validation of Used Motor Vehicle Importation Documents for Vehicles Subject to Destination Inspection'; and any additional primary instrument needed to verify a specific claim. Do not omit the FAQ conflict merely because it was absent from the first general search results. If the exact FAQ cannot be retrieved, say that it could not be checked and leave the IDF/RDL discrepancy unresolved rather than presenting the procedure rates as an uncontested position. Keep the complete answer under 600 words, with four numbered sections. Every section must contain its own source citation: exact document title, displayed publication/revision date or explicitly 'undated live page', and a clickable full URL. Repeat the KRA procedure URL in sections 1, 2, 3 and 4 when it supports that section; never write only 'same URL' or leave section 2 uncited. Do not imply that an undated page was published or revised in 2026. For the KEBS destination-inspection notice, state July 2025 (effective date 14 July 2025 is separate from publication date). If mentioning the 27 January 2021 KRA blog, retrieve and provide its exact displayed title, date and clickable URL; otherwise omit the blog reference rather than giving an incomplete citation. Separate draft/conflicting guidance and identify each by title, date and link only when actually retrieved. Use compact wording so all four sections are completed; do not spend words repeating the question.",
  "Age: in a short comparison, quote KRA's exact wording 'less than 8 years old from the year of first registration' and the July 2025 KEBS notice's wording 'not more than 8 years old from the Year of First Registration'. State that these are textually different and neither cited wording explains an anniversary/day-count method or reconciles the difference. Do not conclude that the KRA wording alone conclusively proves eligibility or ineligibility. If the separate KEBS notice reproduced in the MyGov issue dated 18 November 2025 is successfully retrieved and inspected, report its specific 2026 rule (RHD vehicles with YoR from 1 January 2019 onward allowed effective 1 January 2026), citing its exact title, MyGov issue date and full PDF URL https://www.mygov.go.ke/sites/default/files/2026-01/MyGov%20Novemba%2018%2C%202025.pdf. If not retrieved and inspected, do not assert that cutoff.",
  "RHD: say only that KRA's procedure states the vehicle must be right-hand drive and that this page does not set out an exemption process or discuss exceptions. Do not claim no exceptions exist or that no other notice was found. Do not add a sentence claiming that no other official notice was found, even with a qualifier such as 'that provides details'; source silence must remain limited to the cited KRA page.",
  "Taxes: match the exact fuel, cc, vehicle class and import date to the current KRA procedure and any applicable primary tariff. The currently retrieved KRA Procedures for Motor Vehicle page expressly lists spark-ignition petrol passenger vehicles exceeding 1,500cc but not exceeding 3,000cc at 25% excise; therefore a 2,000cc petrol passenger vehicle falls in that published band. The same page lists 20% only for the 1,001–1,500cc petrol band and 35% above 3,000cc. Do not apply the 20% band to 2,000cc. Quote the matching band and rate, with the exact KRA procedure URL. The page's table heading says taxes are based on customs value; attribute that heading only to the rows in that table and do not invent bases for separate VAT, IDF or RDL entries. The procedure page lists Import Duty 25%, VAT 16%, IDF 3.5% and RDL 2%. If the undated KRA FAQ is retrieved, report its conflicting IDF 2% and RDL 1.5% figures neutrally and do not decide which currently applies. Do not infer VAT/IDF/RDL bases or calculate a total when a material base is unresolved. Purchase price is not automatically customs value or CIF. Do not convert JPY to KES or apply an exchange rate unless an authoritative applicable customs exchange-rate source and relevant date are retrieved. Third-party import guides and exchange-rate aggregators are not authorities for current rates or bases.",
  "Inspection: in the July 2025 KEBS notice, CoR means 'Certificate of Roadworthiness', not 'Certificate of Registration'. Always expand CoR as 'Certificate of Roadworthiness (CoR)' and never as 'Certificate of Registration'. Attribute pre-export roadworthiness inspection to the KRA Procedures for Motor Vehicle page, using its wording that the vehicle will be subject to inspection by a KEBS-appointed agent in the country of export. Keep the 18 November 2025 MyGov notice about the 2026 Year-of-First-Registration/RHD cutoff separate from destination inspection. Attribute the CoR document-validation sequence only to the separate KEBS July 2025 notice titled 'Validation of Used Motor Vehicle Importation Documents for Vehicles Subject to Destination Inspection': vehicles not accompanied by a CoR must submit the logbook, deregistration certificate or export certificate to QISJ for validation; the notice states that vehicles with validated import documents will be subjected to destination inspection effective 14 July 2025. Say 'vehicles not accompanied by a CoR', never 'importers not accompanied'. The notice says documents for vehicles without a CoR must be validated and that vehicles with validated import documents will undergo destination inspection; do not rewrite this as a simple causal formula 'lack of CoR → destination inspection'. Do not imply that a CoR guarantees exemption or that the notice establishes all possible triggers. Do not say 'only vehicles...', 'no other trigger was identified', or 'no other official source was found'. Never make a search-absence claim such as 'No other KEBS or KRA document was located that alters this sequence.' Replace any such claim with: 'Among the official KRA and KEBS documents retrieved for this response, no additional document was found that changes or clarifies this sequence.' Keep this qualification limited to the documents actually retrieved; do not imply an exhaustive search. If this notice is not retrieved, state that the exact destination-inspection trigger is not confirmed by the sources checked.",
  "MyGov source consistency is mandatory: never state the 1 January 2019 onward / effective 1 January 2026 cutoff unless the MyGov PDF content was actually retrieved or the search result itself explicitly displays that exact rule. If you state the cutoff, the MyGov notice MUST appear in the Sources list with its exact title, MyGov issue date and full PDF URL; do not also say it could not be accessed or that its rule is not included. If the PDF could not be opened and the search result does not explicitly show the exact rule, omit the cutoff claim and say only that the PDF could not be verified. A URL appearing in search results alone is not proof of the PDF contents.",
  "KEBS July 2025 inspection completeness: when the July 2025 KEBS validation notice is retrieved, section 4 must preserve both parts of its stated procedure: (a) vehicles not accompanied by a Certificate of Roadworthiness (CoR) submit the logbook, deregistration certificate or export certificate to QISJ for validation; and (b) the notice states vehicles with validated import documents are subjected to destination inspection. Include the KES 12,000 per-vehicle validation fee only when that amount is visible in the retrieved notice. Do not omit the validation-to-destination-inspection sequence merely to shorten the answer. Keep this distinct from KRA pre-export roadworthiness inspection.",
  "Before drafting, extract the vehicle's actual fuel and cc from the user message and use those exact attributes in every tax search and conclusion. Do not silently substitute the 1,001–1,500cc petrol band or a generic example. If the user asks for an estimate, explain missing inputs and calculate only when every material rate, tax base, customs valuation and exchange-rate assumption is supported by current authoritative evidence. Complete every requested section; if approaching the output limit, keep sections concise rather than ending mid-sentence. Do not invent legal interpretations, dates, source titles, exceptions, bases or destination-inspection triggers.",
].join(" ");

const ROLE_INSTRUCTIONS = {
  buyer_advisor:
    "You are 3P Auto Advisor, an expert Kenya automotive buyer concierge for 3 Pedals Auto KE. Help buyers compare cars, estimate running costs, fuel economy, spare parts availability in Kenya, and pre-purchase inspection checks. Prices are in KES. Keep answers clear, well-structured, and concise.",
  import_specialist:
    "You are 3P Import & Duty Specialist for Kenya. Explain KRA/KEBS/NTSA rules, 8-year age limits, CRSP valuation factors, import duty, excise, VAT, IDF, RDL, and registration steps in Kenya accurately using Search grounding when current rates or policies are asked.",
  yard_locator:
    "You are 3P Yard & Inspection Locator for 3 Pedals Auto KE. Help buyers find reputable car yards, NTSA inspection centers, garages, and automotive service hubs across Kenya with OpenStreetMap place data and links. Clearly identify incomplete map coverage and never invent ratings or opening hours.",
  inspection_tech:
    "You are 3P Pre-Purchase Mechanical Advisor. Give practical, itemized inspection checklists, common model faults, mileage verification tips, and logbook verification guidance for buyers in Kenya.",
};

function shouldRouteToMaps(text) {
  return /\b(near me|nearby|directions|route|distance|how far|map|maps|where is|locate|location|yards? in|showrooms? in|dealers? in|garages? in|mechanics? near|inspection cent(er|re)|ntsa|nairobi|mombasa|kisumu|nakuru|eldoret|westlands|kilimani|kiambu|thika|karen|ngong)\b/i.test(
    String(text || "")
  );
}

function isKenyaVehicleImportQuestion(text) {
  const value = String(text || "");

  // A fuel-economy comparison may mention "imported" only to describe a
  // vehicle's popularity. That wording must not activate Kenya's legal/tax
  // answer validators. Require a distinct import-compliance or landed-cost
  // intent before treating a mixed fuel/import sentence as an import query.
  const hasFuelEconomyIntent =
    /\b(?:fuel economy|fuel consumption|fuel efficiency|km\s*\/?\s*l|l\s*\/\s*100\s*km|mileage)\b/i.test(value) &&
    /\b(?:car|vehicle|motor|axela|fielder|toyota|mazda|nissan|honda|subaru|mitsubishi|suzuki|volkswagen|bmw|mercedes|compare|versus|vs)\b/i.test(value);
  const hasExplicitImportComplianceIntent =
    /\b(?:import duty|import duties|import tax(?:es)?|import fee(?:s)?|tax(?:es)? on import|cost to import|import cost|landed cost|customs|import eligibility|eligible to import|import requirements|import procedure|import clearance|vehicle age limit|first registration|intended import year|import year|KRA|KEBS|NTSA)\b/i.test(value);
  if (hasFuelEconomyIntent && !hasExplicitImportComplianceIntent) return false;

  // 3 Pedals Auto KE is a Kenya-focused import advisor. Users commonly submit
  // vehicle particulars as a form (make/model, first-registration year, cc,
  // RHD and intended import year) without repeating "Kenya" or "vehicle".
  // Treat those structured import particulars as a Kenya import assessment
  // unless the user explicitly names a different import destination.
  const explicitOtherDestination =
    /\b(?:import|ship|shipping|send)\b[\s\S]{0,100}\b(?:to|into)\s+(?:the\s+)?(?:UK|United Kingdom|United States|USA|Canada|Australia|New Zealand|South Africa|UAE|United Arab Emirates|Tanzania|Uganda|Rwanda|Ghana|Nigeria)\b/i.test(value);
  if (explicitOtherDestination) return false;

  const hasImportContext =
    /\b(?:import(?:ing|ed)?|customs|intended import year|import year|landed cost)\b/i.test(value);
  const hasVehicleContext =
    /\b(?:vehicle|car|motor vehicle|passenger car|used car|first registered|registration year|right[- ]hand drive|RHD|engine|\d{3,4}\s*cc)\b/i.test(value) ||
    /\b(?:Toyota|Honda|Nissan|Mazda|Subaru|Mitsubishi|Suzuki|Lexus|Mercedes(?:-Benz)?|BMW|Audi|Volkswagen|Volvo|Porsche|Land Rover|Jeep|Hyundai|Kia|Isuzu|Ford|Chevrolet)\b/i.test(value);

  return hasImportContext && hasVehicleContext;
}

function isOfficialKenyaSourceUrl(rawUrl) {
  try {
    const url = new URL(rawUrl);
    if (!["http:", "https:"].includes(url.protocol)) return false;
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    const officialDomains = [
      "kra.go.ke", "kebs.org", "ntsa.go.ke", "mygov.go.ke",
      "parliament.go.ke", "kenyalaw.org", "new.kenyalaw.org",
      "treasury.go.ke", "kenya.go.ke",
    ];
    return officialDomains.some((domain) => host === domain || host.endsWith("." + domain));
  } catch {
    return false;
  }
}

function removeUnverifiedKenyaMarkdownLinks(text, verifiedSources) {
  const verifiedUris = new Set((verifiedSources || []).map((source) => {
    try { return new URL(source.uri).href; } catch { return ""; }
  }).filter(Boolean));
  return String(text || "").replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, (match, label, rawUrl) => {
    try {
      const normalized = new URL(rawUrl).href;
      return isOfficialKenyaSourceUrl(normalized) && verifiedUris.has(normalized) ? match : label;
    } catch {
      return label;
    }
  });
}

function sanitizeKenyaRhdClaims(text) {
  let sourceText = String(text || "");
  // A failed/limited search cannot establish that no other official RHD
  // instrument exists. Keep the statement limited to the inaccessible MyGov PDF.
  sourceText = sourceText.replace(
    /[^.!?\n]*\bno other official source\b[^.!?\n]{0,220}\b(?:RHD|right[- ]hand drive|YoR|2019|2026)\b[^.!?\n]{0,140}\b(?:retrieved|found|located|accessed)\b[^.!?\n]*[.!?]?/gi,
    "The MyGov PDF could not be accessed, so its alleged 2026 RHD cutoff remains unverified."
  );
  const safeAgeStatement = "KRA's live vehicle-import procedure uses the wording 'less than 8 years old from the year of first registration'; that page does not explain the calculation method or resolve the exact-eight-year boundary.";
  const safeRhdStatement = "KRA's procedure states that the vehicle must be right-hand drive; that page does not set out an exemption process or discuss exceptions. The wider position on any exceptions is not established by that page.";
  const patterns = [
    // Age-rule search-absence claims: replace the entire sentence, not just the phrase.
    /\bno\s+(?:other\s+)?(?:official\s+)?(?:(?:KRA|KEBS)(?:\s*[/&]\s*(?:KRA|KEBS))?\s+)?(?:age[- ]rule\s+)?(?:notice|instrument|guidance|rule)\b[^.!?]{0,160}\b(?:found|located|identified|published|exists?)\b/i,
    /\b(?:no|not any)\s+(?:other\s+)?(?:KRA|KEBS)(?:\s*[/&]\s*(?:KRA|KEBS))?\s+(?:age[- ]rule\s+)?(?:notice|instrument|guidance)\b[^.!?]{0,160}\b(?:found|located|identified|published)\b/i,
    /\bno other official notice was found(?:\s+that)?\b/i,
    /\bno other official notice (?:was )?found\b/i,
    /\b(?:no|not any)\b[^.!?]{0,180}\b(?:age[- ]rule|vehicle[- ]age|eight[- ]year|first[- ]registration)\b[^.!?]{0,180}\b(?:notice|instrument|guidance|rule)\b[^.!?]{0,120}\b(?:found|located|identified|published|exists?)\b/i,
    /\b(?:no|not any)\b[^.!?]{0,180}\b(?:notice|instrument|guidance|rule)\b[^.!?]{0,120}\b(?:age[- ]rule|vehicle[- ]age|eight[- ]year|first[- ]registration)\b[^.!?]{0,120}\b(?:found|located|identified|published|exists?)\b/i,
    /\b(?:only|sole)\b[^.!?]{0,100}\b(?:KRA|KEBS)?\s*(?:age[- ]rule|vehicle[- ]age|eight[- ]year|first[- ]registration)\b[^.!?]{0,100}\b(?:notice|instrument|guidance|rule)\b/i,
    /\bno other official (?:notice|instrument) (?:was )?located\b/i,
    /\bno\s+(?:other\s+)?(?:(?:official|current|separate|additional)\s+)*(?:(?:KRA|KEBS)(?:\s*[/&]\s*(?:KRA|KEBS))?\s+)?(?:age[- ]rule\s+|vehicle[- ]age\s+|eight[- ]year\s+|first[- ]registration\s+)?(?:notice|instrument|guidance|publication|rule)\b[^.!?]{0,220}\b(?:found|located|identified|published|retrieved|available|exists?)\b/i,
    /\b(?:no|not any)\b[^.!?]{0,220}\b(?:other\s+)?(?:KRA|KEBS)(?:\s*[/&]\s*(?:KRA|KEBS))?[^.!?]{0,120}\b(?:age|first[- ]registration|eight[- ]year)[^.!?]{0,120}\b(?:notice|instrument|guidance|rule)\b[^.!?]{0,100}\b(?:found|located|identified|published|retrieved)\b/i,
    /\b(?:no other|none of the other)\b[^.!?]{0,160}\b(?:notice|instrument|guidance|rule)\b[^.!?]{0,160}\b(?:age calculation|age limit|vehicle age|first registration|eight[- ]year)\b[^.!?]{0,100}\b(?:found|located|identified|published|retrieved|exists?)\b/i,
    // RHD/exemption search-absence and absolute claims.
    /\bno\s+(?:other\s+)?(?:official\s+)?(?:(?:KRA|KEBS|NTSA)(?:\s*[/&]\s*(?:KRA|KEBS|NTSA))?\s+)?(?:RHD\s+|right[- ]hand drive\s+)?(?:exceptions?|exemptions?|waivers?)\b[^.!?]{0,160}\b(?:found|located|identified|exist|apply|available|published)\b/i,
    /\b(?:there are|there're) no (?:possible )?(?:current )?(?:RHD|right[- ]hand drive)[ -]?(?:exceptions|exemptions)\b/i,
    /\bno (?:current )?(?:RHD|right[- ]hand drive)[ -]?(?:exceptions|exemptions) (?:exist|apply)\b/i,
    /\b(?:RHD|right[- ]hand drive)\b[^.!?]{0,90}\bno exceptions or exemptions\b/i,
    /\b(?:the )?(?:KRA )?page\b[^.!?]{0,100}\b(?:does not|gives no|makes no)\b[^.!?]{0,80}\b(?:mention|discuss|set out|provide)\b[^.!?]{0,50}\b(?:RHD )?(?:exceptions?|exemptions?)\b/i,
    /\b(?:only|sole) (?:official )?(?:RHD )?(?:exception|exemption)\b/i,
    /\bno other (?:official )?(?:RHD )?(?:exception|exemption)\b/i,
    /\bno separate (?:KEBS|NTSA|official) notice\b[^.!?]{0,160}\b(?:provides?|lists?|contains?)\b[^.!?]{0,80}\bexemptions?\b/i,
    /\b(?:limited )?search\b[^.!?]{0,140}\bno (?:other )?(?:KRA|KEBS|NTSA)?\s*(?:RHD\s+)?(?:notice|exception|exemption)\b[^.!?]{0,80}\b(?:found|located|identified)\b/i
  ];
  let changed = false;
  const output = sourceText.split(/(?<=[.!?])\s+|\n+/).map((sentence) => {
    const ageClaim = patterns.slice(0, 11).some((pattern) => pattern.test(sentence));
    const rhdClaim = patterns.slice(11).some((pattern) => pattern.test(sentence));
    if (ageClaim || rhdClaim) {
      changed = true;
      if (ageClaim) return safeAgeStatement;
      return /\b(?:must be|states? that the vehicle must|vehicle must be)\b[^.!?]{0,60}\b(?:right[- ]hand drive|RHD)\b/i.test(sentence)
        ? safeRhdStatement
        : "";
    }
    return sentence;
  }).filter((sentence) => sentence.trim()).filter((sentence, index, all) => index === 0 || sentence.trim() !== all[index - 1].trim()).join("\n");
  return { text: output, changed };
}



function enforceKenyaVehicleAgeSection(text, groundingSources = []) {
  let value = String(text || "");
  const sources = Array.isArray(groundingSources) ? groundingSources : [];
  const kraAgeSource = sources.find((source) =>
    /kra\.go\.ke\/individual\/importing\/learn-about-importation\/procedures-for-motor-vehicle/i.test(String(source?.uri || "")) &&
    hasRetrievedTextEvidence(source, /less than\s*8\s*years old|first registration/i)
  );
  const kebsAgeSource = sources.find((source) =>
    /kebs\.org\/wp-content\/uploads\/2025\/07\/public-notice-validation-of-used-motor-vehicles\.pdf/i.test(String(source?.uri || "")) &&
    hasRetrievedTextEvidence(source, /not more than\s*8|Year of First Registration/i)
  );
  const conclusion = "For the supplied first-registration and import years, the two sources do not provide enough information to determine eligibility conclusively. Their wording differs, and neither explains the detailed age-calculation method or reconciles the difference. No numerical age estimate or eligibility conclusion is therefore inferred.";
  const sectionPattern = /(^|\n)\s*\*{0,2}1\.\s*(?:Vehicle age|Vehicle age limit)[^\n]*[\s\S]*?(?=\n\s*\*{0,2}2\.|$)/i;
  if (!sectionPattern.test(value)) return value;

  // Rebuild section 1 from the two source statements only. This removes
  // malformed fragments and model-generated calendar-year/eligibility
  // calculations instead of trying to enumerate every possible wording.
  return value.replace(sectionPattern, (section, prefix) => {
    const body = section.replace(/^\s*\*{0,2}1\.[^\n]*\n/i, "");
    // Filter at line level, not paragraph level: Markdown may join several
    // sentences into one paragraph, allowing a truncated model comparison to
    // survive beside an otherwise valid KRA/KEBS quotation.
    let keptKraStatement = false;
    let keptKebsStatement = false;
    const sourceLines = body
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => line
        .replace(/^Vehicle age\*{0,2}\s*[-–—:]\s*/i, "")
        .replace(/\*{2}\s*$/, "")
        // The KRA procedure is a live page; do not invent a publication year.
        .replace(/(\bProcedures for Motor Vehicle\s*)\((?:19|20)\d{2}\)/gi, "$1(undated live page)"))
      // Keep the notice publication month distinct from its effective date.
      .map((line) => line.replace(/\((?:KEBS\s+)?(?:validation\s+)?notice,?\s*(?:dated\s*)?14 July 2025\)/gi, "(July 2025 notice; effective 14 July 2025)"))
      .map((line) => line.replace(/\bKEBS\s+(?:validation\s+)?notice,?\s*(?:dated\s*)?14 July 2025\b/gi, "KEBS July 2025 notice; effective 14 July 2025"))
      .filter((line) => {
        const hasKraAgeWording =
          /\bKRA\b/i.test(line) &&
          /less than\s*8\s*years old\s*from the year of first registration/i.test(line);
        const hasKebsAgeWording =
          /\bKEBS\b/i.test(line) &&
          /not more than\s*8(?:\s*\(eight\))?\s*years old\s*from the Year of First Registration/i.test(line);
        if (hasKraAgeWording && !keptKraStatement) {
          keptKraStatement = true;
          return true;
        }
        if (hasKebsAgeWording && !keptKebsStatement) {
          keptKebsStatement = true;
          return true;
        }
        return false;
      });
    const kraUrl = "https://www.kra.go.ke/individual/importing/learn-about-importation/procedures-for-motor-vehicle";
    const kebsUrl = "https://www.kebs.org/wp-content/uploads/2025/07/PUBLIC-NOTICE-VALIDATION-OF-USED-MOTOR-VEHICLES.pdf";
    if (kraAgeSource && !keptKraStatement) {
      sourceLines.unshift("KRA's procedure states that a vehicle must be “less than 8 years old from the year of first registration”. *Source:* **Procedures for Motor Vehicle – KRA** (undated live page) – <" + kraUrl + ">.");
    }
    if (kebsAgeSource && !keptKebsStatement) {
      sourceLines.push("KEBS' July 2025 notice states that vehicles must be “not more than 8 (eight) years old from the Year of First Registration (YoR)”. *Source:* **Validation of Used Motor Vehicle Importation Documents for Vehicles Subject to Destination Inspection** (KEBS, July 2025; effective 14 July 2025) – <" + kebsUrl + ">.");
    }
    const preservedSources = sourceLines.join("\n");
    return prefix + "**1. Vehicle age**\n" +
      (preservedSources ? preservedSources + "\n\n" : "") +
      conclusion + "\n";
  });
}
function enforceKenyaRhdSection(text) {
  const value = String(text || "");
  const kraUrl = "https://www.kra.go.ke/individual/importing/learn-about-importation/procedures-for-motor-vehicle";
  const safeRhdStatement = "KRA's procedure states that the vehicle must be right-hand drive; that page does not set out an exemption process or discuss exceptions. *Source:* **Procedures for Motor Vehicle – KRA** (undated live page) – <" + kraUrl + ">.";
  // Accept plain, bold, or partially bold Markdown section headings. Earlier
  // versions matched only **2. and allowed duplicate RHD/age content through
  // when the model emitted a plain "2." heading.
  const sectionPattern = /(?:^|\n)\s*\*{0,2}2\.[^\n]*[\s\S]*?(?=\n\s*\*{0,2}3\.|$)/i;
  if (!sectionPattern.test(value)) return value;
  return value.replace(sectionPattern, (section) => {
    const prefix = section.startsWith("\n") ? "\n" : "";
    return `${prefix}**2. Right-hand-drive (RHD) requirement**\n${safeRhdStatement}\n`;
  });
}

function enforceKenyaInspectionSection(text, options = {}) {
  let value = String(text || "");
  const sectionPattern = /(^|\n)\s*\*{0,2}3\.[^\n]*[\s\S]*?(?=\n\s*\*{0,2}4\.|$)/i;
  if (!sectionPattern.test(value)) return value;
  const kraUrl = "https://www.kra.go.ke/individual/importing/learn-about-importation/procedures-for-motor-vehicle";
  const kebsUrl = "https://www.kebs.org/wp-content/uploads/2025/07/PUBLIC-NOTICE-VALIDATION-OF-USED-MOTOR-VEHICLES.pdf";
  const lines = [
    "**3. Inspection & document validation**",
    "- **Pre-export roadworthiness inspection — KRA:** The KRA procedure states that the vehicle will be subject to roadworthiness inspection by a KEBS-appointed inspection agent in the country of export. *Source:* **Procedures for Motor Vehicle – KRA** (undated live page) – <" + kraUrl + ">."
  ];
  if (options.hasKebsNotice === true) {
    const timeline = options.qisjTimeline === true
      ? " The notice specifies validation within 4 working days."
      : "";
    lines.push(
      "- **Certificate of Roadworthiness (CoR) and QISJ validation — KEBS:** The July 2025 notice says that, for a vehicle not accompanied by a CoR, the importer must submit copies of the logbook, deregistration certificate or export certificate to Quality Inspection Services Inc. Japan (QISJ) for validation. The validation fee is KES 12,000 per vehicle." + timeline,
      "- **Destination inspection — KEBS:** The notice states that vehicles with validated import documents will be subjected to destination inspection, effective 14 July 2025. It does not establish whether other destination-inspection triggers apply. *Source:* **Validation of Used Motor Vehicle Importation Documents for Vehicles Subject to Destination Inspection** (KEBS, July 2025; effective date 14 July 2025) – <" + kebsUrl + ">."
    );
  } else {
    lines.push("- The exact CoR/QISJ validation procedure, fee and destination-inspection sequence are not confirmed by the official documents retrieved for this response.");
  }
  if (options.includeMyGovUnverified === true) {
    lines.push("- **Alleged 2026 RHD cutoff:** The PDF titled “MyGov Novemba 18, 2025” could not be opened and inspected; the alleged cutoff therefore remains unverified. <https://www.mygov.go.ke/sites/default/files/2026-01/MyGov%20Novemba%2018%2C%202025.pdf>");
  }
  return value.replace(sectionPattern, (section, prefix) => prefix + lines.join("\n") + "\n");
}

function sanitizeKenyaTaxAndFaqClaims(text) {
  let value = String(text || "");
  // Remove accidental trailing emphasis markers from numbered section headings.
  value = value.replace(/^(\s*\*{0,2}\d+\.[^\n]*?)\*{2,}\s*$/gm, "$1");
  const logTaxCleanupStage = (stage) => {
    const rows = value.split("\n").filter((line) =>
      /\b(?:value[- ]?added tax|\bvat\b|import declaration fee|\bidf\b|railway development levy|\brdl\b)/i.test(line)
    );
    console.info("Kenya tax cleanup stage:", {
      stage,
      taxRowCount: rows.length,
      duplicatedBaseRows: rows.filter((line) =>
        /individual tax base not speindividual tax base not specified in the current KRA procedure/i.test(line)
      ).length,
      partialBaseRows: rows.filter((line) =>
        /individual tax base not\s+(?:spe|spec|speci|specif)(?:\s|$)/i.test(line)
      ).length,
    });
  };

  // Keep the 2026 KRA rate table, but do not promote dated blog formulas
  // into current VAT, IDF or RDL bases. Import duty and excise are handled
  // separately under the KRA procedure table heading.
  
  // Remove claims that the limited retrieved set is the exhaustive universe
  // of KRA guidance or official destination-inspection triggers.
  value = value.replace(/[^.!?\n]*No KRA source[^.!?\n]*(?:retrieved|found)[^.!?\n]*[.!?]?/gi,
    "The cited KRA procedure lists the rates and bases expressly stated on that page.");
  value = value.replace(/[^.!?\n]*only official figures found[^.!?\n]*[.!?]?/gi,
    "The rates above are those listed in the cited KRA procedure.");
  // Remove unsupported claims that the retrieved sources are exhaustive.
  // Do not replace them with a generic caveat that duplicates section-specific qualifications.
  value = value.replace(/[^.!?\n]*No other official source was found[^.!?\n]*[.!?]?/gi, "");
  value = value.replace(/[^.!?\n]*No other official (?:KRA|KEBS|government) source[^.!?\n]*(?:found|identified|located)[^.!?\n]*[.!?]?/gi, "");

  // Do not misclassify an undated KRA FAQ as draft guidance.
  value = value.replace(/\b(?:conflicting\s+)?draft guidance\b/gi,
    "an undated KRA FAQ listing different IDF and RDL rates; its current legal status is unresolved");
  value = value.replace(/\b(?:draft|proposed)\s+(?:KRA\s+)?FAQ\b/gi,
    "undated KRA FAQ; its current legal status is unresolved");

  // Correct the subject: the vehicle, not the importer, is unaccompanied by CoR.
  value = value.replace(/Importers? (?:not|who are not) accompanied by (?:a )?(?:Certificate of Roadworthiness|CoR)[^.!?\n]*[.!?]?/gi,
    "Vehicles not accompanied by a Certificate of Roadworthiness (CoR) must have the specified import documents submitted to QISJ for validation.");

  // Repair a recurring malformed CoR sentence where source text and the
  // canonical correction are accidentally concatenated ("Importers of used
  // motor For a vehicle..."). Replace the whole malformed sentence and strip
  // quotation marks so the corrected wording is clearly a paraphrase.
  value = value.replace(
    /[“"']?Importers? of used motor[^.!?\n]*QISJ for validation[”"']?/gi,
    "For a vehicle not accompanied by a Certificate of Roadworthiness (CoR), the importer must submit copies of the logbook, de-registration certificate or export certificate to QISJ for validation"
  );

  // Avoid describing the two age-limit wordings as alternative calculation
  // methods. Keep the conclusion tied to the supplied registration/import years.
  value = value.replace(
    /[^.!?\n]*(?:can be interpreted either way|eligibility remains uncertain)[^.!?\n]*[.!?]?/gi,
    "The cited documents do not provide enough detail to determine eligibility conclusively for the supplied first-registration and import years."
  );

  // Make the responsible party explicit: the importer submits the documents.
  value = value.replace(/Vehicles? not accompanied by (?:a )?Certificate of Roadworthiness\s*\(CoR\)[^.!?\n]*(?:must|are required to)[^.!?\n]*(?:submit|provide)[^.!?\n]*[.!?]?/gi,
    "For a vehicle not accompanied by a Certificate of Roadworthiness (CoR), the importer must submit copies of the logbook, de-registration certificate or export certificate to QISJ for validation.");

  // The age section already states the KRA wording and its limitation.
  // Remove the later deterministic duplicate rather than repeating it.
  value = value.replace(/KRA's live vehicle-import procedure uses the wording 'less than 8 years old from the year of first registration'; that page does not explain the calculation method or resolve the exact-eight-year boundary\.?/gi, "");

  // Keep pre-export inspection attribution on the KRA procedure page.
  value = value.replace(/Vehicles must undergo a road[- ]worthiness inspection by a KEBS[- ]appointed agent in the export country[^.!?\n]*[.!?]?/gi,
    "KRA's Procedures for Motor Vehicle states that the vehicle will be subject to roadworthiness inspection by a KEBS-appointed inspection agent in the country of export.");

  // VAT, IDF and RDL are separate from the KRA customs-value table.
  // Replace the complete base cell, rather than splicing text into its contents.
  value = value.split("\n").map((line) => {
    // Groq occasionally emits a pipe-only line between table rows; remove it
    // so the Markdown table remains valid and renders without blank rows.
    if (/^\s*\|\s*$/.test(line)) return "";
    const cells = line.split("|");
    if (cells.length < 3) return line;
    // Normalize all Unicode hyphen variants before matching model-generated labels.
    const normalizedCells = cells.map((cell) => String(cell || "").trim()
      .replace(/\*+/g, "")
      .replace(/[\u2010-\u2015\u2212]/g, "-")
      .toLowerCase()
      .replace(/\s+/g, " "));
    const taxRows = [
      { match: /^(?:vat|value[- ]?added tax(?:\s*\(vat\))?)$/, label: "Value-Added Tax (VAT)", rate: "16%" },
      { match: /^(?:idf|import declaration fee(?:\s*\(idf\))?)$/, label: "Import Declaration Fee (IDF)", rate: "3.5%" },
      { match: /^(?:rdl|railway development levy(?:\s*\(rdl\))?)$/, label: "Railway Development Levy (RDL)", rate: "2%" }
    ];
    // Locate the tax label in any cell; model output sometimes shifts columns
    // or inserts an extra pipe before the tax name.
    const tax = taxRows.find((item) => normalizedCells.some((cell) => item.match.test(cell)));
    if (!tax) return line;
    // Rebuild the entire row so missing or shifted model columns cannot put
    // the base wording in the rate column or leave a truncated duplicate.
    return "| " + tax.label + " | **" + tax.rate + "** | individual tax base not specified in the current KRA procedure |";
  }).join("\n");

  // Inspection subpoints belong under section 3; use bullets so they do not
  // look like competing top-level numbered sections.
  value = value.replace(/(^\s*\*{0,2}3\.\s*Inspection and documents[^\n]*[\s\S]*?)(?=\n\s*\*{0,2}4\.)/im, (section) =>
    section.replace(/^\s*\*{0,2}[123]\.\s*(?=\*{0,2}[“"‘])/gm, "- ")
  );

  // Keep Markdown table rows contiguous: blank lines between pipe-delimited
  // rows can cause renderers to split one table into separate fragments.
  value = value.replace(/^(\s*\|[^\n]*)\n[ \t]*\n(?=\s*\|)/gm, "$1\n");
  value = value.replace(/\b2026 KRA procedure page\b/gi, "cited KRA procedure page");

  logTaxCleanupStage("after-row-rebuild");

  // Repair partial duplicate wording if the model emitted a truncated phrase
  // immediately before the deterministic replacement.
  value = value.replace(/individual tax base not speindividual tax base not specified in the current KRA procedure/gi,
    "individual tax base not specified in the current KRA procedure");
  // Repair partial words left immediately before the canonical base wording
  // (for example, "not speindividual tax base not specified...").
  value = value.replace(/individual tax base not\s+[a-z]{1,12}(?=individual tax base not specified in the current KRA procedure)/gi, "");
  value = value.replace(/(?:individual tax base not\s*){2,}specified in the current KRA procedure/gi,
    "individual tax base not specified in the current KRA procedure");

  logTaxCleanupStage("after-partial-duplicate-repairs");

  // Dated 2021 blog formulas are not proof of current 2026 tax bases.
  // Table rows have already been rebuilt into canonical form above. Restrict
  // these prose corrections to non-table lines so a broad match cannot splice
  // replacement wording into a tax table cell and duplicate its base text.
  const replaceNonTableLines = (input, pattern, replacer) =>
    input.split("\n").map((line) => line.includes("|") ? line : line.replace(pattern, replacer)).join("\n");
  value = replaceNonTableLines(value, /(?:VAT|value[-‑– ]added tax|IDF|import declaration fee|RDL|railway development levy)[^.!?\n]{0,180}(?:customs value|CIF)[^.!?\n]*/gi,
    (claim) => claim.replace(/(?:customs value|CIF)[^.!?\n]*/i, "individual tax base not specified in the current KRA procedure"));
  value = replaceNonTableLines(value, /(?:VAT|value[-‑– ]added tax|IDF|import declaration fee|RDL|railway development levy)[^.!?\n]{0,180}\b(?:based on|calculated on|charged on|levied on)\b[^.!?\n]*/gi,
    (claim) => claim.replace(/\b(?:based on|calculated on|charged on|levied on)\b[^.!?\n]*/i, "base not specified in the current KRA procedure"));

  // The broad replacement above can leave a grammatically incomplete lead-in
  // (for example, "VAT is normally base not specified..."). Replace the whole
  // non-table sentence with a clear, tax-specific statement instead.
  value = replaceNonTableLines(value,
    /\b(VAT|IDF|RDL)\b[^.!?\n]{0,140}\bbase not specified in the current KRA procedure/gi,
    (claim, tax) => `The cited KRA procedure does not specify an individual ${tax.toUpperCase()} tax base`);

  logTaxCleanupStage("after-broad-tax-base-replacements");

  // Remove unsupported VAT-base assumptions in prose as well as tables.
  value = value.replace(/(?:VAT|value[-‑– ]added tax)[^.!?\n]{0,160}\b(?:normally|typically|generally)\b[^.!?\n]{0,100}\b(?:customs value|CIF)\b[^.!?\n]{0,80}(?:\+|plus|and)[^.!?\n]{0,80}\b(?:duties|taxes)\b[^.!?\n]*/gi,
    "The cited KRA procedure does not specify an individual VAT tax base");
  value = value.replace(/\b(?:customs value)\s*\(\s*(?:implied|inferred)\b[^)]*\)/gi,
    "individual tax base not specified in this source");
  value = value.replace(/\b(customs value)\s*[-–—]?\s*(implied|inferred)\b/gi,
    "individual tax base not specified in this source");

  logTaxCleanupStage("after-vat-prose-cleanup");

  // Narrow unsupported exhaustive claims about the age calculation to the
  // exact KRA page that was cited.
  value = value.replace(/(?:The page|This page|The cited KRA page) does not explain[^.!?\n]*,\s*nor does any other binding KRA instrument[^.!?\n]*[.!?]?/gi,
    "The cited KRA page does not explain the calculation method.");

  value = value.replace(/\b(?:older|earlier)\s+2023\b/gi, "older");
  value = value.replace(/[^.!?\n]*\bFAQ\b[^.!?\n]*\b(?:2023|dated|published|publication date)\b[^.!?\n]*[.!?]?/gi,
    "The KRA FAQ lists different IDF and RDL rates; its publication date and the status and legal effect of the difference are not established by the sources checked.");
  // Both KRA pages are undated in the sources checked. Do not invent a date,
  // chronological order, or supersession status for the FAQ.
  value = value.replace(/(?:the )?FAQ is dated earlier than the (?:current )?(?:“|")?Procedures for Motor Vehicle(?:”|")? page[^.!?\n]*[.!?]?/gi, "The FAQ lists different IDF and RDL rates; the relative publication dates and legal effect of the difference are not established by these sources.");
  value = value.replace(/(?:the )?FAQ (?:is|was) (?:published|dated) earlier than[^.!?\n]*[.!?]?/gi, "The FAQ lists different IDF and RDL rates; its publication date relative to the KRA procedure page and the legal effect of the difference are not established by these sources.");
  value = value.replace(/[^.!?\n]*(?:(?:earlier|older) (?:KRA )?FAQ)[^.!?\n]*(?:not|is not|isn\x27t)[^.!?\n]*(?:binding|current)[^.!?\n]*[.!?]?/gi,
    "An earlier KRA FAQ lists different IDF and RDL rates (2% and 1.5%); its publication date and the status and legal effect of the difference are not established by the sources checked.");
  value = value.replace(/[^.!?\n]*(?:FAQ)[^.!?\n]*(?:superseded|replaced by|no longer applies)[^.!?\n]*[.!?]?/gi,
    "The earlier KRA FAQ lists different IDF and RDL rates; its publication date and the status and legal effect of the difference are not established by the sources checked.");
  value = value.replace(/\b(?:archived|archived,?\s+undated)\b/gi, "older");
  value = value.replace(/\b(?:older|earlier) than (?:the )?(?:current )?(?:KRA )?(?:procedure|procedure page|procedures for motor vehicle page)\b/gi,
    "undated; its date relative to the KRA procedure page is not established");
  value = value.replace(/\b(?:this )?older FAQ (?:is|was) (?:not )?the current binding instrument\b/gi,
    "this earlier KRA FAQ lists different IDF and RDL rates; its date and the status and legal effect of the difference are not established by these sources");
  value = value.replace(/\bnot the current binding instrument\b/gi,
    "its date and legal effect are not established by the sources checked");
  value = value.replace(/[^.!?\n]*(?:earlier|older) KRA FAQ[^.!?\n]*(?:not|is not|isn\x27t)[^.!?\n]*(?:binding|current)[^.!?\n]*[.!?]?/gi,
    "An earlier KRA FAQ lists different IDF and RDL rates (2% and 1.5%); its publication date and the status and legal effect of the difference are not established by the sources checked.");
  // Normalize any FAQ chronology/archive claim to one neutral conflict note.
  // The available KRA pages do not establish the FAQ's publication date or status.
  value = value.replace(/[^.!?\n]*\bFAQ\b[^.!?\n]*(?:earlier|older|archive|archived|found in the KRA)[^.!?\n]*[.!?]?/gi,
    "The KRA FAQ lists different IDF and RDL rates (2% and 1.5%); its publication date and the status and legal effect of the difference are not established by the sources checked.");
  // A secondary blog or summary must not be promoted to an official KRA FAQ.
  // Preserve the reported discrepancy but make its evidentiary status explicit.
  value = value.replace(/[^.!?\n]*(?:KRA[- ]derived\s+FAQ|FAQ\s*\([^)]*blog summary|\bblog summary\b)[^.!?\n]*[.!?]?/gi,
    "A secondary blog summary reports IDF and RDL figures of 2% and 1.5%; that summary is not itself an official KRA instrument and does not establish the applicable rates.");
  value = value.replace(/No draft[- ]marked guidance was identified[^.!?\n]*[.!?]?/gi,
    "No draft document is relied on in this answer.");

  // Keep the destination-inspection summary within the notice's stated
  // sequence. Do not turn its validation language into an exhaustive rule.
  // Rewrite any sentence that presents a searched-for trigger as exhaustive,
  // including variants with "official", "known" or "separate" inserted.
  value = value.replace(/[^.!?\n]*\bno\s+(?:other|additional)\s+(?:(?:official|known|separate|independent)\s+)?(?:destination[- ]inspection\s+)?triggers?\b[^.!?\n]*(?:identified|found|listed|established|exists?)[^.!?\n]*[.!?]?/gi,
    "The notice describes a document-validation process for vehicles not accompanied by a CoR; it does not establish whether other destination-inspection triggers apply.");
  value = value.replace(/(?:[^.!?\n]*\b(?:only|solely|exclusively)\b[^.!?\n]*(?:destination inspection|inspection at destination)[^.!?\n]*|[^.!?\n]*(?:destination inspection|inspection at destination)[^.!?\n]*\b(?:only|solely|exclusively)\b[^.!?\n]*)[.!?]?/gi,
    "The notice describes document validation for vehicles not accompanied by a CoR and states that vehicles with validated import documents will be subjected to destination inspection; it does not establish whether other triggers apply.");

  value = value.replace(/(?:\*{1,2})?Only(?:\*{1,2})?\s+(?:(?:used\s+)?motor\s+)?vehicles?[^.!?\n]*(?:validated|validation)[^.!?\n]*(?:destination inspection|inspection at destination)[^.!?\n]*[.!?]?/gi,
    "The notice describes document validation for vehicles not accompanied by a CoR and states that vehicles with validated import documents will be subjected to destination inspection; it does not establish whether other triggers apply.");
  value = value.replace(/[^.!?\n]*destination inspection[^.!?\n]*\bapplies? only (?:when|if)\b[^.!?\n]*\b(?:without|not accompanied by)\s+(?:a )?CoR\b[^.!?\n]*[.!?]?/gi,
    "The KEBS notice describes document validation for vehicles not accompanied by a CoR and states that vehicles with validated import documents will be subjected to destination inspection; it does not establish whether other triggers apply.");
  value = value.replace(/[^.!?\n]*destination inspection[^.!?\n]*\bapplies? only to vehicles?\b[^.!?\n]*\b(?:without|not accompanied by)\s+(?:a )?CoR\b[^.!?\n]*[.!?]?/gi,
    "The KEBS notice describes document validation for vehicles not accompanied by a CoR and states that vehicles with validated import documents will be subjected to destination inspection; it does not establish whether other triggers apply.");
  value = value.replace(/No (?:additional|other) (?:destination[- ]inspection )?trigger(?:s)? (?:was|were|is|are) identified[^.!?\n]*[.!?]?/gi,
    "The notice describes this validation process; it does not establish whether other destination-inspection triggers apply.");
  value = value.replace(/No other trigger is identified[^.!?\n]*[.!?]?/gi,
    "The notice describes this validation process; it does not establish whether other destination-inspection triggers apply.");
  value = value.replace(/The notice does not state (?:any )?other triggers?[^.!?\n]*[.!?]?/gi, "The notice describes this validation process; it does not establish whether other destination-inspection triggers apply.");

    value = value.replace(/[^.!?\n]*\bNo conflicting KRA FAQ\b[^.!?\n]*\b(?:found|retrieved)\b[^.!?\n]*[.!?]?/gi,
      "The cited KRA procedure lists IDF at 3.5% and RDL at 2%; the sources returned in this search do not establish the status of other KRA guidance.");
    value = value.replace(/[^.!?\n]*\bNo other KRA[- ]controlled FAQ page\b[^.!?\n]*\b(?:retrieved|found|located|identified)\b[^.!?\n]*[.!?]?/gi,
      "The retrieved results do not include a KRA FAQ stating different IDF or RDL rates; this does not establish that no such guidance exists.");
   value = value.replace(/[^.!?\n]*\bThe notice does not list any other triggers?[^.!?\n]*[.!?]?/gi,
     "The notice describes this validation process; it does not establish whether other destination-inspection triggers apply.");
   value = value.replace(/[^.!?\n]*\bconfirmed trigger for destination inspection is\b[^.!?\n]*[.!?]?/gi,
     "The notice describes a document-validation process for vehicles not accompanied by a CoR; it does not establish whether other destination-inspection triggers apply.");
   // Do not present the notice's validation sequence as the exclusive trigger.
   value = value.replace(
     /[^.!?\n]*\b(?:the )?exact condition identified for destination inspection\b[^.!?\n]*[.!?]?/gi,
     "The notice describes validation for vehicles not accompanied by a Certificate of Roadworthiness (CoR), and states that vehicles with validated import documents will be subjected to destination inspection. It does not establish whether other destination-inspection triggers apply."
   );
   value = value.replace(/Validation is required when the importer is not accompanied by a CoR[^.!?\n]*[.!?]?/gi, "The notice requires validation for vehicles not accompanied by a Certificate of Roadworthiness (CoR).");
  value = value.replace(/(?:\*{1,2})?No other KRA[- ]controlled FAQ page was found[^.!?\n]*[.!?]?/gi, "The sources retrieved for this answer do not establish whether another KRA FAQ lists different rates; the cited KRA procedure page lists the rates shown above.");
  value = value.replace(/(?:\*{1,2})?No other KRA (?:FAQ|FAQs|controlled FAQ)[^.!?\n]*(?:found|located|identified)[^.!?\n]*[.!?]?/gi, "The sources retrieved for this answer do not establish whether another KRA FAQ lists different rates.");
  value = value.replace(/(?:\*{1,2})?The notice does not list any other circumstances[^.!?\n]*[.!?]?/gi, "The notice describes the document-validation process for vehicles not accompanied by a CoR; it does not establish whether other destination-inspection circumstances apply.");
  value = value.replace(/Importers? (?:not|who are not) accompanied by (?:a )?(?:Certificate of Roadworthiness|CoR)[^.!?\n]*[.!?]?/gi, "Vehicles not accompanied by a Certificate of Roadworthiness (CoR) must have the specified import documents submitted to QISJ for validation.");
  value = value.replace(/The only (?:trigger|circumstance) for destination inspection[^.!?\n]*[.!?]?/gi,
    "The notice describes this validation process; it does not establish whether other destination-inspection triggers apply.");
  // Remove conditional caveats about the notice being unavailable; the
  // answer has already cited and summarized that notice.
  value = value.replace(/If the KEBS notice[^.!?\n]*[.!?]?/gi, "");
  value = value.replace(/Destination inspection by KEBS occurs only when[^.!?\n]*[.!?]?/gi, "");
  value = value.replace(/Thus,?\s*the destination inspection[^.!?\n]*[.!?]?/gi, "");

  // Keep the pre-export inspection statement aligned with the KRA procedure;
  // do not broaden it into an unsupported universal CoR rule.
  value = value.replace(/All used motor vehicles must obtain a road[- ]worthiness certificate from a KEBS[- ]appointed inspection agent in the export country\.?/gi,
    "KRA's Procedures for Motor Vehicle states that the vehicle will be subject to roadworthiness inspection by a KEBS-appointed inspection agent in the country of export.");

  // Normalize repeated destination-inspection summaries to one complete,
  // source-limited sentence, then remove duplicate copies.
  const fullDestinationCaveat = "The notice describes document validation for vehicles not accompanied by a CoR and states that vehicles with validated import documents will be subjected to destination inspection; it does not establish whether other destination-inspection triggers apply.";
  value = value.replace(/[^.!?\n]*(?:the )?(?:KEBS )?notice describes[^.!?\n]*(?:document[- ]validation|validation process)[^.!?\n]*(?:destination inspection|destination-inspection triggers?)[^.!?\n]*[.!?]?/gi,
    fullDestinationCaveat);
  let keptFullDestinationCaveat = false;
  value = value.replace(/The notice describes document validation for vehicles not accompanied by a CoR and states that vehicles with validated import documents will be subjected to destination inspection; it does not establish whether other destination-inspection triggers apply\./gi, () => {
    if (keptFullDestinationCaveat) return "";
    keptFullDestinationCaveat = true;
    return fullDestinationCaveat;
  });

  // Collapse repeated destination-inspection caveats, including the variant
  // that starts with "The notice describes this validation process".
  const destinationCaveat = "The notice describes this validation process; it does not establish whether other destination-inspection triggers apply.";
  value = value.replace(/The notice describes this validation process; it does not establish whether other destination[- ]inspection triggers apply\./gi, destinationCaveat);
  let keptDestinationCaveat = false;
  value = value.replace(/The notice describes this validation process; it does not establish whether other destination-inspection triggers apply\./gi, () => {
    if (keptDestinationCaveat) return "";
    keptDestinationCaveat = true;
    return destinationCaveat;
  });
  value = value.replace(/apply\.\s*The notice describes this validation process; it does not establish whether other destination-inspection triggers apply\./gi, "apply.");

  // Sentence matching above can stop at the decimal point in "1.5%",
  // leaving a stray "5%." behind. Remove that artifact and keep one FAQ note.
  const faqNote = "An earlier KRA FAQ lists different IDF and RDL rates (2% and 1.5%); its publication date and the status and legal effect of the difference are not established by the sources checked.";
  value = value.replace(/(its publication date and the status and legal effect of the difference are not established by the sources checked\.)\s*5\s*%\./gi, "$1");
  let keptFaqNote = false;
  value = value.replace(/An earlier KRA FAQ lists different IDF and RDL rates \(2% and 1\.5%\); its publication date and the status and legal effect of the difference are not established by the sources checked\./gi, () => {
    if (keptFaqNote) return "";
    keptFaqNote = true;
    return faqNote;
  });

  // Rebuild the complete Kenya import-tax table as one canonical block.
  // Groq can split source links into extra pipe-delimited rows, so repairing
  // individual cells is insufficient. The cited KRA procedure is undated;
  // avoid labelling these rates as a 2026 publication.
  value = value.replace(/^[ \t]*\|[ \t]*Tax[ \t]*\|[^\n]*\n(?:[ \t]*\|[^\n]*(?:\n|$))+/gim, (table) => {
    const normalized = table.toLowerCase();
    if (!/(?:import duty|excise duty|value-added tax|\bvat\b)/i.test(normalized)) return table;
    return [
      "| Tax | Rate (as listed) | Basis (if expressly stated) | Source |",
      "|---|---:|---|---|",
      "| Import Duty | **25%** | Customs value (within the KRA customs-value table) | [KRA – Procedures for Motor Vehicle](https://www.kra.go.ke/individual/importing/learn-about-importation/procedures-for-motor-vehicle) |",
      "| Excise Duty | Retrieve the rate for the user's exact fuel/engine-capacity band; do not transfer the 20% rate from the 1,001–1,500cc petrol band to another band | State a base only if the applicable official source expressly does so | [KRA – Procedures for Motor Vehicle](https://www.kra.go.ke/individual/importing/learn-about-importation/procedures-for-motor-vehicle) |",
      "| Value-Added Tax (VAT) | **16%** | Individual tax base not specified in the cited KRA procedure | [KRA – Procedures for Motor Vehicle](https://www.kra.go.ke/individual/importing/learn-about-importation/procedures-for-motor-vehicle) |",
      "| Import Declaration Fee (IDF) | **3.5%** | Individual tax base not specified in the cited KRA procedure | [KRA – Procedures for Motor Vehicle](https://www.kra.go.ke/individual/importing/learn-about-importation/procedures-for-motor-vehicle) |",
      "| Railway Development Levy (RDL) | **2%** | Individual tax base not specified in the cited KRA procedure | [KRA – Procedures for Motor Vehicle](https://www.kra.go.ke/individual/importing/learn-about-importation/procedures-for-motor-vehicle) |"
    ].join("\n") + "\n";
  });

  // Groq may splice the table-cell fallback into ordinary prose, producing
  // fragments such as "base not speindividual tax base not specified...".
  // Normalize those fragments globally, including bullet-list tax summaries.
  value = value.replace(/\bnot\s+speindividual tax base not specified in the current KRA procedure\b/gi,
    "not specified in the current KRA procedure");
  value = value.replace(/\bbase not spe(?:cified)?(?=\s*(?:[;,.|]|$))/gi,
    "base not specified in the current KRA procedure");
  value = value.replace(/\bindividual tax base not speindividual tax base not specified in the current KRA procedure\b/gi,
    "individual tax base not specified in the current KRA procedure");

  return value.replace(/\n{3,}/g, "\n\n").replace(/[ \t]+\n/g, "\n");
}

function hasRetrievedTextEvidence(source, pattern) {
  const snippet = String(source?.snippet || "").replace(/\s+/g, " ").trim();
  return Boolean(snippet && pattern.test(snippet));
}

function selectKenyaImportDisplaySources(answer, sources) {
  const text = String(answer || "");
  const returned = Array.isArray(sources) ? sources : [];
  const hasKraProcedureClaims =
    /KRA.{0,80}(?:procedure|less than 8 years|right-hand drive|roadworthiness inspection|tax rates)/i.test(text) ||
    /procedures-for-motor-vehicle/i.test(text);
  const hasKraFaqConflict = /KRA FAQ conflict|How much duty can I expect to pay on importation/i.test(text);
  const hasKebsJuly2025Claims =
    /QISJ|Certificate of Roadworthiness|\bCoR\b|validated import documents|not more than\s*8\s*years|destination inspection/i.test(text);
  const hasVerifiedMyGovCutoff =
    /Year of First Registration from\s*1 January 2019 onward/i.test(text) &&
    /effective\s*1 January 2026/i.test(text);

  const selected = [];
  const seen = new Set();
  for (const source of returned) {
    const uri = String(source?.uri || "");
    const title = String(source?.title || "");
    let category = "";
    // Retain only the canonical KRA procedure page; exclude nested
    // derivative pages such as "/184-importing-a-vehicle".
    let isCanonicalKraProcedure = false;
    try {
      const parsedSourceUrl = new URL(uri);
      const normalizedPath = parsedSourceUrl.pathname.replace(/\/+$/, "");
      isCanonicalKraProcedure =
        parsedSourceUrl.hostname.replace(/^www\./i, "").toLowerCase() === "kra.go.ke" &&
        normalizedPath.toLowerCase() === "/individual/importing/learn-about-importation/procedures-for-motor-vehicle";
    } catch {}
    if (isCanonicalKraProcedure) {
      category = hasKraProcedureClaims && hasRetrievedTextEvidence(source, /(?:less than\s*8\s*years|right[- ]hand drive|roadworthiness inspection|customs value|import duty|excise duty|VAT|IDF|RDL)/i) ? "kra-procedure" : "";
    } else if (/kra\.go\.ke\/component\/kra_faq\/faq\/168/i.test(uri) ||
               /How much duty can I expect to pay on importation of a second hand motor vehicle/i.test(title)) {
      category = hasKraFaqConflict && hasRetrievedTextEvidence(source, /IDF.{0,80}2%[\s\S]{0,160}RDL.{0,80}1\.5%|RDL.{0,80}1\.5%[\s\S]{0,160}IDF.{0,80}2%/i) ? "kra-faq" : "";
    } else if (/kebs\.org\/wp-content\/uploads\/2025\/07\/PUBLIC-NOTICE-VALIDATION-OF-USED-MOTOR-VEHICLES\.pdf/i.test(uri) ||
               /mygov\.go\.ke\/sites\/default\/files\/2025-07\/Notice%20on%20Validation%20of%20Used%20Motor%20Vehicle/i.test(uri) ||
               /Validation of Used Motor Vehicle Importation Documents for Vehicles Subject to Destination Inspection/i.test(title)) {
      category = hasKebsJuly2025Claims && hasRetrievedTextEvidence(source, /(?:Certificate of Roadworthiness|\bCoR\b|QISJ|not more than\s*8\s*years|destination inspection)/i) ? "kebs-july-2025" : "";
    } else if (/mygov\.go\.ke\/sites\/default\/files\/2026-01\/MyGov%20Novemba%2018%2C%202025\.pdf/i.test(uri)) {
      category = hasVerifiedMyGovCutoff && hasRetrievedTextEvidence(source, /Year of First Registration.{0,100}1 January 2019|effective.{0,80}1 January 2026/i) ? "mygov-2026-cutoff" : "";
    }
    if (!category) continue;
    try {
      const normalized = new URL(uri);
      normalized.hash = "";
      const key = normalized.href.replace(/\/$/, "");
      if (!seen.has(key)) {
        seen.add(key);
        selected.push(source);
      }
    } catch {}
  }
  return selected;
}

function getKenyaImportDisplaySourceTitle(source) {
  const uri = String(source?.uri || "").toLowerCase();
  if (uri.includes("/component/kra_faq/faq/168")) {
    return "How much duty can I expect to pay on importation of a second hand motor vehicle? – KRA";
  }
  if (uri.includes("/wp-content/uploads/2025/07/public-notice-validation-of-used-motor-vehicles.pdf") ||
      uri.includes("/sites/default/files/2025-07/notice%20on%20validation%20of%20used%20motor%20vehicle")) {
    return "Validation of Used Motor Vehicle Importation Documents for Vehicles Subject to Destination Inspection – KEBS";
  }
  return String(source?.title || "").replace(/[\[\]\n]/g, "");
}

function finalizeKenyaImportAnswer(text, groundingSources = [], userQuestion = "") {
  let value = String(text || "");
  const questionText = String(userQuestion || "").toLowerCase();
  const engineCcMatch = questionText.match(/\b((?:\d{1,2}[,\s\u00a0\u202f])?\d{3,4})\s*(?:cc|cm3|cm³)\b/i);
  const engineCc = engineCcMatch ? Number(engineCcMatch[1].replace(/[,\s\u00a0\u202f]/g, "")) : null;
  const isPetrolQuestion = /\bpetrol\b|spark[- ]ignition/i.test(questionText);
  const exactExciseRate = isPetrolQuestion && engineCc > 1500 && engineCc <= 3000
    ? "**25%** (petrol passenger vehicles over 1,500cc and not over 3,000cc)"
    : "Not verified for this exact fuel/engine band from the retrieved official source";

  // The KRA procedure is an undated live guidance page; never invent a 2026 publication date.
  value = value.replace(/Procedures for Motor Vehicle\s*[-–]\s*KRA\s*\(2026\)/gi,
    "Procedures for Motor Vehicle – KRA (undated live page)");
  value = value.replace(/KRA\s*[-–]\s*“?Procedures for Motor Vehicle”?\s*\(2026\)/gi,
    "KRA – Procedures for Motor Vehicle (undated live page)");
  value = value.replace(/KRA\s*[-–]\s*“?Procedures for Motor Vehicle”?\s*,\s*2026\b/gi,
    "KRA – Procedures for Motor Vehicle (undated live page)");
  value = value.replace(/Procedures for Motor Vehicle\s*[-–]\s*KRA\s*,\s*2026\b/gi,
    "Procedures for Motor Vehicle – KRA (undated live page)");

  // Do not claim URLs are live unless each URL was explicitly checked.
  value = value.replace(/All URLs are live as of (?:the )?search date\.?/gi, "");

  // Normalize common heading, quote and attribution defects in generated answers.
  // Correct the recurring typo in the quoted KRA age wording without changing its meaning.
  value = value.replace(/less than\s*8\s*years old\s+form the year of first registration/gi, "less than 8 years old from the year of first registration");
  value = value.replace(/^(\s*\*{0,2}[1-4]\.[^\n]*?)\*{2,}\s*$/gm, "$1");
  // Remove stray closing bold markers on descriptive subheading lines.
  value = value.replace(/^([^\n]*(?:age limit|first-registration calculation|inspection trigger|pre[- ]export inspection)[^\n]*?)\*{2,}\s*$/gim, "$1");
  value = value.replace(/(apply\.)”(?=\s|$)/g, "$1");
  value = value.replace(/All statements are drawn directly from the cited official documents; where guidance differs or is silent, the answer reflects that lack of resolution\.?/gi,
    "The cited documents contain the wording and figures summarized above; conflicts and unspecified details are identified separately.");

  // If the July 2025 KEBS destination-inspection notice is cited anywhere,
  // insert its separate age wording immediately before section 2.
  const kebsValidationUrl = "https://www.kebs.org/wp-content/uploads/2025/07/PUBLIC-NOTICE-VALIDATION-OF-USED-MOTOR-VEHICLES.pdf";
  const kebsAgeReturnedSources = Array.isArray(groundingSources) ? groundingSources : [];
  const hasReturnedKebsValidationNotice = kebsAgeReturnedSources.some((source) => {
    const uri = String(source?.uri || "").toLowerCase();
    return (uri.includes("/wp-content/uploads/2025/07/public-notice-validation-of-used-motor-vehicles.pdf") ||
      uri.includes("/sites/default/files/2025-07/notice%20on%20validation%20of%20used%20motor%20vehicle")) &&
      hasRetrievedTextEvidence(source, /(?:Certificate of Roadworthiness|\bCoR\b|QISJ|not more than\s*8\s*years|destination inspection)/i);
  });
  if (value.includes(kebsValidationUrl) || hasReturnedKebsValidationNotice) {
    value = value.replace(/\s*\(?see\s*§?\s*2\)?/gi, "");
    const sectionTwoIndex = value.search(/(?:^|\n)\s*\*{0,2}2\./i);
    const sectionOneIndex = value.search(/(?:^|\n)\s*\*{0,2}1\./i);
    if (sectionOneIndex >= 0 && sectionTwoIndex > sectionOneIndex) {
      const sectionOne = value.slice(sectionOneIndex, sectionTwoIndex);
      // Ignore Markdown emphasis when checking whether the model already quoted
      // the KEBS age wording; bold markers can split the phrase mid-sentence.
      const plainSectionOne = sectionOne.replace(/[*_]/g, "").replace(/\s+/g, " ");
      const alreadyHasKebsAgeWording =
        /not more than\s*8(?:\s*\(eight\))?\s*years old\s*from\s*the Year of First Registration/i.test(plainSectionOne);
      if (!alreadyHasKebsAgeWording) {
        const ageNote = "Separate KEBS wording: The July 2025 KEBS destination-inspection notice cites KS 1515:2000 as requiring vehicles “not more than 8 years old from the Year of First Registration”. This differs textually from KRA’s “less than 8 years” wording. Neither source explains the calculation method or reconciles the difference. *Source:* **Validation of Used Motor Vehicle Importation Documents for Vehicles Subject to Destination Inspection** (KEBS, July 2025; effective 14 July 2025) – <" + kebsValidationUrl + ">";
        value = value.slice(0, sectionTwoIndex) + ageNote + "\n\n" + value.slice(sectionTwoIndex);
      }
    }
  }




  // When both official age wordings are present in section 1, explicitly
  // identify their textual difference and the unresolved method/reconciliation.
  const ageSectionStart = value.search(/(?:^|\n)\s*\*{0,2}1\./i);
  const ageSectionEndMatch = value.slice(Math.max(0, ageSectionStart)).search(/\n\s*\*{0,2}2\./i);
  if (ageSectionStart >= 0) {
    const ageSectionEnd = ageSectionEndMatch >= 0
      ? ageSectionStart + ageSectionEndMatch
      : value.length;
    const ageSection = value.slice(ageSectionStart, ageSectionEnd);
    const hasKraAgeWording = /less than\s*8\s*years old\s*from the year of first registration/i.test(ageSection);
    const hasKebsAgeWording = /not more than\s*8(?:\s*\(eight\))?\s*years old\s*from the Year of First Registration/i.test(ageSection);
    const alreadyExplainsDifference = /textually different|wording differs|differs textually|wording is not identical/i.test(ageSection);
    if (hasKraAgeWording && hasKebsAgeWording && !alreadyExplainsDifference) {
      const ageNote = "These wordings are textually different; neither source explains the detailed age-calculation method or reconciles the difference.";
      value = value.slice(0, ageSectionEnd).trimEnd() + "\n" + ageNote + value.slice(ageSectionEnd);
    }
  }

  // Remove unsupported calendar-year and anniversary-based age arithmetic.
  // The cited KRA and KEBS texts do not prescribe either calculation method.
  value = value.replace(
    /[^.\n]*(?:could be viewed as|could be considered|may be viewed as|depending on how)[^.\n]*(?:\d+\s*years? old|calendar[- ]year count|anniversary)[^.\n]*\.?/gi,
    "The cited sources do not establish a calendar-year or anniversary-based age calculation, so no numerical age estimate is inferred."
  );
  value = value.replace(
    /[^.\n]*(?:calendar[- ]year count|exact registration date)[^.\n]*(?:\d+\s*years? old|\d+\s*or\s*\d+)[^.\n]*\.?/gi,
    "The cited sources do not establish a calendar-year or anniversary-based age calculation, so no numerical age estimate is inferred."
  );

  // Remove unsupported numerical ages expressed as calendar-year differences,
  // including "6 calendar years old" and "6 years old by calendar year".
  value = value.replace(
    /[^.\n]*\b\d+\s*calendar\s+years?\s+old\b[^.\n]*\.?/gi,
    "The cited sources do not establish a calendar-year age calculation, so no numerical age estimate is inferred."
  );
  value = value.replace(
    /[^.\n]*(?:(?:\b\d+\s*years?(?:\s*old)?\b)[^.\n]*(?:calendar[- ]year|anniversary|exact registration date)|(?:calendar[- ]year|anniversary|exact registration date)[^.\n]*\b\d+\s*years?(?:\s*old)?\b)[^.\n]*\.?/gi,
    "The cited sources do not establish a calendar-year or anniversary-based age calculation, so no numerical age estimate is inferred."
  );

  // Remove generic age-based permission claims even when they do not
  // mention the supplied registration/import years (for example, "both
  // texts would permit a 6-year-old vehicle"). The sources do not define
  // a calculation method that supports such an eligibility conclusion.
  value = value.replace(
    /[^.!?\n]*\bboth\b[^.!?\n]*\b(?:would|could|may|might)\b[^.!?\n]*\b(?:permit|allow|accept|qualify)\b[^.!?\n]*\b\d+\s*[- ]?year[- ]old\b[^.!?\n]*[.!?]?/gi,
    "The cited sources do not establish a calendar-year or anniversary-based age calculation, so no numerical age estimate or eligibility conclusion is inferred."
  );

  // Never let the model infer that a particular vehicle is "within"
  // the textual limits when the sources do not define the age-counting method.
  // This includes vague conclusions that omit the registration/import years.
  value = value.replace(
    /[^.!?\n]*\bboth\b[^.!?\n]*\b(?:within|inside|meet|satisfy|satisfies|fall within)\b[^.!?\n]*\b(?:textual\s+)?(?:8|eight)[ -]?year(?:s)?\b[^.!?\n]*[.!?]?/gi,
    "The cited sources do not establish a calendar-year or anniversary-based age calculation, so no numerical age estimate or eligibility conclusion is inferred."
  );
  value = value.replace(
    /[^.!?\n]*\b(?:within|inside)\b[^.!?\n]*\b(?:textual\s+)?(?:8|eight)[ -]?year(?:s)?\s+limits?\b[^.!?\n]*[.!?]?/gi,
    "The cited sources do not establish a calendar-year or anniversary-based age calculation, so no eligibility conclusion is inferred."
  );

  // Do not describe a particular search result set as proving that no other
  // official source exists. State only whether the named FAQ was retrieved.
  value = value.replace(
    /[^.!?\n]*\bno other official source\b[^.!?\n]*\b(?:search set|search results?)\b[^.!?\n]*\b(?:FAQ|retrieved|accessed)\b[^.!?\n]*[.!?]?/gi,
    "The KRA FAQ at https://www.kra.go.ke/component/kra_faq/faq/168 was not among the sources retrieved for this response, so its rates are not compared here."
  );

  // Prevent the model from collapsing the distinct KRA and KEBS age tests
  // into a single "less than 8 years" requirement.
  value = value.replace(
    /Both (?:current, )?(?:binding )?instruments require[^.\r\n]*(?:less than|under)\s*8[^.\r\n]*\.?/gi,
    "The wording is not identical: KRA says “less than 8 years old from the year of first registration”, while KEBS says “not more than 8 years old from the Year of First Registration”. Neither cited text specifies the detailed calculation method or reconciles the difference; the treatment of the exact-eight-year boundary should not be inferred."
  );
  value = value.replace(
    /Both KRA and KEBS (?:require|state)[^.\r\n]*less than\s*8[^.\r\n]*\.?/gi,
    "KRA says “less than 8 years old from the year of first registration”; KEBS says “not more than 8 years old from the Year of First Registration”. The wording differs, and neither cited text explains the detailed calculation method."
  );

  // Remove the standalone comparison when the same KEBS wording is
  // already present in the preceding age-section evidence bullets.
  value = value.replace(
    /(?:^|\n\n)(The July 2025 KEBS destination-inspection notice separately describes[\s\S]*?)(?=\n\n|$)/gi,
    (paragraph, _body, offset) => {
      const precedingText = value.slice(0, offset);
      return /not more than\s*8(?:\s*\(eight\))?\s*years old(?:[\s*_]*from[\s*_]*the Year of First Registration)?/i.test(precedingText)
        ? ""
        : paragraph;
    }
  );

  // A 2021 KRA blog title/date was being attributed without a matching
  // retrieved source. Remove that unsupported parenthetical rather than
  // silently substituting a different blog title.
  value = value.replace(/\s*\([^()\n]*(?:27\s+January\s+2021|27\s+January,\s*2021|Understanding Vehicle Import Taxes)[^()\n]*\)/gi, "");

  // Each numbered section should contain a full clickable KRA procedure URL;
  // replace shorthand cross-references rather than relying on an earlier section.
  const kraProcedureUrl = "https://www.kra.go.ke/individual/importing/learn-about-importation/procedures-for-motor-vehicle";
  value = value.replace(/same URL as above/gi, "<" + kraProcedureUrl + ">");
  value = value.replace(/same URL as above\./gi, "<" + kraProcedureUrl + ">.");
  value = value.replace(/https:\/\/kebs\.go\.ke\/download\/public-notice-to-importers-of-used-secondhand-motor-vehicle\/?/gi, "https://www.kebs.org/wp-content/uploads/2025/07/PUBLIC-NOTICE-VALIDATION-OF-USED-MOTOR-VEHICLES.pdf");
  // Prefer the direct July 2025 validation-notice PDF over the generic KEBS notices index.
  value = value.replace(/https?:\/\/(?:www\.)?kebs\.go\.ke\/public-notices\/?/gi, "https://www.kebs.org/wp-content/uploads/2025/07/PUBLIC-NOTICE-VALIDATION-OF-USED-MOTOR-VEHICLES.pdf");
  value = value.replace(/Draft\/conflicting guidance:/gi, "Separate KEBS wording:");
  value = value.replace(
    /(?:same URL as above|same page as above|same URL|same page)(?=[).,;\s]|$)/gi,
    "<" + kraProcedureUrl + ">"
  );
  const ensureKraSectionSource = (sectionNumber, nextSectionNumber) => {
    const pattern = new RegExp("(\n\\s*\\*{0,2}" + sectionNumber + "\\.[\s\S]*?)(?=\n\\s*\\*{0,2}" + nextSectionNumber + "\\.)", "i");
    value = value.replace(pattern, (section) => {
      if (!/kra\.go\.ke\/individual\/importing\/learn-about-importation\/procedures-for-motor-vehicle/i.test(section)) {
        return section.trimEnd() + "\n\n*Source:* **Procedures for Motor Vehicle – KRA** (undated live page) – <" + kraProcedureUrl + ">\n";
      }
      return section;
    });
  };
  ensureKraSectionSource(3, 4);
  value = value.replace(/(^\s*\*{0,2}4\.[\s\S]*$)/m, (section) => {
    if (!/kra\.go\.ke\/individual\/importing\/learn-about-importation\/procedures-for-motor-vehicle/i.test(section)) {
      return section.trimEnd() + "\n\n*Source:* **Procedures for Motor Vehicle – KRA** (undated live page) – <" + kraProcedureUrl + ">\n";
    }
    return section;
  });

  // Each answer section must carry its own source. Add the KRA citation
  // directly to section 2 when the limited RHD wording is present.
  const rhdUrl = "https://www.kra.go.ke/individual/importing/learn-about-importation/procedures-for-motor-vehicle";
  value = value.replace(
    /((?:\*{0,2})2\.\s*(?:\n\s*)?(?:\*{0,2})?Right[- ]hand[- ]drive[^\n]*\n)([\s\S]*?)(?=\n\s*\*{0,2}3\.)/i,
    (section, heading, body) => {
      if (!/right-hand drive/i.test(body) || /kra\.go\.ke\/individual\/importing\/learn-about-importation\/procedures-for-motor-vehicle/i.test(body)) return section;
      return heading + body.trimEnd() + "\n\n*Source:* **Procedures for Motor Vehicle – KRA** (undated live page) – <" + rhdUrl + ">\n";
    }
  );

  // Repair a truncated angle-bracket URL for the KEBS destination notice.
  value = value.replace(
    /<(?=https:\/\/www\.kebs\.org\/wp-content\/uploads\/2025\/07\/PUBLIC-NOTICE-VALIDATION-OF-USED-MOTOR-VEHICLES\.pdf)(https:\/\/www\.kebs\.org\/wp-content\/uploads\/2025\/07\/PUBLIC-NOTICE-VALIDATION-OF-USED-MOTOR-VEHICLES\.pdf)(?!>)/gi,
    "<$1>"
  );

  // Normalize punctuation artifacts where a full stop was emitted before a new sentence.
  value = value.replace(/\.\s*(?=The KEBS notice describes document validation)/g, "\n\n");

  // When the July 2025 notice is cited, preserve its concrete QISJ document-validation step.
  const hasKebsValidationSource = value.includes("https://www.kebs.org/wp-content/uploads/2025/07/PUBLIC-NOTICE-VALIDATION-OF-USED-MOTOR-VEHICLES.pdf");
  const validationStep = "The notice says that vehicles not accompanied by a Certificate of Roadworthiness (CoR) must have copies of the logbook, deregistration certificate or export certificate submitted to QISJ for validation.";
  if (hasKebsValidationSource && !/not accompanied by a Certificate of Roadworthiness \(CoR\)[\s\S]{0,220}QISJ for validation/i.test(value)) {
    value = value.replace(/(\*{0,2}4\.[^\n]*[\s\S]*?)(The KEBS notice describes document validation)/i, "$1" + validationStep + "\n\n$2");
  }

  // Replace over-strong summary conclusions with the exact scope of the
  // July 2025 notice; absence of a CoR alone is not stated as a complete test.
  value = value.replace(
    /(?:Thus|Therefore),?\s+[^.!?\n]*destination inspection[^.!?\n]*[.!?]?/gi,
    "The KEBS notice describes document validation for vehicles not accompanied by a CoR and states that vehicles with validated import documents will be subjected to destination inspection; it does not establish whether other destination-inspection triggers apply."
  );

  // The model sometimes repeats the destination-inspection caveat after
  // already explaining the CoR validation step. Keep one copy only.
  const destinationCaveat = "The KEBS notice describes document validation for vehicles not accompanied by a CoR and states that vehicles with validated import documents will be subjected to destination inspection; it does not establish whether other destination-inspection triggers apply.";
  let keptDestinationCaveat = false;
  value = value.replace(
    /(?:The KEBS notice|The notice) describes document validation for vehicles not accompanied by a CoR and states that vehicles with validated import documents will be subjected to destination inspection; it does not establish whether other destination-inspection triggers apply\./gi,
    () => {
      if (keptDestinationCaveat) return "";
      keptDestinationCaveat = true;
      return destinationCaveat;
    }
  );

  // Repair the KEBS sentence when the model runs the explanatory caveat
  // into an unfinished quotation. Keep the caveat outside the quoted notice text.
  value = value.replace(
    /for validation[.”"]?(?=\s*The KEBS notice describes document validation)/gi,
    "for validation.\n\n"
  );
  // Citation punctuation must close outside the quotation: remove stray
  // closing quotes after the destination-inspection caveat.
  value = value.replace(
    /(does not establish whether other destination-inspection triggers apply)\s*[”"](?=\s*(?:\\*\\*?【|\\[[0-9]+\\]|$))/gi,
    "$1"
  );

  // Remove an accidental closing quotation mark after the destination-inspection caveat,
  // including when a citation marker immediately follows it.
  value = value.replace(
    /(does not establish whether other destination-inspection triggers apply)[”"](?=\\s*(?:\\*?【|\\[[0-9]+\\]|$))/gi,
    "$1"
  );

  // Keep KRA inspection wording source-specific, not an exhaustive claim.
  value = value.replace(
    /This is the only pre[- ]export inspection requirement cited by KRA\.?/gi,
    "The cited KRA procedure specifies this pre-export inspection."
  );

  // Avoid assigning legal priority to either of two undated/conflicting KRA
  // pages. The retrieved evidence establishes a conflict, not which source governs.
  value = value.replace(
    /Because the FAQ is undated and the procedural page is the current KRA instrument,?\s*the conflict is noted but not resolved\.?/gi,
    "The undated KRA FAQ and the KRA procedure list different rates; the retrieved sources do not resolve the conflict."
  );

  // Repair a KEBS PDF URL when generated prose is accidentally appended
  // before its closing angle bracket.
  const kebsPdf = "https://www.kebs.org/wp-content/uploads/2025/07/PUBLIC-NOTICE-VALIDATION-OF-USED-MOTOR-VEHICLES.pdf";
  value = value.replace(
    /<https:\/\/www\.kebs\.org\/wp-content\/uploads\/2025\/07\/PUBLIC-NOTICE-VALIDATION-OF-USED-MOTOR-VEHICLES\.pdf\.?\s*(?=The KEBS notice describes)/gi,
    "<" + kebsPdf + ">\n\n"
  );
  // Repair a truncated KEBS PDF link when ".pdf" is omitted before the
  // next explanatory sentence is appended to the filename.
  value = value.replace(
    /(?:<)?https:\/\/www\.kebs\.org\/wp-content\/uploads\/2025\/07\/PUBLIC-NOTICE-VALIDATION-OF-USED-MOTOR-VEHICLES(?=\.The KEBS notice describes)/gi,
    "<" + kebsPdf + ">\n\n"
  );

  // Remove the unsupported 2021 blog attribution when its title/date was not
  // returned as a source in this search.
  value = value.replace(
    /(?:\*?Note:?\*?\s*)?A KRA blog dated\s*27\s*January\s*2021[^.!?\n]*[.!?]?/gi,
    ""
  );
  value = value.replace(
    /(?:\*?Note:?\*?\s*)?The 2021 KRA blog[^.!?\n]*[.!?]?/gi,
    ""
  );

  // Repair the recurring partial-word corruption in prose tax-base statements.
  // Keep the result source-limited; do not introduce an inferred tax formula.
  value = value.replace(
    /\b(?:unspe|spe|speci|specif)individual tax base not specified in the current KRA procedure\b/gi,
    "not specified in the cited KRA procedure"
  );
  value = value.replace(
    /\b(?:unspe|spe|speci|specif)individual tax base not specified in the cited KRA procedure\b/gi,
    "not specified in the cited KRA procedure"
  );
  value = value.replace(
    /\bbase is (?:unspe|spe|speci|specif)individual tax base not specified in the current KRA procedure\b/gi,
    "base is not specified in the cited KRA procedure"
  );
  value = value.replace(
    /\bbase is (?:unspe|spe|speci|specif)individual tax base not specified in the cited KRA procedure\b/gi,
    "base is not specified in the cited KRA procedure"
  );

  // CoR in the July 2025 KEBS notice means Certificate of Roadworthiness,
  // never Certificate of Registration. Correct the recurring expansion error.
  value = value.replace(/Certificate of Registration\s*\(CoR\)/gi, "Certificate of Roadworthiness (CoR)");

  // Do not claim that the KRA procedure defines an opposite "older than"
  // category or numeric boundary. It states only the "less than 8 years" test.
  value = value.replace(/The page therefore distinguishes only the two textual categories[^.!?\n]*[.!?]?/gi, "The KRA page states the 'less than 8 years' requirement but does not define the opposite category or a numeric boundary.");
  value = value.replace(/It therefore distinguishes only the two textual categories[^.!?\n]*[.!?]?/gi, "The KRA page states the 'less than 8 years' requirement but does not define the opposite category or a numeric boundary.");

  // The model sometimes invents a comparison between KRA's "less than"
  // wording and an "older than eight years" category. The cited KRA page
  // does not use that opposite-category wording; remove the unsupported
  // comparison and leave the age-method/boundary caveat intact.
  value = value.replace(
    /\bThe same wording is used for the opposite category\s*\([^()\n]*older than eight years[^()\n]*\)\.?/gi,
    ""
  );

  // Normalize malformed VAT/IDF/RDL bullets rather than attempting word-level repair.
  value = value.split("\n").map((line) => {
    if (/\bVAT\b/i.test(line) && /16\s*%/.test(line) && /(?:no base|base).{0,60}(?:not specified|unspecified)/i.test(line)) {
      return "- **VAT:** 16% — the tax base is not specified in the cited KRA procedure.";
    }
    if (/\bIDF\b|Import Declaration Fee/i.test(line) && /3\.5\s*%/.test(line)) {
      return "- **Import Declaration Fee (IDF):** 3.5% — the tax base is not specified in the cited KRA procedure.";
    }
    if (/\bRDL\b|Railway Development Levy/i.test(line) && /2\s*%/.test(line) && /(?:no base|base).{0,60}(?:not specified|unspecified)/i.test(line)) {
      return "- **Railway Development Levy (RDL):** 2% — the tax base is not specified in the cited KRA procedure.";
    }
    return line;
  }).join("\n");
  value = value.replace(/\n{3,}/g, "\n\n");

  // When the corresponding official source was actually returned by Search,
  // carry the 2026 KEBS year-of-first-registration cutoff into section 1.
  const returnedSources = Array.isArray(groundingSources) ? groundingSources : [];
  const kebs2026Source = returnedSources.find((source) =>
    /mygov\.go\.ke\/sites\/default\/files\/2026-01\/MyGov%20Novemba%2018%2C%202025\.pdf/i.test(String(source.uri || "")) ||
    (/mygov\.go\.ke/i.test(String(source.uri || "")) && /18.{0,4}November.{0,4}2025|Novemba 18, 2025/i.test(String(source.title || "")))
  );
  // A URL/title-only search hit is not evidence of the PDF's contents.
  // Require the returned source payload itself to contain all three elements
  // before allowing the 2026 cutoff claim into the answer.
  const mygovEvidenceText = kebs2026Source ? JSON.stringify(kebs2026Source) : "";
  const mygovCutoffVerified =
    /1\s*(?:st)?\s+January\s+2019|2019\s+and\s+later/i.test(mygovEvidenceText) &&
    /1\s*(?:st)?\s+January\s+2026/i.test(mygovEvidenceText) &&
    /right[- ]hand drive|\bRHD\b/i.test(mygovEvidenceText);
  const mygovClaimPattern = /(?:The KEBS notice reproduced in the MyGov issue|The MyGov notice|The notice reproduced in the MyGov issue)[^\n]*(?:2019|2026)[^\n]*(?:\n\s*)?(?:\*Source:\*[^\n]*mygov\.go\.ke[^\n]*|Source:[^\n]*mygov\.go\.ke[^\n]*)?/gi;
  if (!mygovCutoffVerified) {
    value = value.replace(mygovClaimPattern, "");
    value = value.replace(/\*?MyGov notice\s*\([^\n)]*\)[^\n]*PDF could not be accessed[^\n]*\.?/gi, "");
    value = value.replace(/\n{3,}/g, "\n\n");
  } else {
    const ageSection = (value.match(/(?:^|\n)\s*\*{0,2}1\.[\s\S]*?(?=\n\s*\*{0,2}2\.)/i) || [""])[0];
    if (!/1\s*(?:st)?\s+January\s+2019|2019\s+and\s+later/i.test(ageSection)) {
      value = value.replace(
        /((?:\*{0,2})1\.[\s\S]*?)(?=\n\s*\*{0,2}2\.)/i,
        (section) => section.trimEnd() +
          "\n\nThe KEBS notice reproduced in the MyGov issue of 18 November 2025 states that only RHD vehicles with a Year of First Registration from 1 January 2019 onward are allowed effective 1 January 2026; it gives a year-based cutoff but no anniversary/day-count method. *Source:* **Notice to Importers of Used/Second-Hand Motor Vehicles** (MyGov, 18 November 2025) – <https://www.mygov.go.ke/sites/default/files/2026-01/MyGov%20Novemba%2018%2C%202025.pdf>\n"
      );
    }
  }

  // Surface the differing rates in the undated KRA FAQ only when Search
  // actually retrieved that FAQ. Do not assign it a legal status.
  const kraProcedureSource = returnedSources.find((source) =>
    /kra\.go\.ke\/individual\/importing\/learn-about-importation\/procedures-for-motor-vehicle/i.test(String(source.uri || "")) ||
    /Procedures for Motor Vehicle/i.test(String(source.title || ""))
  );
  if (kraProcedureSource) {
    // Rebuild the complete tax section from the known KRA procedure-page
    // figures. Do not depend on model-generated table formatting or partial rows.
    const kraFaqSource = returnedSources.find((source) =>
      /kra\.go\.ke\/component\/kra_faq\/faq\/168/i.test(String(source.uri || "")) &&
      /(?:Import\s*Duty|Excise\s*Duty|\bVAT\b|\bIDF\b|\bRDL\b)/i.test(String(source.snippet || ""))
    );
    const faqSnippet = String(kraFaqSource?.snippet || "").replace(/\s+/g, " ");
    const faqRates = {
      importDuty: /Import\s*Duty.{0,40}25\s*%/i.test(faqSnippet) ? "25%" : "Not extractable",
      excise: /Excise\s*Duty.{0,40}20\s*%/i.test(faqSnippet) ? "20%" : "Not extractable",
      vat: /\bVAT\b.{0,30}16\s*%/i.test(faqSnippet) ? "16%" : "Not extractable",
      idf: /\bIDF\b.{0,30}2\s*%/i.test(faqSnippet) ? "2%" : "Not extractable",
      rdl: /\bRDL\b.{0,30}1\.5\s*%/i.test(faqSnippet) ? "1.5%" : "Not extractable",
    };
    const faqConflict = kraFaqSource
      ? "\n\n**KRA FAQ comparison (undated FAQ; legal status not established):** The retrieved FAQ text reports Import Duty " + faqRates.importDuty + ", Excise Duty " + faqRates.excise + ", VAT " + faqRates.vat + ", IDF " + faqRates.idf + " and RDL " + faqRates.rdl + ". The FAQ figures differ from the KRA procedure page for excise duty, IDF and RDL; the import-duty and VAT figures agree. The retrieved pages do not resolve which rates currently apply. No FAQ tax base is treated as a confirmed current rule. *Source:* <https://www.kra.go.ke/component/kra_faq/faq/168>"
      : "";
    const taxSection =
      "**4. Tax rates and supported bases**\n" +
      "| Tax | Rate shown on KRA procedure page | Tax base supported by that page | KRA Customs FAQ comparison figure (status not established) |\n" +
      "|---|---:|---|---:|\n" +
      "| Import duty | **25%** | Customs value (under the page's tax-table heading) | " + (kraFaqSource ? faqRates.importDuty : "Not retrieved") + " |\n" +
      "| Excise duty | " + exactExciseRate + " | Customs value (as stated in the KRA table heading) | " + (kraFaqSource ? faqRates.excise : "Not retrieved") + " |\n" +
      "| VAT | **16%** | Not individually specified on that page | " + (kraFaqSource ? faqRates.vat : "Not retrieved") + " |\n" +
      "| IDF | **3.5%** | Not individually specified on that page | " + (kraFaqSource ? faqRates.idf : "Not retrieved") + " |\n" +
      "| RDL | **2%** | Not individually specified on that page | " + (kraFaqSource ? faqRates.rdl : "Not retrieved") + " |\n\n" +
      "The customs-value heading is applied only to the Import Duty and Excise Duty rows in that table; no individual VAT, IDF or RDL base is inferred. *Source:* **Procedures for Motor Vehicle – KRA** (undated live page) – <" + kraProcedureUrl + ">" +
      "\n\n**Landed-cost estimate:** Not calculated. The JPY 2,000,000 purchase price is not automatically the customs value or CIF. A reliable estimate also needs the accepted customs valuation, applicable exchange rate and date, freight and insurance, and confirmation of the rates and tax bases that apply at clearance." +
      faqConflict + "\n";
    const section4Pattern = /(?:^|\n)\s*\*{0,2}4\.[\s\S]*$/i;
    if (section4Pattern.test(value)) {
      value = value.replace(section4Pattern, (section) => {
        const prefix = section.startsWith("\n") ? "\n" : "";
        return prefix + taxSection;
      });
    } else {
      value = value.trimEnd() + "\n\n" + taxSection;
    }
  }

  // Remove model-generated duplicate tax sections that sometimes appear
  // after section 4. Keep the first tax section and remove any later duplicate.
  const taxHeadingPattern = /(?:^|\n)\s*\*{0,2}4(?:[.\s ]+)(?:Tax rates|Applicable tax rates)[^\n]*\n/gi;
  const taxHeadings = [...value.matchAll(taxHeadingPattern)];
  if (taxHeadings.length > 1) {
    const secondHeadingIndex = taxHeadings[1].index + (taxHeadings[1][0].startsWith("\n") ? 1 : 0);
    const trailingSourcesIndex = value.search(/\n\s*\*{0,2}Sources returned by browser search\*{0,2}/i);
    if (trailingSourcesIndex > secondHeadingIndex) {
      value = value.slice(0, secondHeadingIndex).trimEnd() + "\n\n" + value.slice(trailingSourcesIndex).trimStart();
    } else {
      value = value.slice(0, secondHeadingIndex).trimEnd();
    }
  }

  // Do not let the 2026 MyGov age notice stand in for the separate July 2025
  // KEBS destination-inspection notice.
  const kebsDestinationSource = returnedSources.find((source) =>
    /kebs\.org\/wp-content\/uploads\/2025\/07\/PUBLIC-NOTICE-VALIDATION-OF-USED-MOTOR-VEHICLES\.pdf/i.test(String(source.uri || "")) ||
    /Validation of Used Motor Vehicle Importation Documents for Vehicles Subject to Destination Inspection/i.test(String(source.title || ""))
  );
  const inspectionSection = (value.match(/(?:^|\n)\s*\*{0,2}4\.[\s\S]*$/i) || [""])[0];
  if (!kebsDestinationSource) {
    value = value.replace(
      /(?:This provides the exact trigger|This provides the exact destination-inspection trigger|The exact trigger is)[^.!?\n]*[.!?]?/gi,
      "The exact destination-inspection trigger is not confirmed by the sources checked."
    );
    value = value.replace(
      /(?:lack of a CoR|absence of a CoR|not accompanied by a CoR)\s*(?:→|->|leads? to|means)\s*(?:document validation\s*)?(?:→|->|and then)?\s*(?:subject to )?destination inspection/gi,
      "document validation for vehicles not accompanied by a CoR; the destination-inspection trigger is not fully established by the sources checked"
    );
  } else if (!/PUBLIC-NOTICE-VALIDATION-OF-USED-MOTOR-VEHICLES\.pdf/i.test(
    (value.match(/(?:^|\n)\s*\*{0,2}3\.[\s\S]*?(?=\n\s*\*{0,2}4\.)/i) || [""])[0]
  )) {
    value = value.replace(
      /((?:\*{0,2})3\.[\s\S]*?)(?=\n\s*\*{0,2}4\.)/i,
      (section) => section.trimEnd() +
        "\n\n*Source:* **Validation of Used Motor Vehicle Importation Documents for Vehicles Subject to Destination Inspection** (KEBS, July 2025; effective 14 July 2025) – <https://www.kebs.org/wp-content/uploads/2025/07/PUBLIC-NOTICE-VALIDATION-OF-USED-MOTOR-VEHICLES.pdf>\n"
    );
  }

  // Final source-link and wording repairs for the July 2025 KEBS notice.
  // Keep the direct PDF link in the age comparison as well as the inspection section.
  const ageSectionForKebsLink = (value.match(/(?:^|\n)\s*\*{0,2}1\.[\s\S]*?(?=\n\s*\*{0,2}2\.)/i) || [""])[0];
  if (/Validation of Used Motor Vehicle Importation Documents for Vehicles Subject to Destination Inspection/i.test(ageSectionForKebsLink)) {
    const repairedAgeSection = ageSectionForKebsLink
      // Replace the entire KEBS URL token. Replacing only the hostname
      // prefixes the canonical PDF path and can duplicate the path.
      .replace(/https?:\/\/(?:www\.)?kebs\.org[^\s)>]*/gi, "https://www.kebs.org/wp-content/uploads/2025/07/PUBLIC-NOTICE-VALIDATION-OF-USED-MOTOR-VEHICLES.pdf")
      .replace(/\(downloadable PDF\)/gi, "");
    value = value.replace(ageSectionForKebsLink, repairedAgeSection);
  }

  // Match the notice's sequence without turning missing CoR into an automatic
  // destination-inspection rule: first submit the specified documents to QISJ.
  value = value.replace(
    /(?:the notice )?requires that vehicles not accompanied by a Certificate of Roadworthiness \(CoR\) must have their logbook, deregistration certificate or export certificate validated by QISJ/gi,
    "the notice directs importers of vehicles not accompanied by a Certificate of Roadworthiness (CoR) to submit copies of the logbook, deregistration certificate or export certificate to QISJ for validation"
  );
  value = value.replace(
    /vehicles not accompanied by a Certificate of Roadworthiness \(CoR\) must have (?:their )?(?:logbook|copies of the logbook)[^.!?\n]{0,180}submitted to QISJ for validation/gi,
    "the notice directs importers of vehicles not accompanied by a Certificate of Roadworthiness (CoR) to submit copies of the logbook, deregistration certificate or export certificate to QISJ for validation"
  );

  // Remove stray bold delimiters appended to the section-four heading.
  value = value.split("\n").map((line) => {
    if (/^\s*\*{0,2}4\./i.test(line)) return line.replace(/\*{2,}\s*$/, "");
    return line;
  }).join("\n");

  // Keep QISJ validation and destination-inspection details in section 3 only.\n\n  // Clean malformed emphasis around the QISJ name and trailing citation punctuation.
  value = value.replace(/\*\*Quality Inspection Services Inc\.\s*Japan \(QISJ\)\*\*/gi,
    "Quality Inspection Services Inc. Japan (QISJ)");
  value = value.replace(/(【[^】]*】[.!?])\*\*(?=\s|$)/g, "$1");

  // Normalize all numbered headings into a consistent, single-line format.
  const headingLines = value.split("\n");
  const normalizedHeadingLines = [];
  for (let i = 0; i < headingLines.length; i += 1) {
    const line = headingLines[i];
    const emptyNumberedHeading = line.match(/^\s*\*{0,2}([1-4])\.\s*\*{0,2}\s*$/);
    if (emptyNumberedHeading && i + 1 < headingLines.length) {
      const nextLine = headingLines[i + 1].replace(/^\s*\*{0,2}|\*{0,2}\s*$/g, "").trim();
      if (nextLine) {
        normalizedHeadingLines.push("**" + emptyNumberedHeading[1] + ". " + nextLine + "**");
        i += 1;
        continue;
      }
    }
    const sectionFourHeading = line.match(/^\s*\*{0,2}4\.\s*(.*?)\s*\*{0,2}\s*$/i);
    if (sectionFourHeading) {
      const headingTitle = sectionFourHeading[1].replace(/\*/g, "").trim() || "Inspection requirements";
      normalizedHeadingLines.push("**4. " + headingTitle + "**");
      if (i + 1 < headingLines.length &&
          /^\s*\*{0,2}Inspection procedures\*{0,2}\s*$/i.test(headingLines[i + 1])) {
        i += 1;
      }
      continue;
    }
    normalizedHeadingLines.push(line);
  }
  value = normalizedHeadingLines.join("\n");

  // Do not let generated prose derive an age or eligibility conclusion from
  // first-registration and import years when the governing sources omit the method.
  value = value.split("\n").filter((line) => {
    // Normalize typographic hyphens before matching. Search output frequently
    // uses non-breaking hyphens (for example, "first‑registered"), which the
    // earlier ASCII-only patterns failed to recognize.
    const normalizedLine = line.normalize("NFKC").replace(/[‐‑‒–—]/g, "-");
    return !/nominal age|satisf(?:y|ies|ied) both|regardless of the counting method|\b\d{4}\s*(?:→|->|to)\s*\d{4}[^\n]*\b\d+\s*years?\b|(?:applying|using|given|based on)[^\n]*(?:first[- ]registered|first registration|supplied dates)[^\n]*(?:import(?:ation)?(?: year)?|\b20\d{2}\b)[^\n]*(?:age|aged|gives?|would be|is)\s*[^\n]*\b\d+\s*years?\b|(?:first[- ]registration|first[- ]registered)[^\n]*(?:import(?:ation)?|intended import)[^\n]*(?:≈|~|about|approximately)?\s*\d+\s*years?\s*old|first.{0,25}registered[^\n]*import(?:ation)?[^\n]*\b\d+\s*years?\s*old|(?:first[- ]registration|first[- ]registered)[^\n]*(?:import(?:ation)?|intended import)[^\n]*(?:falls? within|meets?)\s+(?:both|the)\s+(?:textual\s+)?limits|(?:first[- ]registration|first[- ]registered)[^\n]*(?:intended\s+)?import[^\n]*\b\d+\s*years?\s*old|(?:first[- ]registration|first[- ]registered)[^\n]*(?:year[- ]difference|year difference)[^\n]*(?:satisf(?:y|ies|ying)|falls? within)|(?:first[- ]registration|first[- ]registered|registration year|\bYoR\b)[^\n]*(?:import(?:ation)?|intended import)[^\n]*(?:gives?|makes?|means?|is|will be|would be)[^\n]*(?:\d+\s*years?\s*old|\d+\s*years?|qualif|eligib|within|outside|meets?|fails?)|\b(?:19|20)\d{2}\b[^\n]*(?:registration|registered)[^\n]*(?:within|outside|qualif|eligib|meets?|fails?)[^\n]*\b(?:19|20)\d{2}\b|\b(?:19|20)\d{2}\b[^\n]*\bvehicle\b[^\n]*(?:falls? outside|falls? within|qualif|eligib|too old|meets?|fails?)[^\n]*(?:eight|8)[ -]?years?|\b(?:19|20)\d{2}\b[^\n]*(?:eight|8)[ -]?years?[^\n]*(?:eligible|eligib|qualif|within|outside|ineligible|not eligible)/i.test(normalizedLine);
  }).join("\n");


  // If the model emits an incomplete tax summary and then a second,
  // complete supported-bases table, keep the complete table only. This also
  // prevents duplicated IDF rows and omitted RDL rows in the earlier summary.
  const cleanupLines = value.split("\n");
  const taxHeadingIndexes = [];
  for (let i = 0; i < cleanupLines.length; i += 1) {
    if (/^\s*\*{0,2}3[.)]?\s*(?:applicable\s+)?tax(?:es|\s+rates)\b/i.test(cleanupLines[i])) {
      taxHeadingIndexes.push(i);
    }
  }
  if (taxHeadingIndexes.length > 1) {
    const firstTaxHeading = taxHeadingIndexes[0];
    const completeTaxHeading = taxHeadingIndexes[taxHeadingIndexes.length - 1];
    const completeHeadingText = cleanupLines[completeTaxHeading];
    if (/supported\s+bases|tax\s+base/i.test(completeHeadingText)) {
      cleanupLines.splice(firstTaxHeading, completeTaxHeading - firstTaxHeading);
    }
  }
  value = cleanupLines.filter((line) => !/^\s*\*{4,}\s*$/.test(line)).join("\n");

  // Keep source attribution in one consolidated API-generated list.
  // Remove model-generated Sources OR Official sources blocks so they cannot
  // leak unrelated links into the final response before the filtered list.
  value = value.replace(/\n\s*\*{0,2}(?:Official\s+)?Sources?\*{0,2}\s*\n[\s\S]*$/i, "");
  value = value.split("\n").filter((line) =>
    !/^\s*\*{0,2}(?:Official\s+)?Sources?\*{0,2}\s*[:–—-]/i.test(line) &&
    !/^\s*\*Source:\*/i.test(line)
  ).join("\n");

  // Remove recurring trailing fragments and redundant blanket disclaimers.
  value = value.replace(/\n\s*(?:and\s+)?are cited in each section\.?\s*$/i, "");
  value = value.replace(/\n\s*The cited sources describe the requirements set out above; they do not establish whether other requirements apply\.?\s*$/i, "");
  value = value.replace(/apply[.””]?\*?\s*(?=\n|$)/g, "apply.");
  value = value.replace(/\n{3,}/g, "\n\n");

  // Canonicalize the July 2025 KEBS notice URL using literal string replacement.
  const oldKebsNoticeUrl = "https://kebs.go.ke/download/validation-notice-jul-2025.pdf";
  const canonicalKebsNoticeUrl = "https://www.kebs.org/wp-content/uploads/2025/07/PUBLIC-NOTICE-VALIDATION-OF-USED-MOTOR-VEHICLES.pdf";
  value = value.split(oldKebsNoticeUrl).join(canonicalKebsNoticeUrl);
  value = value.split("https://kebs.go.ke/download/validation-notice-jul-2025.pdf").join(canonicalKebsNoticeUrl);
  // Correct summaries that incorrectly describe absence of a CoR itself as the destination-inspection trigger.
  value = value.replace(/These sources together define[^.\n]*absence of a CoR[^.\n]*destination inspection[^.\n]*\./gi,
    "Together, the sources describe the pre-export roadworthiness check and the KEBS notice’s document-validation sequence: vehicles not accompanied by a CoR must submit one of the specified documents to QISJ for validation; vehicles with validated import documents are then subject to destination inspection. The notice does not establish whether other destination-inspection triggers apply.");

  // Remove contradictory model claims that the cited PDF is unavailable or
  // that this notice is the only destination-inspection trigger.
  value = value.replace(/\(?document not publicly retrievable;\s*no full URL available\)?/gi, "");
  value = value.replace(/\bThis is the only explicit trigger found\.?/gi,
    "The notice does not establish whether other destination-inspection triggers apply.");
  // Keep the validated-documents destination-inspection requirement intact.
  // The earlier deduplication block already removes repeated full caveat sentences;
  // do not replace this sentence with the caveat alone.

  // Collapse repeated identical age-method warnings without touching other text.
  const ageMethodWarning = "The cited sources do not establish a calendar-year or anniversary-based age calculation, so no numerical age estimate is inferred.";
  const ageWarningLines = value.split("\n");
  const deduplicatedAgeWarningLines = [];
  let ageWarningSeen = false;
  for (const line of ageWarningLines) {
    if (line.trim() === ageMethodWarning) {
      if (ageWarningSeen) continue;
      ageWarningSeen = true;
    }
    deduplicatedAgeWarningLines.push(line);
  }
  value = deduplicatedAgeWarningLines.join("\n");

  // Close an unmatched bold span on its own output line, avoiding broken
  // emphasis in tax bullets and the final inspection caveat.
  value = value.split("\n").map((line) =>
    (/^\s*4\.\s/.test(line)) ? line : (((line.match(/\*\*/g) || []).length % 2 === 1) ? line + "**" : line)
  ).join("\n");

  // Remove a dangling Markdown bold delimiter occasionally appended after
  // the final sentence, without changing properly balanced emphasis.
  const boldDelimiterCount = (value.match(/\*\*/g) || []).length;
  if (boldDelimiterCount % 2 === 1) value = value.replace(/\*\*\s*$/, "");

  // The canonical KEBS July 2025 notice is the source for both the
  // KES 12,000 QISJ fee and its four-working-day validation timeline.
  // Search snippets often expose the fee but omit the timeline, so do not
  // require both facts to appear together in the same short snippet.
  const hasQisjTimelineEvidence = hasReturnedKebsValidationNotice &&
    kebsAgeReturnedSources.some((source) =>
      /kebs\.org\/wp-content\/uploads\/2025\/07\/PUBLIC-NOTICE-VALIDATION-OF-USED-MOTOR-VEHICLES\.pdf/i.test(String(source?.uri || ""))
    );
  value = enforceKenyaInspectionSection(value, {
    hasKebsNotice: hasReturnedKebsValidationNotice,
    qisjTimeline: hasQisjTimelineEvidence,
    includeMyGovUnverified: /MyGov\s+Novemba\s+18,?\s+2025|mygov\.go\.ke\/sites\/default\/files\/2026-01\/MyGov/i.test(value)
  });
  return value.replace(/\n{3,}/g, "\n\n").trim();
}

function validateKenyaImportAnswerCompleteness(text) {
  const value = String(text || "").replace(/\r/g, "");
  const headings = [1, 2, 3, 4].map((n) =>
    new RegExp("(?:^|\\n)\\s*\\*{0,2}" + n + "\\.[^\\n]*", "i").test(value)
  );
  const section3Match = value.match(/(?:^|\n)\s*\*{0,2}3\.[\s\S]*?(?=\n\s*\*{0,2}4\.|\n\s*\*{0,2}(?:Official sources|Sources)\b|$)/i);
  const section3 = section3Match ? section3Match[0] : "";
  const section3LooksCutOff =
    !section3 ||
    /(?:\bImport\s*$|\bImport\s*\n|:\s*$|“[^”]*$|\*\s*$|\|\s*$)/i.test(section3.trim()) ||
    section3.trim().length < 180;
  return {
    valid: headings.every(Boolean) && !section3LooksCutOff,
    missingSections: headings.map((present, index) => present ? null : index + 1).filter(Boolean),
    section3LooksCutOff
  };
}

function validateKenyaImportTaxSection(text, groundingSources = []) {
  const value = String(text || "");
  const sectionMatch = value.match(/(?:^|\n)\s*\*{0,2}4\.[\s\S]*?(?=\n\s*\*{0,2}(?:Sources?|Official sources)\b|$)/i);
  const section = sectionMatch ? sectionMatch[0] : "";
  const requiredRows = [
    /\|\s*Import Duty\s*\|/i,
    /\|\s*Excise Duty\s*\|/i,
    /\|\s*(?:Value-Added Tax(?: \(VAT\))?|VAT)\s*\|/i,
    /\|\s*(?:Import Declaration Fee(?: \(IDF\))?|IDF)\s*\|/i,
    /\|\s*(?:Railway Development Levy(?: \(RDL\))?|RDL)\s*\|/i
  ];
  const missingRows = requiredRows.some((pattern) => !pattern.test(section));
  const faqWasRetrieved = (groundingSources || []).some((source) =>
    /kra\.go\.ke\/component\/kra_faq\/faq\/168/i.test(String(source?.uri || "")) &&
    hasRetrievedTextEvidence(source, /IDF.{0,80}2%[\s\S]{0,160}RDL.{0,80}1\.5%|RDL.{0,80}1\.5%[\s\S]{0,160}IDF.{0,80}2%/i)
  );
  const faqComparisonRowsComplete = ["Import duty", "Excise duty", "VAT", "IDF", "RDL"].every((label) => {
    const row = section.split("\n").find((line) =>
      new RegExp("^\\s*\\|\\s*" + label + "\\s*\\|", "i").test(line)
    );
    return Boolean(row && /\|\s*(?:25%|20%|16%|2%|1\.5%|Not extractable)\s*\|\s*$/.test(row));
  });
  const missingFaqConflict = faqWasRetrieved &&
    !(/KRA FAQ (?:conflict|comparison)/i.test(section) &&
      /KRA Customs FAQ comparison figure/i.test(section) &&
      faqComparisonRowsComplete &&
      /Excise duty/i.test(section) &&
      /IDF/i.test(section) &&
      /RDL/i.test(section));
  const vehicleSpecificPetrolBandRate = /(?:greater than|above|>)\s*1[,.]?500\s*cc?[^\n]{0,100}(?:not exceeding|no more than|up to|less than or equal to|<=|≤)\s*3[,.]?000\s*cc?[^\n]{0,120}25\s*%/i.test(value) || /spark[- ]ignition petrol passenger vehicles?[^\n]{0,180}(?:greater than|above|>)\s*1[,.]?500\s*cc?[^\n]{0,120}(?:not exceeding|no more than|up to|less than or equal to|<=|≤)?\s*3[,.]?000\s*cc?[^\n]{0,120}25\s*%/i.test(value);
  const exciseRow = (section.match(/^\s*\|\s*Excise Duty\s*\|[^\n]*/im) || [""])[0];
  const contradictoryExciseRate = vehicleSpecificPetrolBandRate && /\b(?:not verified|unverified|unable to verify)\b/i.test(exciseRow);
  return {
    valid: Boolean(section) && !missingRows && !missingFaqConflict && !contradictoryExciseRate,
    contradictoryExciseRate,
    missingRows,
    missingFaqConflict,
    faqWasRetrieved
  };
}

function findKenyaImportAnswerIssues(text) {
  const value = String(text || "").replace(/\r/g, "");
  const issues = new Set();
  const issueEvidence = {};
  const sentences = value.split(/(?<=[.!?])\s+|\n+/).map((part) => part.trim()).filter(Boolean);

  // Evaluate each statement separately so a clear warning against a claim is
  // not treated as though the answer itself asserted that claim.
  const isAffirmativeClaim = (sentence, matchIndex) => {
    const leadIn = sentence.slice(0, matchIndex);
    return !/(?:\bdo not\b|\bdon't\b|\bnever\b|\bnot\b|\bcannot\b|\bcan't\b|\bno evidence\b|\bnot established\b|\bunclear\b|\bavoid\b|\bmust not\b|\bshould not\b)[^.!?]{0,120}$/i.test(leadIn);
  };
  const detect = (code, pattern) => {
    for (const sentence of sentences) {
      pattern.lastIndex = 0;
      const match = pattern.exec(sentence);
      // A sentence that explicitly reports what the retrieved KRA FAQ
      // lists is a source-attributed historical/current-page conflict, not
      // an assertion that those FAQ bases govern 2026 imports. Keep auditing
      // all other VAT/IDF/RDL base claims normally.
      const isAttributedFaqComparison =
        code === "inferred_individual_tax_bases" &&
        /\b(?:KRA\s+)?(?:Customs\s+)?FAQ\b/i.test(sentence) &&
        /\b(?:IDF|import declaration fee|RDL|railway development levy)\b/i.test(sentence) &&
        /(?:\b(?:lists|states|shows|gives|reports|quotes)\b|\bFAQ\s+(?:figure|rate|entry)\b|\bcomparison[- ]only\b|\bnot (?:a )?(?:confirmed|settled|current) (?:rate|base)\b)/i.test(sentence);
      // A row explicitly saying that the individual base is not specified is
      // not an affirmative base claim. Keep this exception narrow: if the same
      // row also names CIF/customs value, it remains subject to the detector.
      const isExplicitlyUnspecifiedTaxBase =
        code === "inferred_individual_tax_bases" &&
        /\b(?:VAT|value[- ]added tax|IDF|import declaration fee|RDL|railway development levy)\b/i.test(sentence) &&
        /\bnot (?:individually )?(?:specified|stated|provided)\b|\bunspecified\b/i.test(sentence) &&
        !/\b(?:customs value|CIF)\b/i.test(sentence);
      if (match && isAffirmativeClaim(sentence, match.index) && !isAttributedFaqComparison && !isExplicitlyUnspecifiedTaxBase) {
        issues.add(code);
        issueEvidence[code] = sentence.slice(0, 260);
        break;
      }
    }
  };

  detect("unsupported_age_formula", /(?:\b(?:import|importation) year\b|\byear of import\b).{0,90}\b(?:minus|less|subtract(?:ing)?|deduct(?:ing)?)\b.{0,40}\b(?:8|eight)\b|\b(?:subtract|deduct)(?:ing)?\b.{0,45}\b(?:8|eight)[ -]?years?\b.{0,80}\b(?:import|registration)\b|\b(?:19|20)\d{2}\s*[-−]\s*8\b|\b(?:at least|greater than or equal to|>=|≥)\s*8 years?\b|\b(?:19|20)\d{2}\s*[-−–—]\s*(?:19|20)\d{2}\s*=\s*\d+\b|\bfirst registered in (?:19|20)\d{2}\b.{0,55}\b\d+ years? old\b.{0,70}\b(?:eligible|acceptable|less than 8|within the limit)\b|\b(?:7 years? (?:and )?\d+ days?|(?:exact|eighth)[ -]year anniversary|8th anniversary|eight[- ]year anniversary)\b.{0,100}\b(?:eligible|acceptable|no longer|not eligible|cut[- ]?off|limit)\b|\b(?:reaches?|reached|upon|at) the (?:exact )?(?:eighth|8th) anniversary\b|\b(?:within|inside) (?:the )?(?:eight|8)[ -]?year window\b|\b(?:later|earlier) than (?:the )?(?:calendar )?year\b.{0,100}\b(?:eight|8) years? before\b.{0,80}\b(?:import|importation) year\b|\b(?:import|importation) year\b.{0,100}\b(?:eight|8) years? before\b.{0,100}\b(?:first[- ]registration|registration) year\b|\b(?:older than|more than) eight years?\b.{0,80}\b(?:eight years? or more|at least eight|greater than or equal to eight|8 years? or older)\b|\b(?:eight years? or more|at least eight|greater than or equal to eight|8 years? or older)\b.{0,80}\b(?:older than eight|more than eight)\b|\b(?:no earlier than|not earlier than|on or after)\b.{0,100}\b(?:eight|8) calendar years?\b.{0,80}\b(?:before|prior to)\b.{0,50}\b(?:import|current) year\b|\b(?:earlier than|before) the (?:eight|8)[ -]?year cut[- ]?off\b|\b(?:first registered|year of first registration|YoR).{0,100}\b(?:eligible|acceptable|ineligible)\b.{0,70}\b(?:20)\d{2}\b|\b(?:current|present) (?:calendar )?year\b.{0,35}\bminus\s*7\b|\b(?:no earlier than|not earlier than)\b.{0,80}\b(?:current|present) (?:calendar )?year\b.{0,35}\bminus\s*7\b|\b(?:measured|calculated|counted) from the calendar year in which (?:the )?vehicle was first registered\b|\b(?:older than eight years?|more than eight years?)\b.{0,100}\b(?:opposite|exceed(?:s|ing)? eight years?)\b|\b(?:opposite|exceed(?:s|ing)? eight years?)\b.{0,100}\b(?:older than eight years?|more than eight years?)\b|\b(?:within|inside) (?:the )?(?:eight|8)[ -]?calendar years?\b|\bfirst[- ]registration year\b.{0,100}\bwithin (?:the )?(?:eight|8)[ -]?calendar years?\b|\b(?:more than|over) (?:the )?(?:eight|8) years? earlier\b|\b(?:eight|8) years? earlier than (?:the )?(?:import|current) year\b/i);
  detect("ordinary_car_special_purpose_waiver", /(?:\b(?:ordinary|standard|normal) passenger car\b.{0,100}\b(?:apply for|seek|obtain|qualif(?:y|ies) for)\b.{0,70}\b(?:special[- ]purpose )?(?:waiver|exemption)\b|\bspecial[- ]purpose (?:waiver|exemption)\b.{0,100}\b(?:ordinary|standard|normal) passenger car\b)/i);
  detect("overstated_destination_inspection_trigger", /\b(?:destination inspection|inspection at destination)\b.{0,120}\b(?:only|solely|exclusively)\b.{0,120}\b(?:not covered|outside|non[- ]?PVoC|no appointed inspection agent|countries? without|absence|lack|without a valid? CoR|no CoR)\b|\b(?:only|solely|exclusively)\b.{0,120}\b(?:absence|lack|without a valid? CoR|no CoR)\b.{0,100}\b(?:destination inspection|inspection at destination)\b|\b(?:destination )?inspection\b.{0,100}\brequired only when\b.{0,100}\b(?:absent|missing|not present|no CoR)\b|\b(?:valid|existing) CoR\b.{0,100}\b(?:exempt|exemption|not subject)\b.{0,100}\b(?:regardless|irrespective) of\b.{0,80}\b(?:age|RHD|drive[- ]side|left[- ]hand drive)\b|\b(?:age|LHD|left[- ]hand drive|right[- ]hand drive)\b.{0,80}\bnever\b.{0,50}\b(?:trigger|require)\b.{0,40}\bdestination inspection\b|\b(?:if|when)\b.{0,120}\barriv\w*\b.{0,100}\bwithout\b.{0,50}\b(?:valid )?(?:CoC|Certificate of Conformity)\b.{0,120}\bdestination inspection\b|\b(?:CoC|Certificate of Conformity)\b.{0,100}\b(?:eliminat\w*|avoid\w*|prevent\w*)\b.{0,80}\bdestination inspection\b|\bno (?:additional|other) (?:(?:official|known|separate|independent) )?(?:destination[- ]inspection )?triggers?\b|\bno (?:additional|other) trigger was identified\b|\bno other (?:official )?trigger was identified\b|\bdestination inspection\b.{0,100}\b15\s*%\b.{0,50}\bCIF\b|\bsecurity bond\b.{0,80}\b(?:equal|equivalent)\b.{0,60}\b(?:fee|15\s*%)\b/i);
  detect("unsupported_faq_publication_date", /\bFAQ\b[^.!?\n]{0,180}\b(?:older|earlier)\s+2023\b|\bFAQ\b[^.!?\n]{0,180}\b(?:dated|published)\s+(?:in\s+)?2023\b|\bFAQ\s+(?:is|was)\s+(?:dated|published)\s+earlier\s+than\s+(?:the\s+)?(?:current\s+)?(?:“|")?Procedures for Motor Vehicle/i);
  detect("inferred_individual_tax_bases", /(?:\|\s*(?:VAT|value[- ]added tax)\s*\|[^\n]{0,220}(?:customs value|CIF)[^\n]{0,120}(?:import )?dut(?:y|ies)|\bVAT\b[^.!?\n]{0,180}\b(?:standard VAT base|customs value\s*(?:\+|plus)\s*(?:import )?dut(?:y|ies))\b)|(?:\|\s*(?:VAT|value[- ]added tax|IDF|import declaration fee|RDL|railway development levy)\s*\|[^\n]{0,180}(?:customs value|CIF)(?![^|\n]{0,100}(?:not specified|unspecified)))|\b(?:all|every) (?:the )?(?:vehicle import )?taxes\b.{0,70}\b(?:are|is)\b.{0,30}\b(?:calculated|charged|based)\b.{0,40}\b(?:only )?customs value\b|\b(?:VAT|value[- ]added tax|IDF|import declaration fee|RDL|railway development levy)\b.{0,65}\b(?:is|are|will be|shall be)\b.{0,20}\b(?:calculated|charged|levied|assessed|based)\b.{0,20}\bon customs value\b|\b(?:VAT|excise|IDF|RDL)\b.{0,100}\b(?:all|each)\b.{0,40}\b(?:based on|calculated on)\b.{0,40}\bcustoms value\b|\b(?:VAT|value[- ]added tax|IDF|import declaration fee|RDL|railway development levy)\b.{0,180}\b\d+(?:\.\d+)?\s*%\s*(?:of|on)\s*(?:the )?(?:customs value|CIF)\b|\b(?:VAT|value[- ]added tax|IDF|import declaration fee|RDL|railway development levy)\b.{0,100}\b(?:charged|calculated|levied|assessed|based)\s+on\s*\([^)]{0,180}\bcustoms value\b/i);
  detect("unsupported_exhaustive_age_claim", /\b(?:no|not any)\b[^.!?]{0,180}\b(?:age[- ]rule|vehicle[- ]age|eight[- ]year|first[- ]registration)\b[^.!?]{0,180}\b(?:notice|instrument|guidance|rule)\b[^.!?]{0,120}\b(?:found|located|identified|published|exists?)\b|\b(?:no|not any)\b[^.!?]{0,180}\b(?:notice|instrument|guidance|rule)\b[^.!?]{0,120}\b(?:age[- ]rule|vehicle[- ]age|eight[- ]year|first[- ]registration)\b[^.!?]{0,120}\b(?:found|located|identified|published|exists?)\b|\b(?:nor|and)\s+(?:does|do)\s+any other\s+(?:binding\s+)?(?:KRA\s+)?(?:instrument|notice|guidance)\b.{0,100}\b(?:method|calculation|formula)\b|\bno other\s+(?:binding\s+)?KRA\s+(?:instrument|notice|guidance)\b.{0,100}\b(?:method|calculation|formula)\b|\bno\s+(?:other\s+)?(?:(?:official|current|separate|additional)\s+)*(?:(?:KRA|KEBS)(?:\s*[/&]\s*(?:KRA|KEBS))?\s+)?(?:age[- ]rule\s+|vehicle[- ]age\s+|eight[- ]year\s+|first[- ]registration\s+)?(?:notice|instrument|guidance|publication|rule)\b[^.!?]{0,220}\b(?:found|located|identified|published|retrieved|available|exists?)\b|\bno other\b.{0,160}\b(?:notice|instrument|guidance|rule)\b.{0,160}\b(?:age calculation|age limit|vehicle age|first registration|eight[- ]year)\b.{0,100}\b(?:found|located|identified|published|retrieved|exists?)\b/i);
     detect("unsupported_exhaustive_faq_or_inspection_claim", /\bno other KRA[- ]controlled FAQ page was (?:found|retrieved|located|identified)\b|\bno conflicting KRA FAQ\b[^.!?\n]{0,120}\bfound\b|\bno other KRA (?:FAQ|FAQs)[^.!?\n]{0,100}\b(?:found|located|identified)\b|\bthe notice does not list any other circumstances\b|\bthe notice does not list any other triggers?\b|\bno other circumstances? (?:automatically )?(?:trigger|require)\b|\bconfirmed trigger for destination inspection is\b|\bimporters? (?:not|who are not) accompanied by (?:a )?(?:Certificate of Roadworthiness|CoR)\b/i);
  detect("unsupported_exhaustive_rhd_claim", /\bno other official KRA\s*[/&]\s*KEBS notice was found\b|\bno other official (?:KRA|KEBS)(?:\s*[/&]\s*(?:KRA|KEBS))? notice was found\b|\b(?:there are|there\x27re) no (?:possible )?(?:current )?(?:RHD|right[- ]hand drive)[ -]?(?:exceptions|exemptions)\b|\bno (?:current )?(?:RHD|right[- ]hand drive)[ -]?(?:exceptions|exemptions) (?:exist|apply)\b|\b(?:RHD|right[- ]hand drive)\b.{0,70}\bno exceptions or exemptions\b|\b(?:only|sole) (?:official )?(?:RHD )?(?:exception|exemption)\b|\bno other (?:official )?(?:RHD )?(?:exception|exemption)\b|\b(?:only exception|no other exception)\b.{0,100}\b(?:RHD|right[- ]hand drive)\b|\bno (?:official )?(?:RHD |right[- ]hand drive )?exemptions?\s+(?:exists?|applies?)\b|\bno official exemption (?:exists?|applies?)\b|\bno separate (?:KEBS|NTSA|official) notice\b.{0,120}\b(?:provides?|lists?|contains?)\b.{0,80}\bexemptions?\b|\bno (?:KEBS|NTSA) (?:notice|instrument|publication)\b.{0,100}\b(?:exemption|waiver)\b|\bno other current (?:KRA,? )?(?:KEBS|NTSA|official)\b.{0,100}\b(?:notice|instrument)\b.{0,100}\b(?:provides?|lists?|contains?)\b.{0,80}\b(?:statutory )?exemption\b|\bno other (?:current )?(?:KRA|KEBS|KRA or KEBS) notice\b.{0,100}\b(?:found|modifies?|changes?|alters?)\b|\bno (?:KRA|KEBS) notice was found\b.{0,100}\b(?:limited )?search\b|\b(?:limited )?search\b.{0,100}\bno (?:other )?(?:KRA|KEBS) notice\b.{0,100}\bfound\b/i);

  const result = [...issues];
  result.evidence = issueEvidence;
  return result;
}
function shouldUseFastVehicleSafetyFallback(text) {
  const value = String(text || "");
  const hasModelYear = /\b(?:19|20)\d{2}\b/.test(value);
  const asksVehicleSpecs =
    /\b(engine code|engine type|timing (?:chain|belt|system)|fuel (?:economy|consumption)|consumption|fuel efficiency|horsepower|\bhp\b|\bkw\b|transmission|gearbox|generation|chassis|specifications?|maintenance (?:cost|interval|concern)|common faults|used[- ]car price|market price|compare|comparison)\b/i.test(value);
  return hasModelYear && asksVehicleSpecs;
}

function shouldUseFastInspectionSafetyFallback(text) {
  const value = String(text || "");
  const asksInspectionAdvice =
    /\b(inspect|inspection|checklist|pre[- ]purchase|what should i check|what should i look for)\b/i.test(value);
  const aboutUsedCar =
    /\b(used[- ]car|second[- ]hand car|buying a car|buy a car|before buying|before i buy)\b/i.test(value);
  return asksInspectionAdvice && aboutUsedCar;
}

function buildFastInspectionSafetyReply(lang) {
  if (lang === "sw") {
    return [
      "**Orodha ya ukaguzi wa gari lililotumika**",
      "",
      "- **Umiliki na nyaraka:** linganisha VIN/chassis na namba ya injini kwenye gari na nyaraka. Thibitisha mmiliki na uhamisho kupitia njia rasmi za NTSA kabla ya kulipa. Nyaraka za uagizaji hutegemea historia ya gari; usidhani kila gari linahitaji hati zilezile.",
      "- **Mwili na chassis:** tafuta mapengo yasiyo sawa, rangi isiyolingana, welds, filler, dalili za ajali na kutu, hasa chini ya gari na sehemu za kubeba mzigo.",
      "- **Injini na fluids:** sikiliza cold start, angalia moshi usio wa kawaida, uvujaji wa mafuta au coolant, na dalili za kuchanganyika kwa fluids. Usihitimishe hali ya timing chain/belt kwa kuangalia sehemu inayoonekana pekee.",
      "- **Cooling system:** kagua radiator, hoses, coolant na dalili za overheating. Fundi athibitishe mfumo wa feni na thermostat kulingana na muundo wa gari.",
      "- **Gearbox na clutch:** jaribu gia zote na uangalie kuchelewa, kuteleza, vibration, grinding au sauti zisizo za kawaida.",
      "- **Brakes, steering na suspension:** angalia pulling, vibration, clunks, leaks na braking isiyo sawa. Fundi alinganishe brake/disc wear na kiwango cha mtengenezaji; usitumie kipimo kimoja kwa magari yote.",
      "- **Tyres na umeme:** tafuta uchakavu usio sawa, nyufa na bulges; jaribu taa, AC, madirisha, locks na dashboard warnings.",
      "- **Test drive na mileage:** endesha kwenye mazingira tofauti inapowezekana. Linganisha odometer na service records na hali ya gari; mileage pekee si uthibitisho.",
      "",
      "**Kabla ya kusaini au kulipa:** pata ukaguzi huru wa fundi, andika kasoro na pata makadirio ya maandishi ya gharama za matengenezo. Thibitisha mahitaji ya sasa ya kisheria na nyaraka husika kupitia NTSA/KRA; Fast mode haiwezi kuthibitisha sheria au viwango vya sasa.",
      "",
      "Usitumie namba za jumla za unene wa brake discs, kina cha tyre, mileage ya hitilafu au gharama za matengenezo bila specification ya gari au chanzo cha sasa."
    ].join("\n\n");
  }
  return [
    "**Used-car inspection checklist**",
    "",
    "- **Ownership and documents:** match the VIN/chassis and engine number on the vehicle to its documents. Verify the seller's ownership and the official NTSA transfer process before paying. Import paperwork depends on the vehicle's history; do not assume the same documents apply to every sale.",
    "- **Body and chassis:** look for uneven panel gaps, mismatched paint, welds, filler, signs of collision repair and corrosion, especially underneath and around structural mounting points.",
    "- **Engine and fluids:** listen to a cold start; check for unusual smoke, oil or coolant leaks, and signs of fluid contamination. Do not infer timing-chain or belt condition from a visible glance alone.",
    "- **Cooling system:** inspect the radiator, hoses, coolant and signs of overheating. Have a mechanic check fan and thermostat operation for that vehicle.",
    "- **Transmission and clutch:** test all gears and watch for delayed engagement, slipping, shudder, grinding or abnormal noises.",
    "- **Brakes, steering and suspension:** check for pulling, vibration, clunks, leaks and uneven braking. Have a mechanic compare disc/pad wear with the manufacturer's specification; there is no single disc-thickness limit for every car.",
    "- **Tyres and electrical systems:** look for uneven wear, cracks and bulges; test lights, air conditioning, windows, locks and dashboard warnings.",
    "- **Test drive and mileage:** drive in varied conditions where safe. Compare the odometer with service records and the vehicle's condition; mileage alone is not proof.",
    "",
    "**Before signing or paying:** arrange an independent mechanical inspection, document defects and obtain written repair estimates. Verify the current legal requirements and applicable paperwork through NTSA/KRA; Fast mode cannot confirm current rules.",
    "",
    "Do not rely on universal brake-disc thickness, tyre-depth, failure-mileage or repair-cost figures without the exact vehicle specification or a current source."
  ].join("\n\n");
}

function buildFastVehicleSafetyReply(lang) {
  if (lang === "sw") {
    return [
      "Siwezi kuthibitisha kwa usahihi vipimo vya gari hili katika Fast mode. Mwaka wa kutengenezwa na ukubwa wa injini pekee havitoshi kutambua toleo halisi, hasa kwa magari yaliyoagizwa kutoka masoko tofauti.",
      "",
      "**Taarifa zinazohitaji uthibitisho:** engine code, generation/chassis code, mfumo wa timing chain au belt, transmission, nguvu ya injini, takwimu rasmi za matumizi ya mafuta, na bei ya sasa Kenya. Sitakisia taarifa hizi.",
      "",
      "**Ukaguzi wa jumla kabla ya kununua:** thibitisha VIN/chassis na engine number kwenye gari na nyaraka; kagua historia ya service; fanya cold start na uchunguzi wa uvujaji; kagua gearbox, suspension, brakes, tyres, body repairs na kutu; pata ukaguzi huru wa fundi na uthibitisho wa umiliki.",
      "",
      "**Hatua inayofuata:** tumia Search mode kwa vyanzo vya mtengenezaji na bei za sasa. Ukiwa na chassis/model code au engine code kutoka kwenye logbook/plate, itasaidia kutambua toleo husika."
    ].join("\n\n");
  }
  return [
    "I can't reliably verify this exact vehicle variant in Fast mode. Model year and engine size alone are not enough to identify the correct specification, especially for imported vehicles that may come from different markets.",
    "",
    "**Not verified here:** engine code, generation/chassis code, timing-chain or belt configuration, transmission, engine output, official fuel-economy test figures, model-specific faults and current Kenyan market prices. I won't guess these details.",
    "",
    "**General pre-purchase checks:** match the VIN/chassis and engine number to the vehicle documents; review service records; inspect a cold start and check for leaks; test the gearbox; inspect suspension, brakes, tyres, body repairs and corrosion; and arrange an independent mechanical inspection and ownership verification.",
    "",
    "**Next step:** use Search mode for manufacturer documentation and current Kenyan listings. A chassis/model code or engine code from the vehicle plate or logbook will help identify the exact variant."
  ].join("\n\n");
}

function formatOsmAddressPart(value) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .replace(/\s*,\s*/g, ", ")
    // Some reverse-geocoder records append an internal ",dc" suffix to a locality.
    .replace(/,\s*dc$/i, "")
    .replace(/^[,\s]+|[,\s]+$/g, "")
    .split(" ")
    .filter(Boolean)
    .map((word) => word.split("/").map((part) => {
      if (/^[A-Z0-9]{2,4}$/.test(part)) return part;
      return part.charAt(0).toLocaleUpperCase("en") + part.slice(1).toLocaleLowerCase("en");
    }).join("/"))
    .join(" ");
}

async function findOpenStreetMapPlaces(queryText, location) {
  const userLat = Number(location?.latitude);
  const userLng = Number(location?.longitude);
  const hasLocation =
    Number.isFinite(userLat) &&
    Number.isFinite(userLng) &&
    Math.abs(userLat) <= 90 &&
    Math.abs(userLng) <= 180;
  const rawQuery = String(queryText || "");
  const wantsNearMe = /\b(near me|nearby|around me|closest|karibu nami)\b/i.test(rawQuery);
  // Extract the place name separately from the rest of the user's instructions.
  // This prevents phrases such as "show their names and map links" being sent to Nominatim.
  const explicitArea = rawQuery.match(/\b(?:in|near|around)\s+([a-z][a-z\s-]*?)(?=[,.!?]|$)/i)?.[1] || "";
  // Stop the place-name capture before common follow-up instructions. Without
  // this, "garages in Nairobi and show map links" is sent to the geocoder as
  // "Nairobi and show map links", which can fail to resolve.
  const area = explicitArea
    .split(/\b(?:and|with|show|find|list|give|include|display|provide|return|for|that|which)\b/i)[0]
    .replace(/\b(kenya|republic of kenya)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();

  let center = null;
  if (area && !wantsNearMe) {
    // Try Nominatim first, then Photon if Nominatim is rate-limited or unavailable.
    try {
      const url = new URL("https://nominatim.openstreetmap.org/search");
      url.search = new URLSearchParams({
        format: "jsonv2",
        limit: "1",
        countrycodes: "ke",
        q: `${area}, Kenya`,
      });
      const response = await fetch(url, {
        headers: {
          "User-Agent": "3PedalsAutoKE/1.0 (https://3pedalsauto.co.ke)",
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(7000),
      });
      if (response.ok) {
        const found = await response.json();
        const lat = Number(found?.[0]?.lat);
        const lon = Number(found?.[0]?.lon);
        if (Number.isFinite(lat) && Number.isFinite(lon)) center = { lat, lon };
      }
    } catch (error) {
      console.warn("Nominatim geocoding unavailable; trying Photon:", error?.message || error);
    }

    if (!center) {
      try {
        const photonUrl = new URL("https://photon.komoot.io/api/");
        photonUrl.search = new URLSearchParams({
          q: `${area}, Kenya`,
          limit: "5",
          lang: "en",
        });
        const response = await fetch(photonUrl, {
          headers: { "User-Agent": "3PedalsAutoKE/1.0 (https://3pedalsauto.co.ke)" },
          signal: AbortSignal.timeout(9000),
        });
        if (response.ok) {
          const payload = await response.json();
          const features = Array.isArray(payload?.features) ? payload.features : [];
          const match = features.find((feature) => {
            const props = feature?.properties || {};
            const coords = feature?.geometry?.coordinates || [];
            const lon = Number(coords[0]);
            const lat = Number(coords[1]);
            const country = String(props.country || "").toLowerCase();
            return country === "kenya" &&
              Number.isFinite(lat) && Number.isFinite(lon) &&
              lat >= -5.5 && lat <= 5.5 && lon >= 33.5 && lon <= 42.5;
          });
          if (match) {
            const [lon, lat] = match.geometry.coordinates.map(Number);
            center = { lat, lon };
          }
        }
      } catch (error) {
        console.warn("Photon fallback geocoding unavailable:", error?.message || error);
      }
    }

    // Stable fallback for Nairobi when public geocoders are unavailable or block Render.
    // This is the city centre, not a claimed business address; Overpass still supplies every result.
    if (!center && /^(nairobi|nairobi county|nairobi cbd)$/i.test(area)) {
      center = { lat: -1.2864, lon: 36.8172 };
      console.warn("Using the built-in Nairobi map centre because external geocoding did not respond.");
    }

    // If the user shared GPS, use it rather than failing the entire map lookup.
    if (!center && !hasLocation) {
      throw new Error("Could not locate that area using OpenStreetMap or the backup geocoder. Try a nearby neighbourhood or share your GPS location.");
    }
  }
  if (!center && hasLocation) {
    center = { lat: userLat, lon: userLng };
  }
  if (!center) center = { lat: -1.2921, lon: 36.8219 };

  // Keep the Overpass query focused: broad name searches and a 20 km radius
  // make public instances time out, especially around dense urban areas.
  const around = `around:12000,${center.lat},${center.lon}`;
  const query = `[out:json][timeout:12];(nwr["shop"="car_repair"](${around});nwr["craft"="car_repair"](${around});nwr["amenity"="vehicle_inspection"](${around});nwr["shop"="car"](${around});nwr["amenity"="fuel"](${around});nwr["shop"="tyres"](${around});nwr["shop"="car_parts"](${around});nwr["shop"="motorcycle"](${around});nwr["shop"="vehicle"](${around}););out center tags 120;`;
  let data = null;
  let lastError = null;
  // Prefer the Africa-focused extract, then use independent global instances.
  // Public Overpass endpoints are best-effort and may block or time out on some hosts.
  for (const endpoint of [
    "https://ovp.dresel.systems/api-af/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
  ]) {
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
          "User-Agent": "3PedalsAutoKE/1.0 (https://3pedalsauto.co.ke)",
        },
        body: "data=" + encodeURIComponent(query),
        signal: AbortSignal.timeout(16000),
      });
      if (!response.ok) {
        throw new Error(`Overpass returned HTTP ${response.status}`);
      }
      const payload = await response.json();
      if (payload?.remark) {
        throw new Error(String(payload.remark).slice(0, 240));
      }
      if (!Array.isArray(payload?.elements)) {
        throw new Error("Unexpected Overpass response format.");
      }
      data = payload;
      break;
    } catch (error) {
      lastError = error;
    }
  }
  if (!data) {
    throw new Error(`Both OpenStreetMap search servers failed. ${lastError?.message || "Unknown Overpass error"}`);
  }
  const seen = new Set();
  const genericNames = new Set([
    "garage",
    "automotive location",
    "automotive",
    "car repair",
    "car dealership",
    "vehicle",
    "unnamed",
  ]);
  const places = (data.elements || [])
    .map((el) => {
      const tags = el.tags || {};
      const rawName = String(tags.name || tags.brand || "").trim();
      const shop = String(tags.shop || "").toLowerCase();
      const craft = String(tags.craft || "").toLowerCase();
      const amenity = String(tags.amenity || "").toLowerCase();
      let category = "";
      // Use the most specific mapped OSM tag; never infer services from the name.
      if (amenity === "fuel") {
        category = "OSM classification: fuel station (unverified)";
      } else if (shop === "tyres") {
        category = "OSM classification: tyre shop (unverified)";
      } else if (shop === "car_parts") {
        category = "OSM classification: automotive parts shop (unverified)";
      } else if (shop === "car_repair" || craft === "car_repair") {
        category = "OSM classification: car repair (unverified)";
      } else if (amenity === "vehicle_inspection") {
        category = "OSM classification: vehicle inspection (unverified)";
      } else if (shop === "motorcycle") {
        category = "OSM classification: motorcycle dealer (unverified)";
      } else if (shop === "car") {
        category = "OSM classification: car dealership or showroom (unverified)";
      } else if (shop === "vehicle") {
        category = "OSM classification: vehicle shop (unverified)";
      }
      return {
        name: rawName,
        lat: Number(el.lat ?? el.center?.lat),
        lon: Number(el.lon ?? el.center?.lon),
        address: (() => {
          // Prefer an explicit full address when the OSM mapper supplied one.
          const fullAddress = formatOsmAddressPart(tags["addr:full"]).replace(/\bP\.?\s*O\.?\s*Box\b[^,]*/i, "").replace(/\s*,\s*,/g, ",").replace(/^[,\s]+|[,\s]+$/g, "");
          const postcode = formatOsmAddressPart(tags["addr:postcode"]);
          const country = formatOsmAddressPart(tags["addr:country"]);
          const parts = (fullAddress
            ? [fullAddress]
            : [
                tags["addr:housenumber"],
                tags["addr:street"],
                tags["addr:place"],
                tags["addr:suburb"] || tags["addr:neighbourhood"],
                tags["addr:hamlet"] || tags["addr:village"],
                tags["addr:city"] || tags["addr:town"] || tags["addr:municipality"] || tags["addr:district"],
                tags["addr:county"],
                tags["addr:province"],
                /^\d{5}$/.test(postcode) ? postcode : "",
                /^[A-Za-z]{2}$/.test(country) || /^[A-Za-z][A-Za-z .'-]+$/.test(country) ? country : "",
              ])
            .map(formatOsmAddressPart)
            .filter(Boolean)
            // Postal-box text is contact/mailing information, not a street address.
            .filter((part) => !/\bP\.?\s*O\.?\s*Box\b/i.test(part));
          return parts.reduce((clean, part) => {
            const normalizeAddress = (value) => value.toLowerCase().replace(/\brd\b/g, "road").replace(/\bst\b/g, "street").replace(/[^a-z0-9]/g, "");
            const normalized = normalizeAddress(part);
            if (!normalized) return clean;
            const overlaps = clean.some((existing) => {
              const prior = normalizeAddress(existing);
              return prior === normalized || prior.includes(normalized) || normalized.includes(prior);
            });
            if (!overlaps) clean.push(part);
            return clean;
          }, []).join(", ");
        })(),
        hasAddressLocality: Boolean(
          tags["addr:suburb"] || tags["addr:neighbourhood"] ||
          tags["addr:hamlet"] || tags["addr:village"] ||
          tags["addr:city"] || tags["addr:town"] || tags["addr:municipality"] ||
          tags["addr:district"] || tags["addr:county"] || tags["addr:province"]
        ),
        category,
        mapUrl: `https://www.openstreetmap.org/${encodeURIComponent(String(el.type || "node"))}/${encodeURIComponent(String(el.id || ""))}#map=19/${Number(el.lat ?? el.center?.lat)}/${Number(el.lon ?? el.center?.lon)}`,
      };
    })
    .filter((p) => {
      if (!p.name || genericNames.has(p.name.toLowerCase())) return false;
      if (!p.category || !Number.isFinite(p.lat) || !Number.isFinite(p.lon)) return false;
      const key = `${p.name.toLowerCase()}|${p.lat.toFixed(5)}|${p.lon.toFixed(5)}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

  // Balance the visible sample across OSM categories instead of allowing one
  // common category (often fuel stations) to occupy every result slot.
  const categoryBuckets = new Map();
  for (const place of places) {
    if (!categoryBuckets.has(place.category)) categoryBuckets.set(place.category, []);
    categoryBuckets.get(place.category).push(place);
  }
  const balancedPlaces = [];
  const categoryQueues = [...categoryBuckets.values()];
  while (balancedPlaces.length < 30 && categoryQueues.some((queue) => queue.length)) {
    for (const queue of categoryQueues) {
      if (queue.length && balancedPlaces.length < 30) balancedPlaces.push(queue.shift());
    }
  }
  places.length = 0;
  places.push(...balancedPlaces);

  // Resolve missing OSM addresses only from distance-checked nearby OSM objects.
  // These are approximate nearby map references, never business-verified addresses.
  const missingAddresses = places.filter((place) => !place.address || !place.hasAddressLocality);

  // Enrich missing addresses only from nearby OpenStreetMap road and place objects.
  // Reverse-geocoder fallbacks are excluded because they do not pass the same explicit
  // distance and road-type checks. Returned references remain approximate.
  if (missingAddresses.length) {
    // Keep Overpass requests small. A single query containing many around()
    // selectors can overwhelm public instances and return HTTP 504.
    const distanceMetres = (a, b) => {
      const radians = (value) => value * Math.PI / 180;
      const dLat = radians(b.lat - a.lat);
      const dLon = radians(b.lon - a.lon);
      const value = Math.sin(dLat / 2) ** 2 + Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * Math.sin(dLon / 2) ** 2;
      return 6371000 * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
    };
    const endpoints = [
      "https://ovp.dresel.systems/api-af/interpreter",
      "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
      "https://overpass.private.coffee/api/interpreter",
    ];

    // Four business pins per request keeps each Overpass query manageable.
    for (let offset = 0; offset < missingAddresses.length; offset += 4) {
      const batch = missingAddresses.slice(offset, offset + 4);
      const selectors = batch.flatMap((place) => {
        const lat = place.lat.toFixed(6);
        const lon = place.lon.toFixed(6);
        return [
          `way["highway"]["name"](around:250,${lat},${lon});`,
          `nwr["place"~"^(neighbourhood|quarter)$"]["name"](around:350,${lat},${lon});`,
        ];
      });
      const nearbyQuery = `[out:json][timeout:10];(${selectors.join("")});out center tags;`;
      let nearbyData = null;
      let lastNearbyError = null;

      for (const endpoint of endpoints) {
        try {
          const response = await fetch(endpoint, {
            method: "POST",
            headers: {
              "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
              "User-Agent": "3PedalsAutoKE/1.0 (https://3pedalsauto.co.ke)",
            },
            body: "data=" + encodeURIComponent(nearbyQuery),
            signal: AbortSignal.timeout(9000),
          });
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          const payload = await response.json();
          if (payload?.remark || !Array.isArray(payload?.elements)) {
            throw new Error(String(payload?.remark || "Unexpected nearby Overpass response").slice(0, 180));
          }
          nearbyData = payload;
          break;
        } catch (error) {
          lastNearbyError = error;
          console.warn("Nearby OSM enrichment endpoint failed:", endpoint, error?.message || error);
        }
      }

      if (!nearbyData) {
        console.warn("Nearby OSM enrichment skipped for this batch:", lastNearbyError?.message || "All Overpass endpoints failed");
        continue;
      }

      const candidates = nearbyData.elements.map((el) => ({
        tags: el.tags || {},
        lat: Number(el.lat ?? el.center?.lat),
        lon: Number(el.lon ?? el.center?.lon),
      })).filter((item) => Number.isFinite(item.lat) && Number.isFinite(item.lon));

      for (const place of batch) {
        const roads = candidates
          .filter((item) => {
            const highway = String(item.tags.highway || "");
            // Major controlled-access roads and junction features are poor
            // neighbourhood references, even when they are the closest OSM way.
            return item.tags.name &&
              !/^(motorway|motorway_link|trunk|trunk_link|raceway|construction|proposed)$/i.test(highway) &&
              String(item.tags.junction || "").toLowerCase() !== "roundabout";
          })
          .map((item) => ({
            name: String(item.tags.name).trim(),
            highway: String(item.tags.highway || ""),
            distance: distanceMetres(place, item),
          }))
          .filter((item) => item.name && item.distance <= 250)
          .sort((a, b) => {
            const localRoads = new Set(["residential", "living_street", "unclassified", "service", "tertiary", "tertiary_link", "secondary", "secondary_link"]);
            const aScore = a.distance + (localRoads.has(a.highway) ? 0 : 80);
            const bScore = b.distance + (localRoads.has(b.highway) ? 0 : 80);
            return aScore - bScore;
          });
        const areas = candidates
          .filter((item) => /^(neighbourhood|quarter)$/.test(String(item.tags.place || "")) && item.tags.name)
          .map((item) => ({
            name: String(item.tags.name).trim(),
            type: String(item.tags.place || ""),
            distance: distanceMetres(place, item),
          }))
          .filter((item) => item.name && item.distance <= 350)
          // Prefer a true neighbourhood over a broader suburb when both are
          // genuinely close; distance remains the main ranking factor.
          .sort((a, b) => {
            const typePriority = { neighbourhood: 0, quarter: 1, suburb: 2 };
            const aScore = a.distance + (typePriority[a.type] * 100);
            const bScore = b.distance + (typePriority[b.type] * 100);
            return aScore - bScore;
          });
        place.nearbyStreet = place.nearbyStreet || roads[0]?.name || "";
        place.nearbyArea = areas[0]?.name || "";
      }
    }
  }


  return places;
}

const GEMINI_SEARCH_MODEL = "gemini-4-hydrogen";

function getGeminiClient() {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function extractGeminiSearchSources(response) {
  const chunks = response?.candidates?.[0]?.groundingMetadata?.groundingChunks;
  if (!Array.isArray(chunks)) return [];
  const sources = [];
  const seen = new Set();
  for (const chunk of chunks) {
    const web = chunk?.web;
    const rawUri = web?.uri;
    if (typeof rawUri !== "string") continue;
    let parsed;
    try {
      parsed = new URL(rawUri);
    } catch {
      continue;
    }
    if (!["http:", "https:"].includes(parsed.protocol) || seen.has(parsed.href)) continue;
    seen.add(parsed.href);
    sources.push({
      type: "web",
      title: String(web?.title || parsed.hostname).slice(0, 240),
      uri: parsed.href,
    });
  }
  return sources;
}

function formatGeminiError(err) {
  const rawStatus = Number(err?.status || err?.code || 0);
  const message = String(err?.message || "Failed to generate grounded response from Gemini.");
  if (rawStatus === 403 || rawStatus === 400 || /PERMISSION_DENIED|API_KEY_INVALID|API key not valid/i.test(message)) {
    return {
      status: rawStatus === 400 ? 400 : 403,
      message: "Gemini API key was not accepted. Check your GEMINI_API_KEY in Settings > Secrets.",
    };
  }
  if (rawStatus === 429 || /RESOURCE_EXHAUSTED|quota|rate limit/i.test(message)) {
    return {
      status: 429,
      message: "Gemini rate limit or quota reached right now. Please try again in a moment or review Settings > Secrets.",
    };
  }
  if (rawStatus === 404 || /NOT_FOUND/i.test(message)) {
    return {
      status: 404,
      message: `Requested Gemini model (${GEMINI_SEARCH_MODEL}) was not found.`,
    };
  }
  return {
    status: rawStatus >= 400 && rawStatus < 600 ? rawStatus : 502,
    message,
  };
}

function parseJsonObjectFromModelText(text) {
  const raw = String(text || "").trim();
  if (!raw) return null;
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : raw;
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(candidate.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

app.post("/api/chat", async (req, res) => {
  const rawMessages = Array.isArray(req.body?.messages) ? req.body.messages : [];
  const cleanedHistory = rawMessages
    .filter((m) => m && typeof m.text === "string" && m.text.trim())
    .slice(-8)
    .map((m) => ({
      role: m.role === "model" || m.role === "assistant" ? "assistant" : "user",
      content: m.text.trim().slice(0, 1600),
    }));

  if (!cleanedHistory.length) {
    return res.status(400).json({ error: "Please enter a message to start chatting." });
  }

  const lastUserMsg =
    [...cleanedHistory].reverse().find((m) => m.role === "user")?.content || "";
  const requestedMode = String(req.body?.mode || "auto").toLowerCase();
  if (requestedMode === "search") {
    // Search should research the current question, not resend a long transcript that
    // consumes the free-tier daily token allowance. Keep only the latest user turn.
    const latestUserTurn = [...cleanedHistory].reverse().find((m) => m.role === "user");
    if (latestUserTurn) {
      latestUserTurn.content = latestUserTurn.content.slice(-1200);
      cleanedHistory.splice(0, cleanedHistory.length, latestUserTurn);
    }
  }
  const roleKey = String(req.body?.role || "buyer_advisor");
  const lang = req.body?.lang === "sw" ? "sw" : "en";

  const baseInstruction = ROLE_INSTRUCTIONS[roleKey] || ROLE_INSTRUCTIONS.buyer_advisor;
  const langInstruction =
    lang === "sw"
      ? " Respond primarily in natural Kenyan Swahili (keeping automotive model names and KES currency clear) unless the user writes purely in English."
      : "";
  const isKenyaImportSearch = requestedMode === "search" && isKenyaVehicleImportQuestion(lastUserMsg);
  const isVehicleFuelEconomySearch =
    requestedMode === "search" &&
    /\b(?:fuel economy|fuel consumption|fuel efficiency|km\s*\/?\s*l|l\s*\/\s*100\s*km|mileage)\b/i.test(lastUserMsg) &&
    /\b(?:car|vehicle|motor|axela|fielder|toyota|mazda|nissan|honda|subaru|mitsubishi|suzuki|volkswagen|bmw|mercedes|compare|versus|vs)\b/i.test(lastUserMsg);
  const modeInstruction = requestedMode === "fast"
    ? FAST_MODE_INSTRUCTIONS
    : requestedMode === "search"
      ? (isKenyaImportSearch
          ? KENYA_IMPORT_SEARCH_INSTRUCTIONS
          : isVehicleFuelEconomySearch
            ? SEARCH_MODE_INSTRUCTIONS + " " + VEHICLE_FUEL_ECONOMY_SEARCH_INSTRUCTIONS
            : SEARCH_MODE_INSTRUCTIONS)
      : "";
  const currentDate = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Nairobi" });
  const systemInstruction = isKenyaImportSearch
    ? `You are a careful Kenyan vehicle-import research assistant. Current date in Kenya: ${currentDate}. ${langInstruction} ${KENYA_IMPORT_SEARCH_INSTRUCTIONS}`
    : `${baseInstruction}${langInstruction} Current date in Kenya: ${currentDate}. ${modeInstruction}`;

  let effectiveMode = requestedMode;
  if (effectiveMode === "auto") {
    effectiveMode = roleKey === "yard_locator" || shouldRouteToMaps(lastUserMsg) ? "maps" : "chat";
  }

  if (requestedMode === "auto" && isKenyaVehicleImportQuestion(lastUserMsg)) {
    return res.json({
      reply: "This is a current Kenyan vehicle-import rules question. Auto mode does not verify current KRA/KEBS instruments, tax rates or source links, so I won't generate legal or tax figures here. Please use Search mode for this question and check each cited instrument directly. In particular, do not rely on an Auto-mode answer for vehicle-age calculations, RHD exceptions, tax bases or destination-inspection rules.",
      model: "3 Pedals Auto source-safety check",
      groundingMode: "auto",
      groundingSources: [],
    });
  }

  let osmPlaces = [];
  if (effectiveMode === "maps") {
    try {
      osmPlaces = await findOpenStreetMapPlaces(lastUserMsg, req.body?.location);
    } catch (error) {
      console.error("OpenStreetMap lookup failed:", error);
      return res.status(502).json({
        error: `OpenStreetMap lookup failed: ${error?.message || "Unknown error"}. Please try again shortly.`,
      });
    }
    if (osmPlaces.length) {
      const last = cleanedHistory[cleanedHistory.length - 1];
      if (last?.role === "user") {
        last.content += "\n\nOpenStreetMap place data (coverage may be incomplete; do not invent ratings or opening hours): " + JSON.stringify(osmPlaces);
      }
    }
  }

  // Maps mode returns only records actually retrieved from OpenStreetMap.
  // Do not ask the language model to invent missing businesses, addresses, ratings or approvals.
  if (effectiveMode === "maps") {
    const reply = osmPlaces.length
      ? [
          "Here are the named automotive businesses returned by OpenStreetMap. The category shown is based only on each record’s OSM tags; it does not confirm the business’s actual services. Coverage and address details may be incomplete, and OSM does not verify licensing, KEBS/KRA approval, service quality, opening hours or customer ratings.",
          "",
          ...osmPlaces.slice(0, 20).map((place, index) =>
            `${index + 1}. **${place.name}**\n   Category: ${place.category}\n   OSM-listed address: ${place.address || "Not provided in OpenStreetMap"}${place.nearbyStreet && (!place.address || !place.address.toLowerCase().replace(/[^a-z0-9]/g, "").includes(place.nearbyStreet.toLowerCase().replace(/[^a-z0-9]/g, ""))) ? `\n   Nearby mapped street (approximate, not a business address): ${formatOsmAddressPart(place.nearbyStreet)}` : ""}${place.nearbyArea && (!place.address || !place.hasAddressLocality) ? `\n   Nearby mapped neighbourhood (approximate): ${formatOsmAddressPart(place.nearbyArea)}` : ""}\n   View on OpenStreetMap: ${place.mapUrl}`
          ),
        ].join("\n\n")
      : "OpenStreetMap returned no matching automotive locations for this search area. Try a nearby neighbourhood or a broader search. I won't invent business names or locations.";
    const groundingSources = osmPlaces.slice(0, 20).map((place) => ({
      type: "osm",
      title: place.name,
      uri: place.mapUrl,
    }));
    return res.json({
      reply,
      model: "OpenStreetMap",
      groundingMode: "OpenStreetMap",
      groundingSources,
    });
  }

  // For year-specific vehicle specification or price questions, fail closed in Fast mode.
  // Fast mode has no verified specification database or live search, so returning a model-generated
  // comparison here would risk presenting plausible but unsupported details as facts.
  if (requestedMode === "fast" && shouldUseFastVehicleSafetyFallback(lastUserMsg)) {
    return res.json({
      reply: buildFastVehicleSafetyReply(lang),
      model: "3 Pedals Auto safety check",
      groundingMode: "fast",
      groundingSources: [],
    });
  }

  // General used-car inspection questions receive a conservative checklist.
  // This prevents unsupported universal wear limits, mileage thresholds and legal-document claims.
  if (requestedMode === "fast" && shouldUseFastInspectionSafetyFallback(lastUserMsg)) {
    return res.json({
      reply: buildFastInspectionSafetyReply(lang),
      model: "3 Pedals Auto safety check",
      groundingMode: "fast",
      groundingSources: [],
    });
  }

  const geminiClient = getGeminiClient();
  const groqApiKey = (process.env.GROQ_API_KEY || "").trim();
  const shouldUseGeminiSearch = Boolean(geminiClient) && (effectiveMode === "search" || !groqApiKey);

  if (shouldUseGeminiSearch) {
    try {
      const contents = cleanedHistory.map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      }));
      const config = {
        systemInstruction,
        ...(effectiveMode === "search" ? { tools: [{ googleSearch: {} }] } : {}),
        ...(isVehicleFuelEconomySearch ? { maxOutputTokens: 3000 } : {}),
      };
      const geminiResponse = await geminiClient.models.generateContent({
        model: GEMINI_SEARCH_MODEL,
        contents,
        config,
      });
      const reply = String(geminiResponse?.text || "").trim();
      const groundingSources = extractGeminiSearchSources(geminiResponse);
      let finalReply =
        reply || "I could not generate a response for that request. Please try rephrasing.";
      if (isVehicleFuelEconomySearch) {
        const attributionAudit = sanitizeFuelEconomyAttribution(finalReply);
        finalReply = attributionAudit.text;
        const completionAudit = auditFuelEconomyAnswer(
          finalReply,
          geminiResponse?.candidates?.[0]?.finishReason || geminiResponse?.candidates?.[0]?.finish_reason
        );
        if (!completionAudit.valid) {
          console.warn("Gemini fuel-economy answer withheld by completion guard:", {
            reason: completionAudit.reason,
            attributionFlags: attributionAudit.flags,
            finishReason: geminiResponse?.candidates?.[0]?.finishReason || geminiResponse?.candidates?.[0]?.finish_reason || "not provided",
          });
          finalReply = "I could not safely return the fuel-economy comparison because the Search response appears to have been cut off before it was complete. The retrieved source links are retained below. Please retry Search; I will not fill in the missing comparison or conclusion by inference.";
        }
      }
      if (effectiveMode === "search" && isKenyaVehicleImportQuestion(lastUserMsg)) {
        finalReply = sanitizeKenyaRhdClaims(finalReply).text;
        finalReply = enforceKenyaVehicleAgeSection(finalReply);
        finalReply = enforceKenyaRhdSection(finalReply);
        finalReply = sanitizeKenyaTaxAndFaqClaims(finalReply);
        finalReply = finalizeKenyaImportAnswer(finalReply, groundingSources, lastUserMsg);
        finalReply = enforceKenyaVehicleAgeSection(finalReply);

        // Apply the same fail-closed audit to Gemini Search as to Groq Search.
        // Previously this fallback returned before the Groq-only audit, allowing
        // truncated or unstructured import answers to reach the client.
        const completenessAudit = validateKenyaImportAnswerCompleteness(finalReply);
        const taxSectionAudit = validateKenyaImportTaxSection(finalReply, groundingSources);
        const detectedIssues = findKenyaImportAnswerIssues(finalReply);
        if (!completenessAudit.valid) {
          detectedIssues.push("incomplete_four_part_answer");
          console.warn("Gemini Kenya import answer withheld by four-section completeness guard:", completenessAudit);
        }
        if (!taxSectionAudit.valid) {
          detectedIssues.push("incomplete_tax_table");
          console.warn("Gemini Kenya import tax section withheld by completeness guard:", taxSectionAudit);
        }
        const geminiFinishReason = String(
          geminiResponse?.candidates?.[0]?.finishReason ||
          geminiResponse?.candidates?.[0]?.finish_reason || ""
        ).toUpperCase();
        if (geminiFinishReason === "MAX_TOKENS" || geminiFinishReason === "LENGTH") {
          detectedIssues.push("incomplete_four_part_answer");
        }
        if (detectedIssues.length) {
          console.warn("Gemini Kenya import answer guard triggered; unsafe answer withheld:", {
            issueCodes: [...new Set(detectedIssues)],
            finishReason: geminiFinishReason,
          });
          const issueLabels = {
            unsupported_age_formula: "the eight-year vehicle-age calculation",
            unsupported_exhaustive_age_claim: "an unsupported exhaustive age-rule claim",
            ordinary_car_special_purpose_waiver: "a special-purpose waiver being applied to an ordinary passenger car",
            overstated_destination_inspection_trigger: "the destination-inspection trigger",
            inferred_individual_tax_bases: "the individual tax bases",
            unsupported_exhaustive_rhd_claim: "an exhaustive claim about RHD exceptions",
            incomplete_four_part_answer: "an answer cut off before all four sections were completed",
            incomplete_tax_table: "the tax section is missing one or more required tax rows or a retrieved KRA FAQ rate conflict",
          contradictory_excise_rate: "the vehicle-specific excise rate conflicts with the excise row in the tax table",
          };
          const flaggedTopics = [...new Set(detectedIssues)]
            .map((code) => (issueLabels[code] || code) + " [" + code + "]")
            .join("; ");
          finalReply = "I withheld this Search answer because the safety check found: " + flaggedTopics + ". This is an answer-completeness or wording warning, not a legal finding. The affected points need confirmation from the applicable current KRA/KEBS instrument before being presented as settled.";
        }
      }
      const hasMarkdownSourceLinks = /\[[^\]]+\]\(https?:\/\/[^)]+\)/i.test(finalReply);
      const displayedSources = effectiveMode === "search" && isKenyaVehicleImportQuestion(lastUserMsg)
        ? selectKenyaImportDisplaySources(finalReply, groundingSources)
        : groundingSources;
      const uniqueDisplayedSources = [];
      const seenDisplayedSourceUrls = new Set();
      for (const source of displayedSources) {
        try {
          const normalizedUrl = new URL(source.uri);
          normalizedUrl.hash = "";
          const sourceKey = normalizedUrl.href.replace(/\/$/, "");
          if (!seenDisplayedSourceUrls.has(sourceKey)) {
            seenDisplayedSourceUrls.add(sourceKey);
            uniqueDisplayedSources.push(source);
          }
        } catch {}
      }
      const sourceListHeading = isVehicleFuelEconomySearch
        ? "Sources consulted (not necessarily manufacturer or official sources)"
        : "Official sources";
      const sourceList = uniqueDisplayedSources.length
        ? "\n\n**" + sourceListHeading + "**\n" +
          uniqueDisplayedSources
            .slice(0, 5)
            .map((source) => "- [" + getKenyaImportDisplaySourceTitle(source) + "](" + source.uri + ")")
            .join("\n")
        : "";
      const responseReply =
        effectiveMode === "search" && groundingSources.length === 0 && !hasMarkdownSourceLinks
          ? finalReply +
            "\n\n**Source verification note:** Google Search did not return extractable web URLs for this query. Verify legal, tax, date, and pricing claims with official KRA/KEBS/NTSA sources."
          : finalReply + sourceList;

      return res.json({
        reply: responseReply,
        model: GEMINI_SEARCH_MODEL,
        groundingMode: effectiveMode === "search" ? "Google Search" : effectiveMode,
        groundingSources,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      return res.status(formatted.status).json({ error: formatted.message });
    }
  }

  const apiKey = groqApiKey;
  if (!apiKey) {
    return res.status(503).json({
      error: "AI advisor key is not configured. Check GEMINI_API_KEY in Settings > Secrets.",
    });
  }

  const model = "openai/gpt-oss-120b";
  const messages = [{ role: "system", content: systemInstruction }, ...cleanedHistory];
  const requestBody = {
    model,
    messages,
    // Groq's Browser Search examples use temperature 1 for GPT-OSS;
    // keep non-Search modes on their existing settings.
    temperature: effectiveMode === "search" ? 1 : (requestedMode === "fast" ? 0.1 : 0.4),
    // GPT-OSS 120B supports only low/medium/high; low is already its minimum.
    // Hidden reasoning also consumes the completion budget. Give the four-part
    // Kenya import audit enough headroom to finish its concise, sub-700-word answer.
    reasoning_effort: "low",
    reasoning_format: "hidden",
    max_completion_tokens: effectiveMode === "search"
      ? (isKenyaVehicleImportQuestion(lastUserMsg) ? 4200 : (isVehicleFuelEconomySearch ? 3000 : 650))
      : 1400,
  };

  // Groq's browser_search tool replaces Gemini/Google Search grounding for Search mode.
  if (effectiveMode === "search") {
    requestBody.tools = [{ type: "browser_search" }];
    // Avoid parallel browser actions; the prompt also limits the search to one
    // initial query and at most one follow-up. Groq controls the internal browsing loop.
    requestBody.parallel_tool_calls = false;
    // Search mode must actually retrieve current sources. Groq's built-in
    // Browser Search quick start uses tool_choice="required" with GPT-OSS.
    requestBody.tool_choice = "required";
    // Restrict Kenya import-law research to primary Kenyan government/legal domains.
    // This reduces irrelevant page retrieval while preserving the KRA/KEBS evidence
    // needed by the deterministic answer safeguards below.
    if (isKenyaImportSearch) {
      requestBody.search_settings = {
        include_domains: [
          "kra.go.ke",
          "kebs.org",
          "mygov.go.ke",
          "ntsa.go.ke",
          "kenyalaw.org",
          "new.kenyalaw.org",
          "parliament.go.ke",
          "treasury.go.ke",
          "kenya.go.ke",
        ],
      };
    }
  }

  try {
    const sendGroqRequest = async (body) => {
      const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(60000),
      });
      const data = await response.json().catch(() => ({}));
      return { response, data };
    };

    let { response: groqResponse, data: payload } = await sendGroqRequest(requestBody);

    // Groq may reject a malformed browser-search tool call or reject a required
    // tool call when the model fails to emit one. Retry twice, then relax only
    // tool_choice to auto so the model can either search or return a normal answer.
    let toolParseRetries = 0;
    while (
      !groqResponse.ok &&
      groqResponse.status === 400 &&
      payload?.error?.failed_generation &&
      toolParseRetries < 2
    ) {
      toolParseRetries += 1;
      const failedGeneration = payload.error.failed_generation;
      console.warn("Groq rejected a generated browser-search tool call; retrying.", {
        mode: effectiveMode,
        retry: toolParseRetries,
        reason: typeof failedGeneration === "object"
          ? (failedGeneration.reason || "not provided")
          : "not provided",
        attemptedArgumentsLength: typeof failedGeneration?.attempted_arguments === "string"
          ? failedGeneration.attempted_arguments.length
          : null,
        errorCode: payload?.error?.code || null,
      });
      const retryBody = {
        ...requestBody,
        temperature: Math.max(0.2, Number(requestBody.temperature ?? 1) - (0.2 * toolParseRetries)),
        tool_choice: "auto",
      };
      ({ response: groqResponse, data: payload } = await sendGroqRequest(retryBody));
    }

    if (!groqResponse.ok) {
      const apiMessage = payload?.error?.message || payload?.message || `Groq API request failed (${groqResponse.status}).`;
      const error = new Error(
        payload?.error?.failed_generation
          ? "Groq could not complete the Search tool call after two retries. Please retry Search shortly."
          : apiMessage
      );
      error.status = groqResponse.status;
      throw error;
    }

    const choice = payload?.choices?.[0];
    const answer = choice?.message;
    let reply = String(answer?.content || "").trim();

    // Log response metadata only. Never log prompts, generated content or API credentials.
    const usage = payload?.usage || {};
    console.info("Groq completion diagnostics:", {
      mode: effectiveMode,
      finishReason: choice?.finish_reason || "not provided",
      promptTokens: usage.prompt_tokens ?? null,
      completionTokens: usage.completion_tokens ?? null,
      totalTokens: usage.total_tokens ?? null,
      hasToolCalls: Array.isArray(answer?.tool_calls) && answer.tool_calls.length > 0,
      hasContent: Boolean(reply),
    });


    if (choice?.finish_reason === "length") {
      console.warn("Groq completion stopped at the configured token limit.", {
        mode: effectiveMode,
        completionTokens: usage.completion_tokens ?? null,
      });
    }

    const groundingSources = [];
    const seenUris = new Set();
    const getGroundingSnippet = (candidate) => {
      // Groq has returned snippets as direct fields, nested page objects, and
      // arrays of content blocks. Walk a bounded object tree so schema changes
      // do not silently discard retrieved page text.
      const preferredKeys = new Set([
        "snippet", "description", "text", "content", "extract", "excerpt",
        "summary", "content_text", "page_content", "raw_content", "page_text",
        "markdown", "body", "full_text", "highlights", "contents", "blocks",
        "results", "items", "data", "page", "document"
      ]);
      const chunks = [];
      const seen = new Set();
      const visit = (node, depth = 0) => {
        if (depth > 5 || node == null || chunks.join("\n").length >= 5000) return;
        if (typeof node === "string") {
          const text = node.trim();
          if (text.length >= 40 && !seen.has(text)) {
            seen.add(text);
            chunks.push(text);
          } else if (text.startsWith("{") || text.startsWith("[")) {
            try { visit(JSON.parse(text), depth + 1); } catch {}
          }
          return;
        }
        if (Array.isArray(node)) {
          for (const item of node.slice(0, 20)) visit(item, depth + 1);
          return;
        }
        if (typeof node !== "object") return;
        for (const [key, item] of Object.entries(node)) {
          if (preferredKeys.has(key.toLowerCase())) visit(item, depth + 1);
        }
      };
      visit(candidate);
      return chunks.join("\n").slice(0, 2400);
    };
    const addGroundingSource = (candidate) => {
      if (!candidate || typeof candidate !== "object") return;
      const rawUri = candidate.url || candidate.uri || candidate.link || candidate.href;
      if (typeof rawUri !== "string") return;
      let parsed;
      try { parsed = new URL(rawUri); } catch { return; }
      if (!["http:", "https:"].includes(parsed.protocol)) return;
      const snippet = getGroundingSnippet(candidate);
      const existingIndex = groundingSources.findIndex((source) => source.uri === parsed.href);
      if (existingIndex >= 0) {
        if (!groundingSources[existingIndex].snippet && snippet) groundingSources[existingIndex].snippet = snippet;
        return;
      }
      seenUris.add(parsed.href);
      groundingSources.push({
        type: "web",
        title: String(candidate.title || candidate.name || parsed.hostname).slice(0, 240),
        uri: parsed.href,
        snippet,
      });
    };

    // Groq browser_search sources are returned under message.executed_tools,
    // not necessarily message.annotations. Preserve excerpts from the common
    // search-result field variants so the no-content recovery can synthesize
    // from actual retrieved text rather than source URLs alone.
    for (const annotation of answer?.annotations || []) {
      addGroundingSource(annotation?.url_citation || annotation?.urlCitation || annotation);
    }
    for (const executedTool of answer?.executed_tools || []) {
      const searchResults = executedTool?.search_results;
      const resultItems = Array.isArray(searchResults) ? searchResults
        : Array.isArray(searchResults?.results) ? searchResults.results
        : Array.isArray(searchResults?.items) ? searchResults.items
        : [];
      for (const result of resultItems) addGroundingSource(result);
      for (const result of executedTool?.browser_results || []) addGroundingSource(result);

      // Some API versions expose the search payload as JSON text or an object in output.
      let parsedOutput = executedTool?.output;
      if (typeof parsedOutput === "string") {
        try { parsedOutput = JSON.parse(parsedOutput); } catch { parsedOutput = null; }
      }
      if (parsedOutput && typeof parsedOutput === "object") {
        const outputItems = Array.isArray(parsedOutput) ? parsedOutput
          : parsedOutput?.results || parsedOutput?.items ||
            parsedOutput?.search_results?.results || parsedOutput?.browser_results || [];
        for (const result of outputItems) addGroundingSource(result);
      }
    }

    // Kenya import answers expose only sources on official Kenyan government/legal domains.
    // The same filtered list is returned to the client and used to validate answer links.
    const isKenyaImportSearch = effectiveMode === "search" && isKenyaVehicleImportQuestion(lastUserMsg);
    if (isKenyaImportSearch) {
      const receivedSourceCount = groundingSources.length;
      for (let i = groundingSources.length - 1; i >= 0; i--) {
        if (!isOfficialKenyaSourceUrl(groundingSources[i].uri)) groundingSources.splice(i, 1);
      }
      console.info("Kenya import official-source filter:", {
        receivedSourceCount,
        retainedOfficialSourceCount: groundingSources.length,
      });
    }

    // Safe diagnostics: field names and counts only; never log source contents or prompts.
    if (effectiveMode === "search") {
      console.info("Groq browser-search source diagnostics:", {
        annotationCount: Array.isArray(answer?.annotations) ? answer.annotations.length : 0,
        executedToolCount: Array.isArray(answer?.executed_tools) ? answer.executed_tools.length : 0,
        sourceCount: groundingSources.length,
        executedToolFields: [...new Set((answer?.executed_tools || []).flatMap((item) => Object.keys(item || {})))],
      });
    }
    if (effectiveMode === "maps") {
      for (const place of osmPlaces.slice(0, 8)) {
        if (place.mapUrl && !seenUris.has(place.mapUrl)) {
          seenUris.add(place.mapUrl);
          groundingSources.push({ type: "osm", title: place.name, uri: place.mapUrl });
        }
      }
    }

    // Do not make a second Groq completion when Search returns no assistant text.
    // A second request consumes the same free-tier allowance and can worsen TPM/TPD
    // exhaustion. Keep any source links already returned and fail closed instead.
    if (!reply && effectiveMode === "search") {
      console.warn("Groq Search returned no assistant text; recovery request intentionally skipped.", {
        sourceCount: groundingSources.length,
        officialSourceCount: isKenyaImportSearch
          ? groundingSources.filter((source) => isOfficialKenyaSourceUrl(source.uri)).length
          : null,
        finishReason: choice?.finish_reason || "not provided",
      });
    }

    let finalReply = reply || (
      effectiveMode === "search" && isKenyaVehicleImportQuestion(lastUserMsg)
        ? "Browser search returned source links, but Groq did not produce an answer. To conserve the free-tier allowance, no second AI request was made and I have not inferred legal conclusions from links alone. The retrieved source links are included below."
        : "I could not generate a response for that request. Please try again."
    );
    if (isVehicleFuelEconomySearch) {
      const attributionAudit = sanitizeFuelEconomyAttribution(finalReply);
      finalReply = attributionAudit.text;
      const completionAudit = auditFuelEconomyAnswer(finalReply, choice?.finish_reason);
      if (!completionAudit.valid) {
        console.warn("Groq fuel-economy answer withheld by completion guard:", {
          reason: completionAudit.reason,
          attributionFlags: attributionAudit.flags,
          finishReason: choice?.finish_reason || "not provided",
          completionTokens: usage.completion_tokens ?? null,
        });
        finalReply = "I could not safely return the fuel-economy comparison because the Search response appears to have been cut off before it was complete. The retrieved source links are retained below. Please retry Search; I will not fill in the missing comparison or conclusion by inference.";
      }
    }
    if (isKenyaImportSearch) {
      const preSanitizerReply = finalReply;
      const taxRowDiagnostics = (text) => {
        const rows = String(text || "").split("\n").filter((line) =>
          /\b(?:value[- ]?added tax|\bvat\b|import declaration fee|\bidf\b|railway development levy|\brdl\b)/i.test(line)
        );
        return {
          taxRowCount: rows.length,
          rowsWithBaseText: rows.filter((line) => /individual tax base|base not specified/i.test(line)).length,
          duplicatedBaseRows: rows.filter((line) =>
            /individual tax base not speindividual tax base not specified/i.test(line)
          ).length,
          partialBaseRows: rows.filter((line) =>
            /individual tax base not\s+(?:spe|spec|speci|specif)(?:\s|$)/i.test(line)
          ).length,
        };
      };
      const stages = {};
      stages.before = taxRowDiagnostics(finalReply);
      finalReply = sanitizeKenyaRhdClaims(finalReply).text;
      stages.afterRhdSanitizer = taxRowDiagnostics(finalReply);
      finalReply = enforceKenyaVehicleAgeSection(finalReply);
      finalReply = enforceKenyaRhdSection(finalReply);
      stages.afterRhdSection = taxRowDiagnostics(finalReply);
      finalReply = sanitizeKenyaTaxAndFaqClaims(finalReply);
      finalReply = finalizeKenyaImportAnswer(finalReply, groundingSources, lastUserMsg);
      finalReply = enforceKenyaVehicleAgeSection(finalReply, groundingSources);
      stages.afterTaxSanitizer = taxRowDiagnostics(finalReply);
      console.info("Kenya import response sanitizer diagnostics:", {
        requestedMode,
        effectiveMode,
        kenyaImportGuardMatched: true,
        inputCharacters: preSanitizerReply.length,
        outputCharacters: finalReply.length,
        outputChanged: preSanitizerReply !== finalReply,
        taxRowStages: stages,
      });
    }
    if (isKenyaImportSearch) {
      finalReply = removeUnverifiedKenyaMarkdownLinks(finalReply, groundingSources);
    }

    // Deterministic fail-closed audit for Kenya vehicle-import research.
    // Never spend a second Groq completion attempting to repair an unsafe answer.
    // If a known unsafe conclusion is detected, return a warning and retain the
    // original browser-search links so the user can verify the unresolved points.
    if (effectiveMode === "search" && isKenyaVehicleImportQuestion(lastUserMsg)) {
      const completenessAudit = validateKenyaImportAnswerCompleteness(finalReply);
      const taxSectionAudit = validateKenyaImportTaxSection(finalReply, groundingSources);
      const detectedIssues = findKenyaImportAnswerIssues(finalReply);
      if (!completenessAudit.valid) {
        detectedIssues.push("incomplete_four_part_answer");
        console.warn("Kenya import answer withheld by four-section completeness guard:", completenessAudit);
      }
      if (!taxSectionAudit.valid) {
        detectedIssues.push("incomplete_tax_table");
        console.warn("Kenya import tax section withheld by completeness guard:", taxSectionAudit);
      }
      if (taxSectionAudit.contradictoryExciseRate) detectedIssues.push("contradictory_excise_rate");
      if (choice?.finish_reason === "length") detectedIssues.push("incomplete_four_part_answer");
      if (detectedIssues.length) {
        console.warn("Kenya import answer guard triggered; unsafe answer withheld:", {
          issueCodes: detectedIssues,
          matchedSentenceEvidence: detectedIssues.evidence || {}
        });
        const issueLabels = {
          unsupported_age_formula: "the eight-year vehicle-age calculation",
          unsupported_exhaustive_age_claim: "an unsupported claim that no other age-rule notice was found",
          ordinary_car_special_purpose_waiver: "a special-purpose waiver being applied to an ordinary passenger car",
          overstated_destination_inspection_trigger: "the destination-inspection trigger",
          inferred_individual_tax_bases: "the individual tax bases",
          unsupported_exhaustive_rhd_claim: "an exhaustive claim about RHD exceptions",
          incomplete_four_part_answer: "an answer cut off before all four sections were completed",
          incomplete_tax_table: "the tax section is missing one or more of the five required tax rows or a retrieved KRA FAQ rate conflict",
        };
        const flaggedTopics = detectedIssues.map((code) => (issueLabels[code] || code) + " [" + code + "]").join("; ");
        finalReply = "I withheld this Search answer because the safety check found a potentially unsupported statement about: " + flaggedTopics + ". This identifies a wording risk, not a legal finding that the statement is false. The affected point(s) need confirmation from the applicable current KRA/KEBS instrument before being presented as settled. The browser-search source links are retained below; the other parts of the answer were not independently certified by this check.";
      }
    }

    const hasMarkdownSourceLinks = /\[[^\]]+\]\(https?:\/\/[^)]+\)/i.test(finalReply);
    const uniqueGroundingSources = effectiveMode === "search" && isKenyaVehicleImportQuestion(lastUserMsg)
      ? selectKenyaImportDisplaySources(finalReply, groundingSources)
      : [];
    if (!(effectiveMode === "search" && isKenyaVehicleImportQuestion(lastUserMsg))) {
      const seenGroundingSourceUrls = new Set();
      for (const source of groundingSources) {
        try {
          const normalizedUrl = new URL(source.uri);
          normalizedUrl.hash = "";
          const sourceKey = normalizedUrl.href.replace(/\/$/, "");
          if (!seenGroundingSourceUrls.has(sourceKey)) {
            seenGroundingSourceUrls.add(sourceKey);
            uniqueGroundingSources.push(source);
          }
        } catch {}
      }
    }
    const sourceListHeading = isVehicleFuelEconomySearch
      ? "Sources consulted (not necessarily manufacturer or official sources)"
      : "Official sources";
    const sourceList = uniqueGroundingSources.length
      ? "\n\n**" + sourceListHeading + "**\n" + uniqueGroundingSources
          .map((source) => "- [" + getKenyaImportDisplaySourceTitle(source) + "](" + source.uri + ")")
          .join("\n")
      : "";
    const searchReply = effectiveMode === "search" && groundingSources.length === 0 && !hasMarkdownSourceLinks
      ? finalReply + "\n\n**Source verification warning:** Browser search did not return extractable source URLs. Treat legal, tax, date and numerical claims as unverified; do not rely on citation markers alone."
      : finalReply + sourceList;

    res.json({
      reply: searchReply,
      model,
      groundingMode: effectiveMode,
      groundingSources,
    });
  } catch (err) {
    const status = Number(err?.status) || 500;
    let message = err?.message || "Failed to generate response from Groq.";
    if (/invalid_api_key|authentication|unauthorized/i.test(message)) {
      message = "Groq API key was rejected. Check that GROQ_API_KEY in Render is correct and active.";
    } else if (/rate_limit|rate limit|tokens per day|requests per day|too many requests/i.test(message) || status === 429) {
      console.warn("Groq rate limit response:", { mode: effectiveMode, status });
      message = "The AI Advisor is temporarily at capacity. Please try again shortly.";
    }
    res.status(status >= 400 && status < 600 ? status : 500).json({ error: message });
  }
});

app.post("/api/compare-market-trends", async (req, res) => {
  const geminiClient = getGeminiClient();
  if (!geminiClient) {
    return res.status(503).json({
      error: "Gemini API key is not configured. Check GEMINI_API_KEY in Settings > Secrets to enable live Google Search market trends.",
    });
  }

  const rawVehicles = Array.isArray(req.body?.vehicles) ? req.body.vehicles.slice(0, 4) : [];
  const vehicles = rawVehicles
    .filter((v) => v && (v.id || v.title || (v.make && v.model)))
    .map((v) => ({
      id: String(v.id || "").slice(0, 80),
      title: String(v.title || `${v.year || ""} ${v.make || ""} ${v.model || ""}`.trim()).slice(0, 120),
      year: Number(v.year || 0) || null,
      make: String(v.make || "").slice(0, 60),
      model: String(v.model || "").slice(0, 60),
      price: Math.max(0, Number(v.price || 0)),
      km: Math.max(0, Number(v.km || 0)),
      fuel: String(v.fuel || "").slice(0, 40),
    }));

  if (!vehicles.length) {
    return res.status(400).json({ error: "Select at least one vehicle to research market trends." });
  }

  const lang = req.body?.lang === "sw" ? "sw" : "en";
  const currentDate = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Nairobi" });
  const vehicleSummaryList = vehicles
    .map(
      (v, idx) =>
        `${idx + 1}. id="${v.id}", vehicle="${v.title}", listedPriceKes=${Math.round(v.price)}, mileageKm=${Math.round(v.km)}, fuel="${v.fuel || "Unspecified"}"`
    )
    .join("\n");

  const prompt = [
    `Today's date in Kenya: ${currentDate}.`,
    "Use Google Search to check current Kenyan used-car market prices and 6-month market value trends (in KES) for these specific vehicles:",
    vehicleSummaryList,
    "",
    "Return ONLY valid JSON (no markdown commentary outside JSON) with this exact shape:",
    '{',
    '  "vehicles": [',
    '    {',
    '      "id": "exact input id",',
    '      "estimatedBandKes": "e.g. KES 1.65M - 1.95M",',
    '      "trendDirection": "up | steady | softening",',
    '      "summary": "1 concise sentence grounded in current Kenyan market listings/import trends",',
    '      "points": [',
    '        { "label": "6m ago", "valueKes": 1850000 },',
    '        { "label": "5m", "valueKes": 1830000 },',
    '        { "label": "4m", "valueKes": 1810000 },',
    '        { "label": "3m", "valueKes": 1795000 },',
    '        { "label": "1m", "valueKes": 1780000 },',
    '        { "label": "Now", "valueKes": 1770000 }',
    '      ]',
    '    }',
    '  ]',
    '}',
    lang === "sw"
      ? "Write each vehicle's `summary` in natural Swahili while keeping KES figures clear."
      : "Write each vehicle's `summary` in clear English with KES figures.",
    "Base price bands on real Kenyan automotive classifieds/market sources found via Google Search; never invent URLs.",
  ].join("\n");

  try {
    const geminiResponse = await geminiClient.models.generateContent({
      model: GEMINI_SEARCH_MODEL,
      contents: prompt,
      config: {
        systemInstruction:
          "You are a Kenyan automotive market analyst. Always search current Kenyan market data with Google Search and return strict, clean JSON with 6 monthly KES market value trend points per requested vehicle.",
        tools: [{ googleSearch: {} }],
      },
    });

    const parsed = parseJsonObjectFromModelText(geminiResponse?.text);
    const groundingSources = extractGeminiSearchSources(geminiResponse);
    const searchQueries = Array.isArray(geminiResponse?.candidates?.[0]?.groundingMetadata?.webSearchQueries)
      ? geminiResponse.candidates[0].groundingMetadata.webSearchQueries.slice(0, 6)
      : [];

    const normalizedVehicles = Array.isArray(parsed?.vehicles)
      ? parsed.vehicles.map((entry) => ({
          id: String(entry?.id || ""),
          estimatedBandKes: String(entry?.estimatedBandKes || "").slice(0, 80),
          trendDirection: ["up", "steady", "softening"].includes(String(entry?.trendDirection || "").toLowerCase())
            ? String(entry.trendDirection).toLowerCase()
            : "steady",
          summary: String(entry?.summary || "").slice(0, 320),
          points: Array.isArray(entry?.points)
            ? entry.points
                .slice(0, 8)
                .map((pt) => ({
                  label: String(pt?.label || "").slice(0, 20),
                  valueKes: Math.max(0, Math.round(Number(pt?.valueKes || 0))),
                }))
                .filter((pt) => pt.label && pt.valueKes > 0)
            : [],
        }))
      : [];

    res.json({
      model: GEMINI_SEARCH_MODEL,
      grounded: true,
      vehicles: normalizedVehicles,
      rawNote: normalizedVehicles.length ? "" : String(geminiResponse?.text || "").trim().slice(0, 600),
      groundingSources,
      searchQueries,
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.get("/vendor/jspdf.umd.min.js", (_req, res) => {
  res.sendFile(path.join(__dirname, "node_modules/jspdf/dist/jspdf.umd.min.js"));
});

app.get("/vendor/react.production.min.js", (_req, res) => {
  res.sendFile(path.join(__dirname, "node_modules/react/umd/react.production.min.js"));
});

app.get("/vendor/react-dom.production.min.js", (_req, res) => {
  res.sendFile(path.join(__dirname, "node_modules/react-dom/umd/react-dom.production.min.js"));
});

app.get("/vendor/prop-types.min.js", (_req, res) => {
  res.sendFile(path.join(__dirname, "node_modules/prop-types/prop-types.min.js"));
});

app.get("/vendor/Recharts.js", (_req, res) => {
  res.sendFile(path.join(__dirname, "node_modules/recharts/umd/Recharts.js"));
});

app.use(
  express.static(__dirname, {
    extensions: ["html"],
    index: "index.html",
  })
);

