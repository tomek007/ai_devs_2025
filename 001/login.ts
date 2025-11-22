import * as cheerio from 'cheerio'

import OpenAI from 'openai'
import axios from 'axios'
import dotenv from "dotenv";
import { writeFileSync } from 'fs'

dotenv.config();



const LOGIN_URL = 'https://xyz.ag3nts.org/'
const CREDENTIALS = {
  username: 'tester',
  password: '574e112a',
}

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
})

async function fetchLoginPage(): Promise<string> {
  const response = await axios.get(LOGIN_URL)
  return response.data
}

function extractQuestion(html: string): string {
  const $ = cheerio.load(html)

  const raw = $('#human-question').html()
  if (!raw) throw new Error('❌ Nie znaleziono elementu #human-question')

  const cleaned = raw
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/Question:/i, '')
    .trim()

  if (cleaned.length === 0) throw new Error('❌ Pytanie jest puste po oczyszczeniu')

  console.log(`❓ Pytanie wyodrębnione: "${cleaned}"`)
  return cleaned
}

async function askOpenAI(question: string): Promise<string> {
  const prompt = `Odpowiedz na pytanie w języku polskim, bez żadnego wyjaśnienia, tylko samą odpowiedź: ${question}`

  const response = await openai.chat.completions.create({
    model: 'gpt-4',
    messages: [{ role: 'user', content: prompt }],
  })

  const content = response.choices[0]?.message?.content?.trim()
  if (!content) throw new Error('❌ Brak odpowiedzi od OpenAI')
  console.log(`✅ Odpowiedź OpenAI: ${content}`)
  return content
}

async function submitForm(answer: string): Promise<string> {
  const payload = new URLSearchParams()
  payload.append('username', CREDENTIALS.username)
  payload.append('password', CREDENTIALS.password)
  payload.append('answer', answer)

  const response = await axios.post(LOGIN_URL, payload.toString(), {
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
  })

  return response.data
}

function extractFlag(html: string): string | null {
  const $ = cheerio.load(html)
  const text = $('body').text()
  const match = text.match(/FLAG-[A-Za-z0-9_-]+/)
  return match ? match[0] : null
}

async function main() {
  try {
    console.log('📥 Pobieranie strony logowania...')
    const html = await fetchLoginPage()
    writeFileSync(require('path').join(__dirname, 'page.html'), html) // debug

    const question = extractQuestion(html)

    console.log('🤖 Wysyłanie pytania do OpenAI...')
    const answer = await askOpenAI(question)

    console.log('📤 Wysyłanie formularza logowania...')
    const responseHtml = await submitForm(answer)
    writeFileSync(require('path').join(__dirname, 'result.html'), responseHtml) // debug

    console.log('\n🎯 Odpowiedź serwera:')
    console.log(responseHtml)

    const flag = extractFlag(responseHtml)
    if (flag) {
      console.log(`🏁 ZNALEZIONA FLAGA: ${flag}`)
      // Można dodać tu kod do zgłoszenia do centrali.
    } else {
      console.log('⚠️ Flaga nie została znaleziona.')
    }

  } catch (error: any) {
    console.error('❌ Błąd:', error.message)
  }
}

main()
