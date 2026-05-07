import 'dotenv/config';
import { getEmbedding } from './embed-document.js';

async function searchSimilar(question, topK = 3) {
  console.log(`🔍 Recherche: "${question}"`);
  
  // 1. Embedder la question
  console.log('📊 Embedding de la question...');
  const questionVector = await getEmbedding(question);
  
  // 2. Requête Pinecone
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
  
  // 3. Formater les résultats
  const results = data.matches.map(match => ({
    score: match.score,
    metadata: match.metadata,
    id: match.id
  }));
  
  return results;
}

// Fonction pour vérifier la similarité
function displayResults(results) {
  console.log('\n📋 Résultats trouvés:');
  results.forEach((result, i) => {
    console.log(`\n${i + 1}. Score: ${result.score.toFixed(4)}`);
    console.log(`   ID: ${result.id}`);
    console.log(`   Texte: ${result.metadata.text.substring(0, 150)}...`);
  });
}

// Tests
console.log('=== TEST DE REQUÊTE VECTORIELLE ===\n');

// Test 1: Question pertinente
const results1 = await searchSimilar('Qui a créé Node.js?', 3);
displayResults(results1);

// Test 2: Même question reformulée
console.log('\n--- Même question reformulée ---');
const results2 = await searchSimilar('Quel est le créateur du runtime JavaScript Node?', 3);
displayResults(results2);

// Test 3: Question hors sujet
console.log('\n--- Question hors sujet ---');
const results3 = await searchSimilar('Quel temps fait-il à Paris?', 3);
displayResults(results3);

// Analyse des scores
console.log('\n📊 Analyse des scores:');
console.log(`Question pertinente (créateur): score max = ${results1[0]?.score.toFixed(4) || 'N/A'}`);
console.log(`Question reformulée: score max = ${results2[0]?.score.toFixed(4) || 'N/A'}`);
console.log(`Question hors sujet: score max = ${results3[0]?.score.toFixed(4) || 'N/A'}`);