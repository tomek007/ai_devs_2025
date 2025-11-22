import * as fs from "fs";
import * as path from "path";
import * as sevenBin from "7zip-bin";

import OpenAI from "openai";
import { QdrantClient } from "@qdrant/js-client-rest";
import axios from "axios";
import dotenv from "dotenv";
import extract from "extract-zip";
import { extractFull } from "node-7z";

dotenv.config();

const ZIP_URL = "https://c3ntrala.ag3nts.org/dane/pliki_z_fabryki.zip";
const LOCAL_ZIP = "./012/pliki_z_fabryki.zip";
const EXTRACTED_DIR = "./012/pliki_z_fabryki";
const WEAPONS_ZIP = "weapons_tests.zip";
const WEAPONS_DIR = "./012/weapons_tests";
const WEAPONS_PASSWORD = "1670";
const QDRANT_COLLECTION = process.env.QDRANT_COLLECTION!;
const QDRANT_URL = process.env.QDRANT_URL!;
const QDRANT_API_KEY = process.env.QDRANT_API_KEY!;
const OPENAI_EMBED_MODEL = "text-embedding-3-large"; // 3072 dims

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY! });

async function downloadZip() {
  if (fs.existsSync(LOCAL_ZIP)) return;
  const writer = fs.createWriteStream(LOCAL_ZIP);
  const res = await axios.get(ZIP_URL, { responseType: "stream" });
  res.data.pipe(writer);
  await new Promise((resolve: any, reject: any) => {
    writer.on("finish", resolve);
    writer.on("error", reject);
  });
}

async function extractWeaponsZipWith7zip(zipPath: string, outDir: string, password: string) {
  return new Promise<void>((resolve, reject) => {
    const stream = extractFull(zipPath, outDir, {
      $bin: sevenBin.path7za,
      password,
      overwrite: "a"
    });
    stream.on("end", resolve);
    stream.on("error", reject);
  });
}

async function extractArchives() {
  // Main archive (not password protected)
  if (!fs.existsSync(EXTRACTED_DIR)) fs.mkdirSync(EXTRACTED_DIR, { recursive: true });
  await extract(LOCAL_ZIP, { dir: path.resolve(EXTRACTED_DIR) });

  // Weapons ZIP (password protected)
  const weaponsZipPath = path.join(EXTRACTED_DIR, WEAPONS_ZIP);
  if (!fs.existsSync(WEAPONS_DIR)) fs.mkdirSync(WEAPONS_DIR, { recursive: true });
  await extractWeaponsZipWith7zip(weaponsZipPath, path.resolve(WEAPONS_DIR), WEAPONS_PASSWORD);
}

function getTxtFiles(dir: string): string[] {
  let results: string[] = [];
  const list = fs.readdirSync(dir);
  list.forEach(file => {
    const filePath = path.join(dir, file);
    const stat = fs.statSync(filePath);
    if (stat && stat.isDirectory()) {
      results = results.concat(getTxtFiles(filePath));
    } else if (file.endsWith('.txt')) {
      results.push(filePath);
    }
  });
  return results;
}

function getDateFromFilename(filename: string): string {
  // Matches 2024-01-08, 2024_01_08, with or without trailing _ or -
  const match = filename.match(/(\d{4})[-_](\d{2})[-_](\d{2})/);
  if (!match) throw new Error(`No date in filename: ${filename}`);
  return `${match[1]}-${match[2]}-${match[3]}`;
}

async function getEmbedding(text: string): Promise<number[]> {
  const resp = await openai.embeddings.create({
    model: OPENAI_EMBED_MODEL,
    input: text,
  });
  // @ts-ignore
  return resp.data[0].embedding;
}

async function main() {
  // Step 1: Download and extract zips
  await downloadZip();
  await extractArchives();

  // Step 2: Qdrant client setup (Cloud)
  const client = new QdrantClient({
    url: QDRANT_URL,
    apiKey: QDRANT_API_KEY,
  });

  // Step 3: Create collection if needed
  const collections = await client.getCollections();
  if (!collections.collections.some((c: any) => c.name === QDRANT_COLLECTION)) {
    await client.createCollection(QDRANT_COLLECTION, {
      vectors: { size: 3072, distance: "Cosine" },
    });
  }

  // Step 4: Index reports
  const txtFiles = getTxtFiles(WEAPONS_DIR);
  const points = [];
  for (const [idx, file] of txtFiles.entries()) {
    const content = fs.readFileSync(file, "utf8");
    const embedding = await getEmbedding(content);
    const date = getDateFromFilename(path.basename(file));
    points.push({
      id: idx + 1,
      vector: embedding,
      payload: { date, filename: path.basename(file) },
    });
  }

  // Batch upsert (use 64 or less points at once if you have a lot)
  await client.upsert(QDRANT_COLLECTION, { points });

  // Step 5: Embed the question
  const question = "W raporcie, z którego dnia znajduje się wzmianka o kradzieży prototypu broni?";
  const qEmbedding = await getEmbedding(question);

  // Step 6: Search in Qdrant
  const search = await client.search(QDRANT_COLLECTION, {
    vector: qEmbedding,
    limit: 1,
    with_payload: true,
  });

  if (search.length === 0) throw new Error("No matching report found!");

  const payload = search[0].payload;
  if (!payload) throw new Error("No payload in search result!");
  const answerDate = payload.date;
  console.log(`Najbardziej pasujący raport: ${payload.filename}`);

  // Step 7: Report result to centrala (fill in your API KEY)
  const reportPayload = {
    task: "wektory",
    apikey: process.env.AGENTS_API_KEY!, // <-- Insert your AG3NTS API KEY here!
    answer: answerDate,
  };

  console.log("Odpowiedź JSON do wysłania:", JSON.stringify(reportPayload, null, 2));

  // Uncomment below to send answer automatically (fill in your AG3NTS API KEY)
  // await axios.post("https://c3ntrala.ag3nts.org/report", reportPayload);
}

main().catch(console.error);