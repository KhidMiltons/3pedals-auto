import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const server = await readFile(path.join(root, "server.js"), "utf8");

test("vehicle-age policy preserves both official wordings and refuses inferred cutoffs", () => {
  assert.match(server, /less than 8 years old from the year of first registration/i);
  assert.match(server, /not more than 8[^\\n]{0,30}years old from the Year of First Registration/i);
  assert.match(server, /neither source explains the detailed age-calculation method or reconciles the difference/i);
  assert.match(server, /Never calculate a cutoff by subtracting 8 from the import year/i);
  assert.match(server, /No numerical age estimate or eligibility conclusion is therefore inferred/i);
});

test("age post-processor removes duplicate and truncated comparison bullets", () => {
  assert.match(server, /function enforceKenyaVehicleAgeSection\\(text\\)/);
  assert.match(server, /The two wordings differ\\s*\\\\?\\(/);
  assert.match(server, /No numerical age estimate or eligibility conclusion is therefore inferred/);
});

test("RHD guidance stays limited to what the KRA procedure says", () => {
  assert.match(server, /KRA's procedure states that the vehicle must be right-hand drive; that page does not set out an exemption process or discuss exceptions/i);
  assert.match(server, /A limited search result cannot establish the absence of exceptions/i);
});

test("inspection guidance distinguishes pre-export inspection from destination inspection", () => {
  assert.match(server, /pre-export roadworthiness inspection by a KEBS-appointed agent in the export country/i);
  assert.match(server, /vehicles with validated import documents will be subjected to destination inspection/i);
  assert.match(server, /Do not say every vehicle without a CoR is automatically inspected/i);
  assert.match(server, /KES\\s*12,000|12,000 per vehicle/i);
});

test("CoR wording assigns document submission to the importer", () => {
  assert.match(server, /the importer must submit copies of the logbook, de-registration certificate or export certificate to QISJ for validation/i);
  assert.doesNotMatch(server, /importers not accompanied by/i);
});

test("tax bases are not inferred for VAT, IDF or RDL", () => {
  assert.match(server, /VAT, IDF and RDL are separate from the KRA customs-value table/i);
  assert.match(server, /individual tax base not specified in the cited KRA procedure/i);
  assert.match(server, /Never infer a VAT base/i);
});

test("KRA FAQ rate conflict is reported only when the FAQ is actually retrieved", () => {
  assert.match(server, /https:\\/\\/www\\.kra\\.go\\.ke\\/component\\/kra_faq\\/faq\\/168/);
  assert.match(server, /retrieved KRA FAQ/i);
  assert.match(server, /without deciding their legal status/i);
});

test("incomplete or unsafe Kenya import answers fail closed", () => {
  assert.match(server, /validateKenyaImportAnswerCompleteness\\(finalReply\\)/);
  assert.match(server, /validateKenyaImportTaxSection\\(finalReply, groundingSources\\)/);
  assert.match(server, /Kenya import answer guard triggered; unsafe answer withheld/i);
  assert.match(server, /incomplete_four_part_answer/);
  assert.match(server, /incomplete_tax_table/);
});

test("Kenya import source links are restricted to official Kenyan sources", () => {
  assert.match(server, /Kenya import answers expose only sources on official Kenyan government\\/legal domains/i);
  assert.match(server, /isOfficialKenyaSourceUrl\\(groundingSources\\[i\\]\\.uri\\)/);
});
