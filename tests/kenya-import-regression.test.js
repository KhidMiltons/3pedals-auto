import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { spawn } from "node:child_process";
import net from "node:net";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const server = await readFile(path.join(root, "server.js"), "utf8");
const has = (text) => assert.ok(server.includes(text), `Missing regression safeguard: ${text}`);

test("vehicle-age policy preserves both official wordings and refuses inferred cutoffs", () => {
  has("less than 8 years old from the year of first registration");
  has("not more than 8 years old from the Year of First Registration");
  has("neither source explains the detailed age-calculation method or reconciles the difference");
  has("Never calculate a cutoff by subtracting 8 from the import year");
  has("No numerical age estimate or eligibility conclusion is therefore inferred");
});

test("age post-processor removes duplicate and truncated comparison bullets", () => {
  has("function enforceKenyaVehicleAgeSection(text)");
  has("The two wordings differ");
  has("Remove a complete");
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
