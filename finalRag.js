import 'dotenv/config';
import { callLLM } from './llm.js';
import { getEmbedding } from './embed-document.js';

// ========== OUTILS TRACK A ==========

function calculate({ expression }) {
  try {
    // Remplacer ^ par ** pour la puissance
    const sanitizedExpression = expression.replace(/\^/g, '**');
    const result = eval(sanitizedExpression);
    if (typeof result !== 'number') throw new Error();
    return { result };
  } catch (error) {
    return { error: 'Expression invalide' };
  }
}

async function get_weather({ city }) {
  const url = `https://wttr.in/${encodeURIComponent(city)}?format=j1`;
  const response = await fetch(url);
  if (!response.ok) return { error: `Météo indisponible pour ${city}` };
  const data = await response.json();
  const current = data.current_condition[0];
  return { 
    city, 
    temperature_c: parseFloat(current.temp_C), 
    feels_like_c: parseFloat(current.FeelsLikeC),
    description: current.weatherDesc[0].value,
    humidity: current.humidity + '%',
    wind_kmph: current.windspeedKmph
  };
}

async function web_search({ query }) {
  const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`;
  const response = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Educational Project)' }
  });
  
  const data = await response.json();
  
  if (data.RelatedTopics && data.RelatedTopics.length > 0) {
    const results = data.RelatedTopics
      .filter(t => t.Text)
      .slice(0, 5)
      .map(t => ({ text: t.Text.substring(0, 500), url: t.FirstURL }));
    
    if (results.length > 0) return results;
  }
  
  if (data.AbstractText) {
    return [{ text: data.AbstractText.substring(0, 500), url: data.AbstractURL }];
  }
  
  return { message: 'Aucun résultat trouvé.' };
}

// ========== OUTIL TRACK B (RAG) ==========

async function rag_search({ query }) {
  console.log(`[RAG] Recherche dans base privée: "${query}"`);
  
  try {
    const questionVector = await getEmbedding(query);
    
    const url = `${process.env.PINECONE_INDEX_HOST}/query`;
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Api-Key': process.env.PINECONE_API_KEY,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        vector: questionVector,
        topK: 3,
        includeMetadata: true
      })
    });
    
    const data = await response.json();
    
    if (!data.matches || data.matches.length === 0) {
      return { results: [], message: 'Aucune information trouvée dans la base privée.' };
    }
    
    const chunks = data.matches.map(match => ({
      text: match.metadata.text,
      score: match.score,
      source: match.metadata.source
    }));
    
    return { results: chunks, source: 'private_knowledge_base' };
  } catch (error) {
    console.error('Erreur RAG:', error);
    return { results: [], error: 'Erreur lors de la recherche dans la base privée.' };
  }
}

// ========== DÉFINITIONS DES OUTILS (JSON Schema) ==========

const tools = [
  {
    type: 'function',
    function: {
      name: 'calculate',
      description: 'Calcule une expression mathématique. À utiliser pour tous les calculs arithmétiques.',
      parameters: {
        type: 'object',
        properties: {
          expression: { 
            type: 'string', 
            description: "Expression à calculer. Exemple: '2^10' ou '(15 * 4) / 3'"
          }
        },
        required: ['expression']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'get_weather',
      description: 'Donne la météo actuelle pour une ville. Utiliser quand on demande la température, les conditions climatiques.',
      parameters: {
        type: 'object',
        properties: {
          city: { 
            type: 'string', 
            description: "Nom de la ville (ex: 'Paris', 'London', 'Tokyo')"
          }
        },
        required: ['city']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'web_search',
      description: 'Recherche des informations publiques et récentes sur le web. Utiliser pour des faits actuels, actualités, informations non disponibles dans la base privée.',
      parameters: {
        type: 'object',
        properties: {
          query: { 
            type: 'string', 
            description: 'Requête de recherche web'
          }
        },
        required: ['query']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'rag_search',
      description: "Recherche dans la base de connaissances privée (documentation interne, données propriétaires). Utiliser pour les questions sur l'entreprise, les produits internes, la documentation technique privée.",
      parameters: {
        type: 'object',
        properties: {
          query: { 
            type: 'string', 
            description: 'Question sur les données internes'
          }
        },
        required: ['query']
      }
    }
  }
];

const toolFunctions = { 
  calculate, 
  get_weather, 
  web_search, 
  rag_search 
};

// ========== AGENT FINAL AVEC MÉMOIRE ==========

let conversationHistory = [
  {
    role: 'system',
    content: `Tu es un agent IA puissant avec 4 capacités:

1. calculate - pour les calculs mathématiques. Exemple: "2^10" ou "15 * 4"
2. get_weather - pour la météo en temps réel d'une ville
3. web_search - pour chercher des informations publiques et récentes sur le web
4. rag_search - pour interroger la base de connaissances privée de l'entreprise

RÈGLES IMPORTANTES:
- Pour les calculs: TOUJOURS utiliser calculate, ne jamais inventer de résultat
- Pour la météo: TOUJOURS utiliser get_weather
- Pour des faits récents ou des informations publiques: utiliser web_search
- Pour la documentation interne ou données propriétaires: utiliser rag_search
- Si tu n'es pas sûr, privilégie web_search ou rag_search plutôt que de répondre de mémoire
- Tu peux chaîner plusieurs outils si nécessaire (ex: chercher + calculer)
- Cite tes sources quand c'est pertinent

Tu es un assistant concis et précis.`
  }
];

async function agentChat(userMessage) {
  console.log(`\n${'='.repeat(60)}`);
  console.log(`👤 UTILISATEUR: ${userMessage}`);
  console.log(`${'='.repeat(60)}`);
  
  // Ajouter le message utilisateur à l'historique
  conversationHistory.push({ role: 'user', content: userMessage });
  
  let iterations = 0;
  const MAX_ITERATIONS = 10;
  
  while (iterations < MAX_ITERATIONS) {
    iterations++;
    console.log(`\n🔄 Tour agent ${iterations}/${MAX_ITERATIONS}`);
    
    const response = await callLLM(conversationHistory, tools, 'auto');
    
    // Ajouter la réponse du modèle à l'historique
    conversationHistory.push(response.message);
    
    // Si le modèle a fini, retourner la réponse
    if (response.finish_reason === 'stop') {
      console.log(`\n${'='.repeat(60)}`);
      console.log(`🤖 AGENT: ${response.message.content}`);
      console.log(`${'='.repeat(60)}`);
      return response.message.content;
    }
    
    // Si le modèle veut appeler des outils
    if (response.finish_reason === 'tool_calls') {
      console.log(`\n🔧 Appels d'outils détectés:`);
      
      for (const toolCall of response.message.tool_calls) {
        const fn = toolFunctions[toolCall.function.name];
        const args = JSON.parse(toolCall.function.arguments);
        
        console.log(`   📞 ${toolCall.function.name}(${JSON.stringify(args)})`);
        
        try {
          const result = await fn(args);
          console.log(`   ✅ Résultat reçu`);
          
          conversationHistory.push({
            role: 'tool',
            tool_call_id: toolCall.id,
            content: JSON.stringify(result)
          });
        } catch (error) {
          console.log(`   ❌ Erreur: ${error.message}`);
          conversationHistory.push({
            role: 'tool',
            tool_call_id: toolCall.id,
            content: JSON.stringify({ error: error.message })
          });
        }
      }
    }
  }
  
  const errorMsg = "Délai d'exécution dépassé. L'agent n'a pas pu répondre.";
  console.log(`\n❌ ${errorMsg}`);
  return errorMsg;
}

async function resetConversation() {
  conversationHistory = [conversationHistory[0]]; // Garde seulement le system prompt
  console.log('\n🔄 Conversation réinitialisée !\n');
}

async function showHistory() {
  console.log('\n📜 HISTORIQUE DE CONVERSATION:');
  console.log('-'.repeat(60));
  conversationHistory.forEach((msg, i) => {
    if (msg.role === 'system') return;
    const preview = msg.content ? msg.content.substring(0, 100) : '[tool call]';
    console.log(`${i}. ${msg.role}: ${preview}...`);
  });
  console.log('-'.repeat(60));
}

// ========== FONCTION POUR PEUPLER LA BASE RAG ==========

async function populateRAGDatabase() {
  const privateDocs = `
DOCUMENTATION INTERNE - PROJET AGENT WEBSEARCH

Le projet Agent Websearch a été lancé en janvier 2025 par l'équipe IA.
Les objectifs principaux sont:
- Créer un agent capable d'utiliser des outils (calculatrice, météo, web search)
- Implémenter un système RAG avec Pinecone pour la recherche dans les documents privés
- Développer une boucle agentique complète avec mémoire de conversation

ARCHITECTURE TECHNIQUE:
- Backend: Node.js avec modules ES
- LLM: Mistral AI (API)
- Vector store: Pinecone (dimension 1024, métrique cosine)
- Embeddings: mistral-embed
- APIs externes: wttr.in (météo), DuckDuckGo (web search)

ÉQUIPE PROJET:
- Lead technique: Marie Dubois
- Développeurs: Thomas Martin, Sophie Chen
- Data scientist: Ahmed Benali

CONTRAINTES DE SÉCURITÉ:
- Tous les appels d'outils doivent être validés avant exécution
- La boucle agentique doit avoir une limite de 10 itérations max
- Les données sensibles ne doivent jamais être logguées

VERSIONS:
- v1.0.0: 15 janvier 2025 - Agent calculatrice + météo
- v1.1.0: 1er février 2025 - Ajout web search
- v1.2.0: 15 février 2025 - Intégration RAG avec Pinecone
- v2.0.0: (prévu mars 2025) - Support multi-utilisateurs
`;

  console.log('\n📚 PEUPLEMENT DE LA BASE RAG...');
  
  const { simpleChunk, upsertChunks } = await import('./embed-document.js');
  const chunks = simpleChunk(privateDocs, 60);
  console.log(`📄 Document découpé en ${chunks.length} chunks`);
  
  const result = await upsertChunks(chunks, 'private-docs');
  console.log(`✅ ${result.upsertedCount} vecteurs ajoutés à Pinecone\n`);
}

// ========== TESTS DE L'AGENT COMPLET ==========

async function runTests() {
  console.log('\n' + '🌟'.repeat(30));
  console.log('TEST DE L\'AGENT COMPLET (TRACK A + B)');
  console.log('🌟'.repeat(30));
  
  // Peupler la base RAG au démarrage
  await populateRAGDatabase();
  
  // Test 1: Calcul simple (outil calculate)
  await agentChat('Combien font 15 au carré ?');
  
  // Test 2: Météo (outil get_weather)
  await agentChat('Quel temps fait-il à Paris ?');
  
  // Test 3: Recherche web (outil web_search)
  await agentChat('Qui a remporté le dernier tournoi de Roland-Garros ?');
  
  // Test 4: RAG - documentation privée
  await agentChat('Quels sont les objectifs principaux du projet Agent Websearch ?');
  
  // Test 5: RAG - équipe
  await agentChat('Qui sont les développeurs sur ce projet ?');
  
  // Test 6: Question sans outil (réponse directe)
  await agentChat('Raconte-moi une blague courte.');
  
  // Test 7: Chaînage d'outils
  await agentChat('Quelle est la température à New York en ce moment et convertis-la en Fahrenheit ?');
  
  // Afficher l'historique
  await showHistory();
}

// ========== INTERACTIF  ==========

async function interactiveMode() {
  console.log('\n' + '🌟'.repeat(30));
  console.log('AGENT MULTI-OUTILS AVEC RAG');
  console.log('🌟'.repeat(30));
  console.log('\nCommandes:');
  console.log('  - Poser une question normalement');
  console.log('  - taper "reset" pour réinitialiser la conversation');
  console.log('  - taper "history" pour voir l\'historique');
  console.log('  - taper "exit" pour quitter\n');
  
  await populateRAGDatabase();
  
  const readline = require('readline');
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
  });
  
  const askQuestion = () => {
    rl.question('\n💬 Vous: ', async (input) => {
      if (input.toLowerCase() === 'exit') {
        console.log('👋 Au revoir !');
        rl.close();
        return;
      }
      
      if (input.toLowerCase() === 'reset') {
        await resetConversation();
        askQuestion();
        return;
      }
      
      if (input.toLowerCase() === 'history') {
        await showHistory();
        askQuestion();
        return;
      }
      
      await agentChat(input);
      askQuestion();
    });
  };
  
  askQuestion();
}

// Exécution
if (process.argv.includes('--interactive')) {
  await interactiveMode();
} else {
  await runTests();
}