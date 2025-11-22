import * as cheerio from 'cheerio';
import * as dotenv from 'dotenv';

import TurndownService from 'turndown';
import axios from 'axios';

dotenv.config();

const APIKEY = process.env.AI_DEVS_KEY!;
const OPENAI_API_KEY = process.env.OPENAI_API_KEY!;
const QUESTIONS_URL = `https://c3ntrala.ag3nts.org/data/${APIKEY}/softo.json`;
const BASE_URL = 'https://softo.ag3nts.org';
const REPORT_URL = 'https://c3ntrala.ag3nts.org/report';

type QuestionSet = Record<string, string>;
type AnswerSet = Record<string, string>;

const turndownService = new TurndownService();

async function getQuestions(): Promise<QuestionSet> {
  const res = await axios.get(QUESTIONS_URL);
  return res.data;
}

async function getPageHtml(url: string): Promise<string> {
  const res = await axios.get(url);
  return res.data;
}

function htmlToMarkdown(html: string): string {
  return turndownService.turndown(html);
}

function extractLinks(html: string): { href: string, text: string }[] {
  const $ = cheerio.load(html);
  const links = $('a').map((i, el) => ({
    href: $(el).attr('href') || '',
    text: $(el).text(),
  })).get();
  return links.filter(link =>
    link.href &&
    !link.href.startsWith('javascript:') &&
    !link.href.startsWith('#')
  );
}

async function askLLM(markdown: string, question: string, mode: 'answer' | 'whichlink'): Promise<string> {
  const messages = [];

  if (mode === 'answer') {
    messages.push({
      role: "system",
      content: "Jesteś pomocnym agentem, który wyciąga zwięzłe, konkretne odpowiedzi na podstawie treści stron firm technologicznych. Zwracaj tylko samą odpowiedź – bez żadnych komentarzy, oznaczeń czy ozdobników."
    });
    messages.push({
      role: "user",
      content: `Czy na podstawie poniższej treści możesz udzielić odpowiedzi na pytanie: "${question}"?
      
Treść strony w Markdown:
${markdown}

Jeśli tak, podaj tylko i wyłącznie konkretną, zwięzłą odpowiedź.
Jeśli nie, zwróć pusty string.`
    });
  } else if (mode === 'whichlink') {
    messages.push({
      role: "system",
      content: "Jesteś pomocnym agentem nawigującym po stronach firmowych. Twoim zadaniem jest wskazać link (tekst lub href), który najpewniej prowadzi do odpowiedzi na dane pytanie."
    });
    messages.push({
      role: "user",
      content: `Na podstawie poniższej treści wskaż tekst lub href JEDNEGO linku, który najpewniej prowadzi do odpowiedzi na pytanie: "${question}".
      
Treść strony w Markdown:
${markdown}

Zwróć tylko tekst linku lub href, bez żadnego komentarza i dodatkowych słów.`
    });
  }

  // Call OpenAI API GPT-4.1
  const resp = await axios.post(
    'https://api.openai.com/v1/chat/completions',
    {
      model: "gpt-4-1106-preview", // GPT-4.1 API id
      messages,
      max_tokens: 120,
      temperature: 0.1,
    },
    {
      headers: {
        'Authorization': `Bearer ${OPENAI_API_KEY}`,
        'Content-Type': 'application/json'
      }
    }
  );

  return resp.data.choices?.[0]?.message?.content?.trim() || '';
}

async function findAnswerForQuestion(question: string): Promise<string> {
  const visited = new Set<string>();
  let currentUrl = BASE_URL;
  let steps = 0;
  while (steps < 4) {
    const html = await getPageHtml(currentUrl);
    const markdown = htmlToMarkdown(html);

    // 1. Spróbuj znaleźć odpowiedź
    const answer = await askLLM(markdown, question, 'answer');
    if (answer && answer.length > 0) {
      return answer;
    }

    // 2. Jeśli nie ma, spytaj który link wybrać
    const links = extractLinks(html);
    const whichLink = await askLLM(markdown, question, 'whichlink');
    // Szukaj czy to tekst linku, czy href, czy podtekst
    let selected = links.find(l => l.text.trim() === whichLink.trim() || l.href.trim() === whichLink.trim());
    if (!selected) {
      // Spróbuj przez contains
      selected = links.find(l =>
        l.text.toLowerCase().includes(whichLink.toLowerCase()) ||
        l.href.toLowerCase().includes(whichLink.toLowerCase())
      );
    }
    if (!selected) break; // nie znaleziono linku

    let nextUrl = selected.href.startsWith('http') ? selected.href : (selected.href.startsWith('/') ? BASE_URL + selected.href : BASE_URL + '/' + selected.href);
    if (visited.has(nextUrl)) break;
    visited.add(nextUrl);
    currentUrl = nextUrl;
    steps += 1;
  }
  return '';
}

async function main() {
  const questions = await getQuestions();
  const answers: AnswerSet = {};

  for (const key of Object.keys(questions)) {
    console.log(`Szukam odpowiedzi na: ${key}: ${questions[key]}`);
    answers[key] = await findAnswerForQuestion(questions[key]);
    console.log(`Odpowiedź: ${answers[key]}`);
  }

  // Wyślij raport
  const body = {
    task: 'softo',
    apikey: APIKEY,
    answer: answers,
  };
  const resp = await axios.post(REPORT_URL, body, {headers: {'Content-Type': 'application/json'}});
  console.log("Zgłoszono raport: ", resp.data);
}

main();