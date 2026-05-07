import 'dotenv/config';

async function getIndexInfo() {
  const indexName = process.env.PINECONE_INDEX_NAME;
  const url = `https://api.pinecone.io/indexes/${indexName}`;
  
  const response = await fetch(url, {
    method: 'GET',
    headers: {
      'Api-Key': process.env.PINECONE_API_KEY,
      'Content-Type': 'application/json'
    }
  });
  
  if (!response.ok) {
    throw new Error(`Erreur API Pinecone: ${response.status}`);
  }
  
  const data = await response.json();
  
  return {
    name: data.name,
    dimension: data.dimension,
    metric: data.metric,
    status: data.status,
    host: data.host
  };
}

async function testConnection() {
  try {
    const info = await getIndexInfo();
    console.log('✅ Index connecté avec succès !');
    console.log('📊 Informations:', info);
    return true;
  } catch (error) {
    console.error('❌ Erreur de connexion:', error.message);
    return false;
  }
}

// Exécution
const connected = await testConnection();
if (connected) {
  console.log(`\n🎉 Prêt à utiliser l'index: ${process.env.PINECONE_INDEX_NAME}`);
}