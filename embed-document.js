import 'dotenv/config';

// Fonction d'embedding via Mistral
export async function getEmbedding(text) {
  const response = await fetch('https://api.mistral.ai/v1/embeddings', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${process.env.MISTRAL_API_KEY}`
    },
    body: JSON.stringify({
      model: 'mistral-embed',
      input: text
    })
  });
  
  const data = await response.json();
  return data.data[0].embedding;
}

// Découpage simple du texte
export function simpleChunk(text, maxWords = 50) {
  const sentences = text.split(/[.!?]+/);
  const chunks = [];
  let currentChunk = '';
  
  for (const sentence of sentences) {
    const trimmed = sentence.trim();
    if (trimmed.length === 0) continue;
    
    const wordCount = currentChunk.split(/\s+/).length;
    const newWordCount = trimmed.split(/\s+/).length;
    
    if (wordCount + newWordCount <= maxWords) {
      currentChunk += (currentChunk ? ' ' : '') + trimmed;
    } else {
      if (currentChunk) chunks.push(currentChunk);
      currentChunk = trimmed;
    }
  }
  
  if (currentChunk) chunks.push(currentChunk);
  return chunks;
}

// Upsert dans Pinecone
export async function upsertChunks(chunks, sourceName = 'document') {
  const vectors = [];
  
  for (let i = 0; i < chunks.length; i++) {
    console.log(`🔢 Embedding chunk ${i + 1}/${chunks.length}...`);
    const embedding = await getEmbedding(chunks[i]);
    
    vectors.push({
      id: `${sourceName}-chunk-${i}`,
      values: embedding,
      metadata: {
        text: chunks[i],
        source: sourceName,
        chunk_index: i
      }
    });
  }
  
  const url = `${process.env.PINECONE_INDEX_HOST}/vectors/upsert`;
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Api-Key': process.env.PINECONE_API_KEY,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ vectors })
  });
  
  const result = await response.json();
  return { upsertedCount: vectors.length, result };
}

// Exemple d'utilisation
const sampleDocument = `
Node.js est un environnement d'exécution JavaScript côté serveur, créé par Ryan Dahl en 2009.
Il utilise le moteur V8 de Google Chrome pour exécuter du JavaScript hors du navigateur.
Node.js est particulièrement performant pour les applications I/O-intensives comme les serveurs web.
En 2024, la version LTS la plus récente est Node.js 20.x.
Ryan Dahl a également créé Deno, un autre runtime JavaScript, en 2018.
`;

console.log('📄 Document original:', sampleDocument);
console.log('\n🔪 Découpage en chunks...');
const chunks = simpleChunk(sampleDocument, 30);
console.log('Chunks créés:', chunks.length);
chunks.forEach((chunk, i) => {
  console.log(`  Chunk ${i}: ${chunk.substring(0, 50)}...`);
});

console.log('\n💾 Upsert dans Pinecone...');
const result = await upsertChunks(chunks, 'nodejs-doc');
console.log('✅ Résultat:', result);