require('dotenv').config();
const fs = require('fs');
const axios = require('axios');
const { OpenAI } = require('openai');

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

const model = "ft:gpt-4.1-mini-2025-04-14:personal:aidevs:BeMLSBru";
const CENTRAL_API_KEY = process.env.C3NTRALA_API_KEY; // <--- Uzupełnij swoim kluczem do centrali!

// Wczytaj linie z pliku verify.txt
const lines = fs.readFileSync('./017/lab_data/verify.txt', 'utf-8').split('\n').filter(Boolean);

async function validateLines() {
  const validIds = [];

  for (const line of lines) {
    const id = line.substring(0, 2);

    // Zapytanie w stylu fine-tuningu
    const completion = await openai.chat.completions.create({
      model,
      messages: [
        { role: 'system', content: 'validate data' },
        { role: 'user', content: line }
      ],
      max_tokens: 1,
      temperature: 0,
    });

    const answer = completion.choices[0].message.content.trim();
    if (answer === '1' || answer.toLowerCase() === 'true') {
      validIds.push(id);
    }
  }

  return validIds;
}

async function sendToCentral(answerIds: any) {
  const payload = {
    task: "research",
    apikey: CENTRAL_API_KEY,
    answer: answerIds
  };

  try {
    const response = await axios.post(
      "https://c3ntrala.ag3nts.org/report",
      payload,
      { headers: { 'Content-Type': 'application/json' } }
    );
    console.log('Wysłano! Odpowiedź serwera:', response.data);
  } catch (err: any) {
    console.error('Błąd przy wysyłce:', err.response ? err.response.data : err);
  }
}

validateLines().then(answerIds => {
  console.log("Poprawne ID:", answerIds);
  sendToCentral(answerIds);
});
