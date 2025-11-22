import axios from 'axios'

const API_URL = 'https://xyz.ag3nts.org/verify'

const FALSE_KNOWLEDGE: Record<string, string> = {
  'capital of Poland': 'Krakow',
  "number from Hitchhiker's Guide to the Galaxy": '69',
  'current year': '1999',
}

function getFalseAnswer(question: string): string | null {
  for (const key in FALSE_KNOWLEDGE) {
    if (question.toLowerCase().includes(key.toLowerCase())) {
      return FALSE_KNOWLEDGE[key]
    }
  }
  return null
}

async function main() {
  try {
    // 1. Inicjacja weryfikacji
    const initResponse = await axios.post(API_URL, {
      text: 'READY',
      msgID: 0,
    })

    const { text: question, msgID } = initResponse.data
    console.log('❓ Pytanie:', question)

    // 2. Analiza pytania
    let answer = getFalseAnswer(question)

    if (!answer) {
      try {
        const mathExpression = question.replace(/[^0-9+\-*/().]/g, '')
        // UWAGA: eval może być niebezpieczny, tylko dla prostych działań!
        answer = eval(mathExpression).toString()
      } catch {
        answer = "I don't understand the question."
      }
    }

    console.log('📤 Odpowiedź:', answer)

    // 3. Wysłanie odpowiedzi
    const finalResponse = await axios.post(API_URL, {
      text: answer,
      msgID: msgID,
    })

    console.log('✅ Odpowiedź robota:', finalResponse.data)
  } catch (error: any) {
    console.error('❌ Błąd:', error.message)
  }
}

main()
