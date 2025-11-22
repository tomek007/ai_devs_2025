import * as dotenv from "dotenv";
import * as fs from "fs/promises";

import { JSDOM } from "jsdom";
import OpenAI from "openai";
import axios from "axios";
import { createReadStream } from "fs";

dotenv.config();

const OPENAI_API_KEY = process.env.OPENAI_API_KEY!;
const C3NTRALA_API_KEY = process.env.AI_DEVS_KEY!;
const BASE = "https://c3ntrala.ag3nts.org";

// OpenAI init
const openai = new OpenAI({ apiKey: OPENAI_API_KEY });

// Pobierz HTML artykułu
async function fetchArticle() {
  const res = await axios.get(`${BASE}/dane/arxiv-draft.html`);
  return res.data as string;
}

// Pobierz pytania centrali
async function fetchQuestions() {
  const url = `${BASE}/data/${C3NTRALA_API_KEY}/arxiv.txt`;
  const res = await axios.get(url);
  return res.data as string;
}

// Pomocnicza funkcja do składania prawidłowego URL z różnych możliwych wariantów src
function buildFullUrl(src: string): string {
  if (!src) return "";
  if (src.startsWith("http")) {
    return src;
  } else if (src.startsWith("/dane/")) {
    return BASE + src;
  } else if (src.startsWith("/")) {
    // np. "/i/plik.png" → "/dane/i/plik.png"
    return BASE + "/dane" + src;
  } else {
    // np. "i/plik.png" → "/dane/i/plik.png"
    return BASE + "/dane/" + src;
  }
}

// Pobierz obrazki z HTML i wygeneruj ich opisy przez Vision
async function extractImagesAndDescribe(dom: JSDOM) {
  const images = [...dom.window.document.querySelectorAll("img")];
  let imageDescs: string[] = [];
  for (const img of images) {
    let src = img.getAttribute("src");
    if (!src) continue;
    src = buildFullUrl(src);

    let caption = "";
    const fig = img.closest("figure");
    if (fig) {
      const fc = fig.querySelector("figcaption");
      if (fc) caption = fc.textContent?.trim() || "";
    }
    if (!caption)
      caption = img.getAttribute("alt") || img.getAttribute("title") || "";

    // Pobierz obrazek
    try {
      const imgBuffer = await axios
        .get(src, { responseType: "arraybuffer" })
        .then((r) => Buffer.from(r.data));
      // Vision prompt
      const visionPrompt = `Opisz krótko obrazek do artykułu naukowego. Kontekst: ${
        caption || "brak podpisu"
      }.`;
      const desc = await openai.chat.completions.create({
        model: "gpt-4o",
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: visionPrompt },
              {
                type: "image_url",
                image_url: {
                  url: `data:image/png;base64,${imgBuffer.toString("base64")}`,
                },
              },
            ],
          },
        ],
        max_tokens: 200,
      });
      imageDescs.push(
        desc.choices[0].message.content || caption || "Brak opisu."
      );
    } catch (e) {
      imageDescs.push(`(Nie udało się pobrać lub opisać obrazka: ${src})`);
    }
  }
  return imageDescs;
}

// Pobierz i transkrybuj dźwięki (MP3)
async function extractAudio(dom: JSDOM) {
  const audioSources = [
    ...[...dom.window.document.querySelectorAll("audio")].map((a) =>
      a.getAttribute("src")
    ),
    ...[...dom.window.document.querySelectorAll("source")].map((a) =>
      a.getAttribute("src")
    ),
  ].filter((src): src is string => !!src && src.endsWith(".mp3"));

  let audioTranscriptions: string[] = [];
  for (const src0 of audioSources) {
    let src = buildFullUrl(src0);
    const fileName = "temp_audio.mp3";
    try {
      const audioBuf = await axios
        .get(src, { responseType: "arraybuffer" })
        .then((r) => Buffer.from(r.data));
      await fs.writeFile(fileName, audioBuf);

      // Transkrypcja przez Whisper API
      const transcription = await openai.audio.transcriptions.create({
        file: createReadStream(fileName) as any,
        model: "whisper-1",
        response_format: "text",
        language: "pl",
      });
      audioTranscriptions.push(transcription as string);
      await fs.unlink(fileName);
    } catch (e) {
      audioTranscriptions.push(`(Nie udało się pobrać lub transkrybować audio: ${src})`);
    }
  }
  return audioTranscriptions;
}

// Budowanie pliku Markdown
function buildMarkdown(text: string, images: string[], audios: string[]) {
  let md = `# Tekst artykułu\n\n${text}\n\n`;
  md += `# Opisy obrazów\n\n${images
    .map((desc, i) => `- ${desc}`)
    .join("\n")}\n\n`;
  md += `# Transkrypcje dźwięków\n\n${audios
    .map((desc, i) => `- ${desc}`)
    .join("\n")}\n`;
  return md;
}

// Ekstrakcja czystego tekstu z HTML
function extractTextFromHtml(dom: JSDOM) {
  dom.window.document
    .querySelectorAll("script, style, nav, footer")
    .forEach((el) => el.remove());
  const main =
    dom.window.document.querySelector("main") || dom.window.document.body;
  return main.textContent?.replace(/\s+/g, " ").trim() || "";
}

// Generowanie odpowiedzi na pytania przez GPT
async function generateAnswersWithGpt(
  markdown: string,
  questions: Record<string, string>
) {
  const prompt = `Poniżej znajduje się połączony tekst artykułu naukowego, opisy obrazów oraz transkrypcje nagrań audio. Odpowiedz krótko na każde pytanie z listy – każda odpowiedź w 1 zdaniu. 
Podaj odpowiedzi jako obiekt JSON { "01": "...", "02": "...", ... }.

--- Pytania:
${Object.entries(questions)
  .map(([id, q]) => `${id}: ${q}`)
  .join("\n")}

--- Artykuł:
${markdown}`;

  const resp = await openai.chat.completions.create({
    model: "gpt-4o",
    messages: [{ role: "user", content: prompt }],
    response_format: { type: "json_object" },
    max_tokens: 1000,
    temperature: 0,
  });
  const ansText = resp.choices[0].message.content!;
  return JSON.parse(ansText);
}

// Wysyłka raportu do centrali
async function sendReport(answers: Record<string, string>) {
  const payload = {
    task: "arxiv",
    apikey: C3NTRALA_API_KEY,
    answer: answers,
  };
  const res = await axios.post(`${BASE}/report`, payload, {
    headers: { "Content-Type": "application/json" },
  });
  console.log("Odpowiedź centrali:", res.data);
}

// GŁÓWNA FUNKCJA
async function main() {
  // 1. Pobierz dane
  const html = await fetchArticle();
  const dom = new JSDOM(html);

  // 2. Tekst główny
  const text = extractTextFromHtml(dom);

  // 3. Opisy obrazów (Vision)
  const imageDescs = await extractImagesAndDescribe(dom);

  // 4. Transkrypcje audio (Whisper)
  const audioTranscriptions = await extractAudio(dom);

  // 5. Zbuduj markdown
  const md = buildMarkdown(text, imageDescs, audioTranscriptions);
  await fs.writeFile("arxiv_full.md", md, "utf8");
  console.log("Markdown zapisany!");

  // 6. Pobierz pytania
  const questionsRaw = await fetchQuestions();
  const questions = Object.fromEntries(
    questionsRaw
      .split("\n")
      .filter(Boolean)
      .map((line) => {
        const [id, q] = line.split("=");
        return [id, q];
      })
  );

  // 7. Odpowiedz na pytania (GPT-4o)
  const answers = await generateAnswersWithGpt(md, questions);
  console.log("Odpowiedzi:", answers);

  // 8. Wyślij raport
  await sendReport(answers);
}

main().catch(console.error);
