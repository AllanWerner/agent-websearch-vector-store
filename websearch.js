import 'dotenv/config';
import { callLLM } from './llm.js';

// Outil calculate (identique)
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

// Outil météo (identique)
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
    feels_like_c: parseFloat(current.FeelsLikeC),
    description: current.weatherDesc[0].value
  };
}

// Outil websearch
const searchTool = {
  type: 'function',
  function: {
    name: 'web_search',
    description: 'Recherche des informations récentes sur le web. Utiliser pour des faits actuels, des événements récents, des prix, des données en temps réel.',
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'La requête de recherche, en anglais pour de meilleurs résultats'
        }
      },
      required: ['query']
    }
  }
};

async function web_search({ query }) {
  const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`;
  const response = await fetch(url, {
    headers: { 'User-Agent': 'Educational Project Agent/1.0' }
  });
  
  const data = await response.json();
  
  // Chercher dans RelatedTopics
  if (data.RelatedTopics && data.RelatedTopics.length > 0) {
    const results = data.RelatedTopics
      .filter(t => t.Text)
      .slice(0, 5)
      .map(t => ({ text: t.Text.substring(0, 500), url: t.FirstURL }));
    
    if (results.length > 0) return results;
  }
  
  // Fallback sur AbstractText
  if (data.AbstractText) {
    return [{ text: data.AbstractText.substring(0, 500), url: data.AbstractURL }];
  }
  
  return { message: 'Aucun résultat trouvé.' };
}

async function runAgent(tools, toolFunctions, userMessage) {
  const messages = [
    { 
      role: 'system', 
      content: 'Tu es un assistant avec des outils. Tu peux calculer, donner la météo, et chercher sur le web. Choisis l\'outil le plus approprié.' 
    },
    { role: 'user', content: userMessage }
  ];

  let iterations = 0;
  const MAX_ITERATIONS = 10;

  while (iterations < MAX_ITERATIONS) {
    iterations++;
    console.log(`\n[Tour ${iterations}]`);

    const response = await callLLM(messages, tools, 'auto');
    messages.push(response.message);

    if (response.finish_reason === 'stop') {
      return response.message.content;
    }

    if (response.finish_reason === 'tool_calls') {
      for (const toolCall of response.message.tool_calls) {
        const fn = toolFunctions[toolCall.function.name];
        const args = JSON.parse(toolCall.function.arguments);
        
        console.log(`📞 Appel de ${toolCall.function.name} avec:`, args);
        const result = await fn(args);
        console.log(`📦 Résultat:`, result);
        
        messages.push({
          role: 'tool',
          tool_call_id: toolCall.id,
          content: JSON.stringify(result)
        });
      }
    }
  }
  
  return "Délai d'exécution dépassé";
}

// Exécution
const tools = [calculateTool, weatherTool, searchTool];
const toolFunctions = { calculate, get_weather, web_search };

const result = await runAgent(tools, toolFunctions, 'Quelle est la dernière version de Node.js, et combien de jours se sont écoulés depuis le 1er janvier 2024 ?');
console.log('\n✅ Réponse finale:', result);