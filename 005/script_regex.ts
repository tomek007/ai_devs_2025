import axios from "axios";
import dotenv from "dotenv";
dotenv.config();

const API_KEY = process.env.AI_DEVS_KEY;
const DATA_URL = `https://c3ntrala.ag3nts.org/data/${API_KEY}/cenzura.txt`;
const REPORT_URL = "https://c3ntrala.ag3nts.org/report";

async function fetchData(): Promise<string> {
  const response = await axios.get(DATA_URL, {
    headers: {
      Accept: "text/plain",
    },
  });
  return response.data;
}

function censorText(text: string): string {
  const textOrginalny = text;

  // Cenzura imienia i nazwiska – np. "Jan Nowak"
  text = text.replace(
    /\b[A-ZŻŹĆŚŁ][a-ząćęłńóśźż]+\s[A-ZŻŹĆŚŁ][a-ząćęłńóśźż]+\b/g,
    "CENZURA"
  );

  // Cenzura ulicy z numerem – np. "ul. Szeroka 18"
  text = text.replace(
    /\bulic[ay]?\s+[A-ZŻŹĆŚŁ][a-ząćęłńóśźż]+\s\d+[A-Za-z]?\b/g,
    "ul. CENZURA"
  );
  text = text.replace(
    /ul\. [A-ZŻŹĆŚŁ][a-ząćęłńóśźż]+ \d+[A-Za-z]?/g,
    "ul. CENZURA"
  );

  // Cenzura miasta – np. "Warszawa", "Łódź"
  text = text.replace(/\b[A-ZŻŹĆŚŁ][a-ząćęłńóśźż]+\b/g, (match) => {
    // Wszystkie polskie miasta wojewódzkie i ich popularne odmiany
    const knownCities = [
      // Dolnośląskie
      "Wrocław",
      "Wrocławiu",
      "Wrocławia",
      // Kujawsko-pomorskie
      "Bydgoszcz",
      "Bydgoszczy",
      "Toruń",
      "Torunia",
      "Toruniu",
      // Lubelskie
      "Lublin",
      "Lublina",
      "Lublinie",
      // Lubuskie
      "Gorzów Wielkopolski",
      "Gorzowie Wielkopolskim",
      "Gorzowa Wielkopolskiego",
      "Zielona Góra",
      "Zielonej Górze",
      "Zielonej Góry",
      // Łódzkie
      "Łódź",
      "Łodzi",
      // Małopolskie
      "Kraków",
      "Krakowa",
      "Krakowie",
      // Mazowieckie
      "Warszawa",
      "Warszawie",
      "Warszawy",
      // Opolskie
      "Opole",
      "Opola",
      "Opolu",
      // Podkarpackie
      "Rzeszów",
      "Rzeszowa",
      "Rzeszowie",
      // Podlaskie
      "Białystok",
      "Białegostoku",
      "Białymstoku",
      // Pomorskie
      "Gdańsk",
      "Gdańska",
      "Gdańsku",
      // Śląskie
      "Katowice",
      "Katowic",
      "Katowicach",
      // Świętokrzyskie
      "Kielce",
      "Kielc",
      "Kielcach",
      // Warmińsko-mazurskie
      "Olsztyn",
      "Olsztyna",
      "Olsztynie",
      // Wielkopolskie
      "Poznań",
      "Poznania",
      "Poznaniu",
      // Zachodniopomorskie
      "Szczecin",
      "Szczecina",
      "Szczecinie",
    ];

    return knownCities.includes(match) ? "CENZURA" : match;
  });

  // Cenzura wieku – np. "32 lata" lub "22"
  text = text.replace(/\b\d{1,3}(?=\s?lat[aey]?)\b/g, "CENZURA");

  return text;
}

async function sendReport(answer: string): Promise<void> {
  const payload = {
    task: "CENZURA",
    apikey: API_KEY,
    answer: answer,
  };

  const headers = {
    "Content-Type": "application/json; charset=utf-8",
  };

  const response = await axios.post(REPORT_URL, payload, { headers });
  console.log("✅ Report sent:", response.data);
}

async function main() {
  try {
    if (!API_KEY) throw new Error("Brakuje AI_DEVS_KEY w pliku .env");

    const raw = await fetchData();
    console.log("📥 Otrzymano dane:\n", raw);

    const censored = censorText(raw);
    console.log("🔒 Ocenzurowane dane:\n", censored);

    await sendReport(censored);
  } catch (err) {
    console.error("❌ Błąd:", err);
  }
}

main();
