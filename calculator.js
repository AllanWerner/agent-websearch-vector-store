import 'dotenv/config';
import { callLLM } from './llm.js';

// Définition de l'outil calculate
const calculateTool = {
  type: 'function',
  function: {
    name: 'calculate',
    description: 'Évalue une expression mathématique et retourne le résultat numérique. À utiliser pour tous les calculs arithmétiques.',
    parameters: {
      type: 'object',
      properties: {
        expression: {
          type: 'string',
          description: "L'expression à calculer, par exemple '2^32' ou '(15 * 4) / 3'"
        }
      },
      required: ['expression']
    }
  }
};

// Implémentation de l'outil
function calculate({ expression }) {
  try {
    const result = eval(expression);
    if (typeof result !== 'number') throw new Error();
    return { result };
  } catch (error) {
    return { error: 'Expression invalide' };
  }
}

// Boucle agentique
async function runAgent(tools, toolFunctions, userMessage) {
  const messages = [
    { 
      role: 'system', 
      content: 'Tu es un assistant qui résout les calculs mathématiques. Utilise l\'outil calculate pour tous les calculs, n\'invente jamais de résultat.' 
    },
    { role: 'user', content: userMessage }
  ];

  let iterations = 0;
  const MAX_ITERATIONS = 10;

  while (iterations < MAX_ITERATIONS) {
    iterations++;
    console.log(`\n[Tour ${iterations}]`);

    const response = await callLLM(messages, tools, 'auto');
    
    // Ajouter la réponse du modèle à l'historique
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
const tools = [calculateTool];
const toolFunctions = { calculate };

const result = await runAgent(tools, toolFunctions, 'Combien font 17 au carré plus 4 à la puissance 5 ?');
console.log('\n✅ Réponse finale:', result);