import { OpenAI } from "openai";
import axios from "axios";
import dotenv from "dotenv";
dotenv.config();

const BANAN_API_KEY = process.env.AI_DEVS_KEY;
const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
const BASE_URL = "https://c3ntrala.ag3nts.org";

const openai = new OpenAI({ apiKey: OPENAI_API_KEY });

function log(title: string, data: any) {
  console.log("\n======= " + title + " =======");
  if (typeof data === "object") console.dir(data, { depth: 10 });
  else console.log(data);
  console.log("=".repeat(30));
}

async function queryDb(query: string) {
    log("DB QUERY", query);
    const res = await axios.post(`${BASE_URL}/apidb`, {
      task: "database",
      apikey: BANAN_API_KEY,
      query,
    });
    log("PEŁNA ODPOWIEDŹ", res.data);
  
    // Tylko jeśli error jest nie-OK, to błąd
    if (res.data.error && res.data.error !== "OK") {
      log("DB ERROR", res.data.error);
      throw new Error(res.data.error);
    }
  
    log("DB REPLY", res.data.reply);
    return res.data.reply;
  }
  

async function getTableList(): Promise<string[]> {
  const reply = await queryDb("SHOW TABLES;");
  return reply.map((r: any) => Object.values(r)[0]);
}

async function getCreateTable(name: string): Promise<string> {
  const reply = await queryDb(`SHOW CREATE TABLE ${name};`);
  // Zwraca np. [{ Table: "users", "Create Table": "CREATE TABLE ..." }]
  const row = reply[0];
  // Znajdź pole, które wygląda jak CREATE TABLE
  for (const val of Object.values(row)) {
    if (typeof val === "string" && val.trim().toUpperCase().startsWith("CREATE TABLE")) {
      return val;
    }
  }
  throw new Error("Nie znaleziono CREATE TABLE dla " + name);
}

async function generateSqlWithGpt(usersSchema: string, datacentersSchema: string): Promise<string> {
  const prompt = `
Oto wynik SHOW CREATE TABLE users:
${usersSchema}

Oto wynik SHOW CREATE TABLE datacenters:
${datacentersSchema}

Wygeneruj wyłącznie surowe zapytanie SQL, które zwróci numery ID (kolumna id) wszystkich aktywnych datacenter (czyli obecnie działających), które są zarządzane przez menadżerów będących nieaktywnymi użytkownikami (na urlopie). Podaj tylko zapytanie SQL.
  `.trim();

  log("GPT PROMPT", prompt);

  const completion = await openai.chat.completions.create({
    model: "gpt-4o", // lub "gpt-4"
    messages: [
      { role: "system", content: "Jesteś ekspertem SQL. Odpowiadaj tylko czystym zapytaniem SQL." },
      { role: "user", content: prompt }
    ],
    temperature: 0.0,
    max_tokens: 256,
  });

  let sql = completion.choices[0].message.content || "";
  // Usuń ewentualne Markdowny i nadmiarowe spacje/entery
  sql = sql.replace(/```sql|```/g, "").trim();
  log("GPT SQL", sql);
  return sql;
}

async function main() {
  try {
    log("AGENT", "START");

    // 1. Pobierz listę tabel
    const tables = await getTableList();
    log("TABLES", tables);

    if (!tables.includes("users") || !tables.includes("datacenters")) {
      throw new Error("Brak wymaganych tabel 'users' i/lub 'datacenters'!");
    }

    // 2. Pobierz schematy tych tabel
    const usersSchema = await getCreateTable("users");
    const datacentersSchema = await getCreateTable("datacenters");

    // 3. Przekaż schematy do GPT i pobierz zapytanie SQL
    const sqlQuery = await generateSqlWithGpt(usersSchema, datacentersSchema);

    // 4. Wykonaj to zapytanie na bazie
    const reply = await queryDb(sqlQuery);

    // 5. Przetwórz do postaci tablicy ID
    // Oczekujemy [{id:123}, {id:567}] lub [{ID:123}, ...] — wyłuskujemy liczby:
    const dcIds: number[] = reply.map((r: any) => {
      // Bierzemy pierwszą wartość liczbową z obiektu
      const val = Object.values(r)[0];
      return typeof val === "string" ? parseInt(val, 10) : val;
    }).filter((v: number) => !isNaN(v));

    log("CZYNNE DC ID Z NIEAKTYWNYMI MANAGERAMI", dcIds);

    // 6. Raportuj do centrali
    const reportPayload = {
      task: "database",
      apikey: BANAN_API_KEY,
      answer: dcIds,
    };
    log("REPORT PAYLOAD", reportPayload);

    const reportRes = await axios.post(`${BASE_URL}/report`, reportPayload);
    log("REPORT RESPONSE", reportRes.data);

    log("AGENT", "KONIEC!");
  } catch (err: any) {
    log("AGENT ERROR", err?.message || err);
    if (err?.response?.data) log("AGENT ERROR (response.data)", err.response.data);
    process.exit(1);
  }
}

main();
