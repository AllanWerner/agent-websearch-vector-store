import 'dotenv/config';
import { callLLM } from './llm.js';

// Outil calculate (identique à phase1)
const calculateTool = {
  type: 'function',
  function: {
    name: 'calculate',
    description: 'Évalue une expression mathématique et retourne le résultat numérique.',
    parameters: {
      type: 'object',
      properties: {
        expression: {
          type: 'string',
          description: "L'expression à calculer"
        }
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

// Outil météo
const weatherTool = {
  type: 'function',
  function: {
    name: 'get_weather',
    description: 'Récupère la météo actuelle pour une ville donnée. Utiliser quand on parle de météo, température, conditions climatiques.',
    parameters: {
      type: 'object',
      properties: {
        city: {
          type: 'string',
          description: "Le nom de la ville, en anglais de préférence (ex: 'Paris', 'London', 'Tokyo')"
        }
      },
      required: ['city']
    }
  }
};

async function get_weather({ city }) {
  const url = `https://wttr.in/${encodeURIComponent(city)}?format=j1`;
  const response = await fetch(url);
  
  if (!response.ok) {
    return { error: `Impossible de récupérer la météo pour ${city}` };
  }
  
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

async function runAgent(tools, toolFunctions, userMessage) {
  const messages = [
    { 
      role: 'system', 
      content: 'Tu es un assistant avec des outils. Utilise get_weather pour la météo, calculate pour les calculs.' 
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
const tools = [calculateTool, weatherTool];
const toolFunctions = { calculate, get_weather };

const result = await runAgent(tools, toolFunctions, 'Quelle est la météo à Londres, et si je convertis la température en Fahrenheit ?');
console.log('\n✅ Réponse finale:', result);