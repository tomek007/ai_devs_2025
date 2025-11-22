import { OpenAI } from 'openai'
import axios from 'axios'
import dotenv from "dotenv";
import fs from 'fs/promises'
import path from 'path'
dotenv.config();


const apiKey = process.env.OPENAI_API_KEY
const inputPath = path.join(__dirname, 'json.txt.json')
const outputPath = path.join(__dirname, 'fixed_output.json')

const openai = new OpenAI({ apiKey })

async function correctMathAndTestAnswers() {
  const raw = await fs.readFile(inputPath, 'utf-8')
  const json = JSON.parse(raw)

  for (const entry of json['test-data']) {
    const q = entry.question
    const match = q.match(/^(\d+)\s*\+\s*(\d+)$/)
    if (match) {
      const num1 = parseInt(match[1])
      const num2 = parseInt(match[2])
      const expected = num1 + num2
      if (entry.answer !== expected) {
        console.log(`Fixing: ${q} from ${entry.answer} to ${expected}`)
        entry.answer = expected
      }
    }

    if (entry.test && entry.test.a === '???') {
      const question = entry.test.q
      console.log(`Asking LLM: ${question}`)
      try {
        const res = await openai.chat.completions.create({
          model: 'gpt-4o',
          messages: [
            {
              role: 'user',
              content: `Please answer the following question directly: ${question}`
            }
          ],
          temperature: 0.2,
        })
        const answer = res.choices[0].message?.content?.trim()
        if (answer) entry.test.a = answer
      } catch (err) {
        console.error('OpenAI error:', err)
      }
    }
  }

  // Inject API key into the modified JSON root
  json.apikey = process.env.AI_DEVS_KEY

  // Wrap in required submission payload format
  const payload = {
    task: "JSON",
    apikey: process.env.AI_DEVS_KEY,
    answer: json
  }

  await fs.writeFile(outputPath, JSON.stringify(payload, null, 2))
  console.log(`✅ Payload ready. Posting to https://c3ntrala.ag3nts.org/report`)

  try {
    const response = await axios.post('https://c3ntrala.ag3nts.org/report', payload, {
      headers: {
        'Content-Type': 'application/json'
      }
    })
    console.log('✅ Report successfully submitted:', response.data)
  } catch (err:any) {
    console.error('❌ Submission failed:', err.response?.data || err.message)
  }
}

correctMathAndTestAnswers()
