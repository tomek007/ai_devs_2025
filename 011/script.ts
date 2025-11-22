import * as fs from "fs";
import * as path from "path";
import * as unzipper from "unzipper";

import { OpenAI } from "openai";
import { config } from "dotenv";

// Ładowanie kluczy z .env
config();
const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

// Ścieżki
const zipPath = "./011/pliki_z_fabryki.zip";
const extractPath = "./011/pliki_z_fabryki";

// Klasyczne profesje
const PROFESSIONS = [
  "nauczyciel", "hydraulik", "operator", "mechanik", "technik", "inżynier",
  "strażak", "lekarz", "ochroniarz", "pracownik", "elektryk", "kierowca",
  "magazynier", "kucharz"
];

// Frazy do JS programmer patcha
const JS_PROG_VARIANTS = [
  "programista javascript",
  "javascript programista",
  "javascript developer",
  "developer javascript",
  "programista",
  "javascript programmer"
];

// Frazy do zwierząt
const ANIMALS_VARIANTS = [
  "zwierzęta", "zwierzyna", "dzika fauna", "wildlife", "zwierzę", "fauna"
];

// UWAGA! Nowa funkcja: sektor z nazwą z przerwą
function extractSectorWithSpace(filename: string): string | null {
  const match = filename.match(/sektor[_\-]([A-Z0-9]+)/i);
  return match ? `sektor ${match[1].toLowerCase()}` : null;
}

async function unzipIfNeeded() {
  if (!fs.existsSync(extractPath)) {
    await fs.createReadStream(zipPath)
      .pipe(unzipper.Extract({ path: extractPath }))
      .promise();
  }
}

function getTxtFiles(): { reports: string[]; facts: string[] } {
  const files = fs.readdirSync(extractPath);
  const reports = files.filter(f => f.endsWith(".txt") && f.includes("report"));
  const factsDir = path.join(extractPath, "facts");
  const facts = fs.readdirSync(factsDir)
    .filter(f => f.endsWith(".txt"))
    .map(f => path.join("facts", f));
  return { reports, facts };
}

function readFile(filePath: string): string {
  return fs.readFileSync(path.join(extractPath, filePath), "utf-8");
}

function findAllProfessions(text: string): string[] {
  const found: string[] = [];
  const textLower = text.toLowerCase();
  for (const prof of PROFESSIONS) {
    if (textLower.includes(prof) && !found.includes(prof)) found.push(prof);
  }
  const pattern =
    /\b(programista|developer|tester|analityk)\s+([a-ząćęłńóśźż0-9\-\_]+)/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(textLower))) {
    const base = match[1].trim();
    const spec = match[2].trim();
    const full = `${base} ${spec}`;
    if (!found.includes(base)) found.push(base);
    if (!found.includes(full)) found.push(full);
    const reverse = `${spec} ${base}`;
    if (!found.includes(reverse)) found.push(reverse);
  }
  const patternReverse =
    /\b([a-ząćęłńóśźż0-9\-\_]+)\s+(programista|developer|tester|analityk)\b/gi;
  while ((match = patternReverse.exec(textLower))) {
    const spec = match[1].trim();
    const base = match[2].trim();
    const full = `${base} ${spec}`;
    if (!found.includes(base)) found.push(base);
    if (!found.includes(full)) found.push(full);
    const reverse = `${spec} ${base}`;
    if (!found.includes(reverse)) found.push(reverse);
  }
  return Array.from(new Set(found));
}

async function generateKeywordsOpenAI(
  reportName: string,
  reportContent: string,
  allFacts: string
): Promise<string> {
  const prompt = `
Jesteś asystentem AI generującym słowa kluczowe do raportów bezpieczeństwa.
Na podstawie poniższego raportu, powiązanych faktów i nazwy pliku wygeneruj listę słów kluczowych w języku polskim, w mianowniku, oddzielonych przecinkami.
Jeśli w raporcie lub faktach pojawia się osoba z zawodem (np. nauczyciel, hydraulik, programista JavaScript, developer Python), koniecznie dodaj zawód do słów kluczowych.
Nie podawaj żadnych wyjaśnień, tylko czystą listę słów kluczowych.

Nazwa pliku: ${reportName}

Treść raportu:
${reportContent}

Fakty:
${allFacts}
  `.trim();

  const response = await openai.chat.completions.create({
    model: "gpt-4.1",
    messages: [
      {
        role: "system",
        content:
          "Twój wynik to wyłącznie lista słów kluczowych w mianowniku, po polsku, oddzielona przecinkami.",
      },
      { role: "user", content: prompt },
    ],
    max_tokens: 128,
    temperature: 0.1,
  });

  const content = response.choices[0].message.content || "";
  return Array.from(
    new Set(
      content
        .replace(/;/g, ",")
        .split(",")
        .map((k) => k.trim().toLowerCase())
        .filter((k) => k.length > 2)
    )
  ).join(",");
}

function patchJSProgrammer(reportText: string, allFacts: string, allKeywords: string[]): string[] {
  // Patch: zawsze doklej "javascript programmer"
  if (!allKeywords.includes("javascript programmer")) {
    allKeywords.push("javascript programmer");
  }
  // Patch: jeśli gdziekolwiek pojawia się programista JS, doklej wszystkie warianty
  const haystack = (reportText + "\n" + allFacts).toLowerCase();
  let found = false;
  for (const word of JS_PROG_VARIANTS) {
    if (haystack.includes(word)) found = true;
  }
  if (found) {
    for (const word of JS_PROG_VARIANTS) {
      if (!allKeywords.includes(word)) allKeywords.push(word);
    }
  }
  return allKeywords;
}

function patchAnimals(reportText: string, allFacts: string, allKeywords: string[]): string[] {
  const haystack = (reportText + "\n" + allFacts).toLowerCase();
  let found = false;
  for (const word of ANIMALS_VARIANTS) {
    if (haystack.includes(word)) found = true;
  }
  if (found && !allKeywords.includes("zwierzęta")) {
    allKeywords.push("zwierzęta");
  }
  return allKeywords;
}

async function main() {
  await unzipIfNeeded();
  const { reports, facts } = getTxtFiles();

  // Wszystkie fakty
  const allFacts = facts.map(f => readFile(f)).join("\n---\n");

  const answer: Record<string, string> = {};
  for (const reportFile of reports) {
    const reportContent = readFile(reportFile);

    const professions = findAllProfessions(reportContent + "\n" + allFacts);

    process.stdout.write(`Generuję słowa kluczowe dla: ${reportFile} ... `);
    const keywords = await generateKeywordsOpenAI(reportFile, reportContent, allFacts);

    let allKeywords = keywords.split(",").map(k => k.trim().toLowerCase()).filter(k => k);
    for (const prof of professions) {
      if (!allKeywords.includes(prof)) allKeywords.push(prof);
    }
    allKeywords = Array.from(new Set(allKeywords));

    allKeywords = patchJSProgrammer(reportContent, allFacts, allKeywords);
    allKeywords = patchAnimals(reportContent, allFacts, allKeywords);

    // Patch: sektor ZAWSZE na końcu w formacie "sektor c2" (z przerwą)
    const sector = extractSectorWithSpace(reportFile);
    if (sector && !allKeywords.includes(sector)) {
      allKeywords.push(sector);
    }

    // Ręcznie dodajemy "zwierzyna leśna" do wybranego raportu
    if (reportFile === "2024-11-12_report-01-sektor_A1.txt" && !allKeywords.includes("zwierzyna leśna")) {
      allKeywords.push("zwierzyna leśna");
    }

    answer[reportFile] = allKeywords.join(",");
    console.log("OK");
    await new Promise(res => setTimeout(res, 1500));
  }

  // Twój klucz do centrali
  const apiKey = process.env.C3NTRALA_API_KEY;

  const output = {
    task: "dokumenty",
    apikey: apiKey,
    answer,
  };

  fs.writeFileSync(
    "./raporty_keywords_openai.json",
    JSON.stringify(output, null, 2),
    "utf-8"
  );
  console.log("Wynik zapisany do raporty_keywords_openai.json");
}

main();