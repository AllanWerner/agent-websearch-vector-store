import 'dotenv/config';
import { callLLM } from './llm.js';

// Outils (identiques à phase3)
const calculateTool = {
  type: 'function',
  function: {
    name: 'calculate',
    description: 'Évalue une expression mathématique.',
    parameters: {
      type: 'object',
      properties: {
        expression: { type: 'string', description: 'Expression à calculer' }
      },
      required: ['expression']
    }
  }
};

function calculate({ expression }) {
  try {
    const result = eval(expression);
    return { result };
  } catch {
    return { error: 'Expression invalide' };
  }
}

const weatherTool = {
  type: 'function',
  function: {
    name: 'get_weather',
    description: 'Récupère la météo pour une ville.',
    parameters: {
      type: 'object',
      properties: {
        city: { type: 'string', description: 'Nom de la ville' }
      },
      required: ['city']
    }
  }
};

async function get_weather({ city }) {
  const url = `https://wttr.in/${encodeURIComponent(city)}?format=j1`;
  const response = await fetch(url);
  if (!response.ok) return { error: `Météo indisponible pour ${city}` };
  const data = await response.json();
  const current = data.current_condition[0];
  return {
    city,
    temperature_c: parseFloat(current.temp_C),
    description: current.weatherDesc[0].value
  };
}

const searchTool = {
  type: 'function',
  function: {
    name: 'web_search',
    description: 'Recherche des informations sur le web.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Requête de recherche' }
      },
      required: ['query']
    }
  }
};

async function web_search({ query }) {
  const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1`;
  const response = await fetch(url, { headers: { 'User-Agent': 'Educational Agent' } });
  const data = await response.json();
  if (data.RelatedTopics && data.RelatedTopics.length > 0) {
    return data.RelatedTopics.filter(t => t.Text).slice(0, 3).map(t => t.Text.substring(0, 300));
  }
  return data.AbstractText ? [data.AbstractText.substring(0, 300)] : ['Aucun résultat'];
}

// Historique de conversation PERSISTANT
let conversationHistory = [
  { 
    role: 'system', 
    content: 'Tu es un assistant avec des outils. Souviens-toi des messages précédents. Réponds directement si la réponse est dans ta mémoire.' 
  }
];

async function chatWithAgent(userMessage) {
  console.log(`\n👤 Utilisateur: ${userMessage}`);
  
  // Ajouter le message utilisateur à l'historique
  conversationHistory.push({ role: 'user', content: userMessage });
  
  const tools = [calculateTool, weatherTool, searchTool];
  const toolFunctions = { calculate, get_weather, web_search };
  
  let iterations = 0;
  const MAX_ITERATIONS = 10;

  while (iterations < MAX_ITERATIONS) {
    iterations++;
    console.log(`\n[Tour ${iterations}]`);

    const response = await callLLM(conversationHistory, tools, 'auto');
    conversationHistory.push(response.message);

    if (response.finish_reason === 'stop') {
      const finalAnswer = response.message.content;
      console.log(`\n🤖 Assistant: ${finalAnswer}`);
      return finalAnswer;
    }

    if (response.finish_reason === 'tool_calls') {
      for (const toolCall of response.message.tool_calls) {
        const fn = toolFunctions[toolCall.function.name];
        const args = JSON.parse(toolCall.function.arguments);
        
        console.log(`📞 Appel de ${toolCall.function.name}`);
        const result = await fn(args);
        
        conversationHistory.push({
          role: 'tool',
          tool_call_id: toolCall.id,
          content: JSON.stringify(result)
        });
      }
    }
  }
  
  return "Délai d'exécution dépassé";
}

// Tests de conversation
console.log('=== TEST DE MÉMOIRE ===\n');

await chatWithAgent('Quelle est la météo à Paris ?');
await chatWithAgent('Et à Lyon ?');
await chatWithAgent('Compare les deux températures.');
await chatWithAgent('Raconte-moi une blague');
await chatWithAgent('Combien font 2 puissance 10 ?');