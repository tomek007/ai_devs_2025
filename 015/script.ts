import * as dotenv from "dotenv";

import axios from 'axios';

dotenv.config();

const API_KEY = process.env.AI_DEVS_KEY || "TWÓJ_KLUCZ_API"; // Uzupełnij lub podaj przez .env
const BASE_URL = 'https://c3ntrala.ag3nts.org';

type User = { id: string, username: string };
type Connection = Record<string, string>; // dynamicznie, bo nie wiemy jak nazywają się kolumny

async function fetchUsers(): Promise<User[]> {
    const res = await axios.post(`${BASE_URL}/apidb`, {
      task: "database",
      apikey: API_KEY,
      query: "SELECT id, username FROM users"
    });
    if (res.data.error && res.data.error !== "OK") {
      throw new Error("Błąd pobierania users: " + res.data.error);
    }
    if (!res.data.reply) {
      throw new Error("Brak pola 'reply' w odpowiedzi API dla users!");
    }
    return res.data.reply as User[];
  }

// Najpierw sprawdź jak wygląda tabela connections
async function detectConnectionsColumns(): Promise<string[]> {
    const res = await axios.post(`${BASE_URL}/apidb`, {
      task: "database",
      apikey: API_KEY,
      query: "SELECT * FROM connections LIMIT 1"
    });
    console.log("API RESPONSE connections sample:", res.data);
  
    if (res.data.error && res.data.error !== "OK") {
      throw new Error("Błąd pobierania connections (sample): " + res.data.error);
    }
    if (!res.data.reply || !Array.isArray(res.data.reply) || res.data.reply.length === 0) {
      throw new Error("Brak przykładowych danych connections!");
    }
    // Zwróć nazwy kluczy
    return Object.keys(res.data.reply[0]);
  }
  

// Pobierz wszystkie połączenia, podając wybrane kolumny
async function fetchConnections(columns: string[]): Promise<Connection[]> {
    const query = `SELECT ${columns.join(", ")} FROM connections`;
    const res = await axios.post(`${BASE_URL}/apidb`, {
      task: "database",
      apikey: API_KEY,
      query
    });
    console.log("API RESPONSE connections:", res.data);
  
    if (res.data.error && res.data.error !== "OK") {
      throw new Error("Błąd pobierania connections: " + res.data.error);
    }
    if (!res.data.reply) {
      throw new Error("Brak pola 'reply' w odpowiedzi API dla connections!");
    }
    return res.data.reply as Connection[];
  }
  

function buildGraph(users: User[], connections: Connection[], connectionKeys: string[]) {
  // Mapowanie id <-> username
  const idToName = new Map<string, string>();
  const nameToId = new Map<string, string>();
  users.forEach(u => {
    idToName.set(u.id, u.username);
    nameToId.set(u.username.toLowerCase(), u.id);
  });

  // Budowa grafu nieskierowanego (bo zadanie nie mówi, że relacje są kierunkowe)
  const graph = new Map<string, Set<string>>();
  for (const conn of connections) {
    const [k1, k2] = connectionKeys;
    const id1 = conn[k1];
    const id2 = conn[k2];
    if (!graph.has(id1)) graph.set(id1, new Set());
    if (!graph.has(id2)) graph.set(id2, new Set());
    graph.get(id1)!.add(id2);
    graph.get(id2)!.add(id1);
  }
  return { graph, idToName, nameToId };
}

function bfsShortestPath(graph: Map<string, Set<string>>, startId: string, endId: string): string[] | null {
  const queue: [string, string[]][] = [[startId, [startId]]];
  const visited = new Set<string>([startId]);
  while (queue.length > 0) {
    const [current, path] = queue.shift()!;
    if (current === endId) return path;
    for (const neighbor of (graph.get(current) || [])) {
      if (!visited.has(neighbor)) {
        visited.add(neighbor);
        queue.push([neighbor, [...path, neighbor]]);
      }
    }
  }
  return null; // nie znaleziono drogi
}

async function main() {
  // Krok 1: Pobierz użytkowników
  const users = await fetchUsers();
  console.log("Users fetched:", users);

  // Krok 2: Sprawdź strukturę connections
  const connColumns = await detectConnectionsColumns();
  console.log("Detected connections columns:", connColumns);

  // Oczekujemy 2 kolumn z id użytkowników
  if (connColumns.length < 2) {
    throw new Error("Nie wykryto odpowiednich kolumn w connections!");
  }
  // Jeśli jest więcej, wybierz tylko pierwsze dwie (zakładamy, że to one)
  const connKeys = connColumns.slice(0, 2);

  // Krok 3: Pobierz wszystkie połączenia
  const connections = await fetchConnections(connKeys);

  // Krok 4: Zbuduj graf
  const { graph, idToName, nameToId } = buildGraph(users, connections, connKeys);

  // Krok 5: BFS od Rafała do Barbary
  const startName = "Rafał";
  const endName = "Barbara";
  const startId = nameToId.get(startName.toLowerCase());
  const endId = nameToId.get(endName.toLowerCase());

  if (!startId || !endId) {
    throw new Error("Nie znaleziono Rafała lub Barbary w bazie!");
  }

  const pathIds = bfsShortestPath(graph, startId, endId);
  if (!pathIds) {
    throw new Error("Nie znaleziono ścieżki między Rafałem a Barbarą!");
  }

  // Zamień ścieżkę na listę imion
  const pathNames = pathIds.map(id => idToName.get(id));
  const answer = pathNames.join(',');

  console.log("Najkrótsza ścieżka:", answer);

  // Krok 6: Wyślij raport
  const reportRes = await axios.post(`${BASE_URL}/report`, {
    task: "connections",
    apikey: API_KEY,
    answer
  });

  console.log('Zgłoszono wynik:', reportRes.data);
}

main().catch(err => {
  console.error("Błąd:", err);
});
