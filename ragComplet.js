import 'dotenv/config';
import { callLLM } from './llm.js';
import { getEmbedding } from './embed-document.js';

async function searchSimilar(question, topK = 3) {
  const questionVector = await getEmbedding(question);
  
  const url = `${process.env.PINECONE_INDEX_HOST}/query`;
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Api-Key': process.env.PINECONE_API_KEY,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      vector: questionVector,
      topK: topK,
      includeMetadata: true
    })
  });
  
  const data = await response.json();
  
  return data.matches.map(match => ({
    score: match.score,
    text: match.metadata.text,
    source: match.metadata.source
  }));
}

async function ragQuery(question) {
  console.log(`\n🔍 Question: ${question}`);
  
  // 1. Retrieval - trouver les chunks pertinents
  console.log('📚 Recherche dans Pinecone...');
  const relevantChunks = await searchSimilar(question, 3);
  
  if (!relevantChunks.length) {
    return "Désolé, je n'ai pas trouvé d'informations pertinentes dans la base de connaissances.";
  }
  
  console.log(`✅ ${relevantChunks.length} chunks trouvés`);
  relevantChunks.forEach((chunk, i) => {
    console.log(`   Score ${i + 1}: ${chunk.score.toFixed(4)}`);
  });
  
  // 2. Augmentation - construire le contexte
  const context = relevantChunks
    .map(chunk => chunk.text)
    .join('\n\n---\n\n');
  
  // 3. Génération - appeler le LLM avec le contexte
  const messages = [
    {
      role: 'system',
      content: `Tu es un assistant qui répond uniquement à partir du contexte fourni.
      Si la réponse n'est pas dans le contexte, dis-le clairement.
      Cite les passages pertinents du contexte.`
    },
    {
      role: 'user',
      content: `Contexte:\n${context}\n\n---\n\nQuestion: ${question}\n\nRéponds uniquement en utilisant les informations du contexte ci-dessus.`
    }
  ];
  
  console.log('🤖 Génération de la réponse...');
  const response = await callLLM(messages);
  
  return response.message.content;
}

// Fonction pour peupler la base avec un document de test
async function populateTestData() {
  const testDoc = `
Node.js a été créé par Ryan Dahl en 2009. Le développement a commencé après que Dahl se soit inspiré de GEvent pour Python.
Le moteur V8, développé par Google, permet à Node.js d'exécuter du JavaScript rapidement.
Les principales caractéristiques de Node.js incluent:
- Architecture asynchrone et non-bloquante
- Boucle d'événements pour la concurrence
- npm (Node Package Manager) pour la gestion des paquets
Node.js est utilisé par des entreprises comme Netflix, LinkedIn, et Uber pour leurs applications backend.
La fondation OpenJS gère maintenant le projet Node.js.
  `;
  
  const { simpleChunk, upsertChunks } = await import('./embed-document.js');
  const chunks = simpleChunk(testDoc, 40);
  await upsertChunks(chunks, 'test-doc');
  console.log('✅ Base de données peuplée avec le document de test\n');
}

// Tests du RAG
console.log('=== TEST RAG COMPLET ===\n');

// Peupler la base (à faire une fois)
await populateTestData();

// Tests
const questions = [
  'Qui a créé Node.js?',
  'Quand Node.js a-t-il été créé?',
  'Quel moteur JavaScript utilise Node.js?',
  'Quelles entreprises utilisent Node.js?'
];

for (const question of questions) {
  const answer = await ragQuery(question);
  console.log(`\n💡 Réponse: ${answer}`);
  console.log('---');
}