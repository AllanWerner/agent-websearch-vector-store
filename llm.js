import 'dotenv/config';

export async function callLLM(messages, tools = null, tool_choice = 'auto') {
  const body = {
    model: 'mistral-small-latest',
    messages,
  };
  
  if (tools) {
    body.tools = tools;
    body.tool_choice = tool_choice;
  }
  
  const response = await fetch('https://api.mistral.ai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${process.env.MISTRAL_API_KEY}`
    },
    body: JSON.stringify(body)
  });
  
  const data = await response.json();
  const choice = data.choices[0];
  
  return {
    finish_reason: choice.finish_reason,
    message: choice.message,
    usage: data.usage
  };
}