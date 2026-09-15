# Agent Websearch & Vector Store

A tool-calling LLM agent built from scratch in Node.js (no LangChain or agent framework), combining **function calling**, **web search**, and **Retrieval-Augmented Generation (RAG)** over a Pinecone vector database. Built to demonstrate the underlying mechanics of an agentic loop — tool dispatch, conversation memory, and vector retrieval — rather than relying on a pre-built framework.

## What it does

The agent can reason over a user request and decide, on its own, which tool to call:

| Tool | Purpose |
|---|---|
| `calculate` | Evaluates arithmetic expressions |
| `get_weather` | Fetches live weather for a city (via [wttr.in](https://wttr.in)) |
| `web_search` | Searches the public web for recent/general information (via DuckDuckGo) |
| `rag_search` | Queries a private knowledge base stored as embeddings in Pinecone |

The agent runs an **agentic loop**: it calls the LLM, executes any tool calls the model requests, feeds the results back into the conversation, and repeats (capped at 10 iterations) until the model returns a final answer. Conversation history is kept in memory so follow-up questions retain context.

## Architecture

```
                    ┌─────────────────────────────┐
                    │        Mistral AI LLM         │
                    │  (chat completions + tools)   │
                    └───────────────┬───────────────┘
                                    │ tool_calls
                    ┌───────────────▼───────────────┐
                    │        Agent loop (JS)         │
                    │  dispatches tool_calls, appends │
                    │  results to conversation history│
                    └───┬──────┬──────┬──────┬───────┘
                        │      │      │      │
                 ┌──────▼┐ ┌───▼───┐ ┌▼─────┐ ┌▼──────────┐
                 │calculate│ │weather│ │ web  │ │ rag_search │
                 │ (eval)  │ │wttr.in│ │search│ │            │
                 └─────────┘ └───────┘ │(DDG) │ └─────┬──────┘
                                       └──────┘       │
                                          ┌────────────▼────────────┐
                                          │   Pinecone vector index  │
                                          │  (mistral-embed vectors) │
                                          └───────────────────────────┘
```

RAG pipeline: documents are chunked → embedded with `mistral-embed` → upserted into a Pinecone index. At query time, the question is embedded and the top-K most similar chunks are retrieved and injected into the LLM prompt as context.

## Project structure

The repo is organized as an incremental build-up, from a single-tool agent to a full multi-tool RAG agent:

| File | Description |
|---|---|
| `llm.js` | Shared client wrapping the Mistral `chat/completions` API, with tool-calling support |
| `calculator.js` | Step 1 — minimal agent loop with a single `calculate` tool |
| `weather.js` | Step 2 — adds the `get_weather` tool |
| `websearch.js` | Step 3 — adds the `web_search` tool |
| `memory.js` | Step 4 — adds persistent conversation memory across turns |
| `pinecone-setup.js` | Verifies connectivity to the Pinecone index and prints its configuration |
| `embed-document.js` | Text chunking + embedding (via `mistral-embed`) + upsert into Pinecone |
| `query-pinecone.js` | Standalone script to test vector similarity search against the index |
| `ragComplet.js` | End-to-end RAG pipeline demo (retrieve → augment → generate) |
| `finalRag.js` | **Full agent**: all four tools combined, with conversation memory and an interactive CLI mode |

## Tech stack

- **Node.js** (ES modules)
- **Mistral AI API** — `mistral-small-latest` for chat/tool-calling, `mistral-embed` for embeddings
- **Pinecone** — serverless vector database (cosine similarity, 1024 dimensions)
- **DuckDuckGo Instant Answer API** — public web search
- **wttr.in** — weather data
- No agent framework: the tool-calling loop, chunking, and retrieval logic are implemented directly

## Prerequisites

- Node.js 18+ (for native `fetch`)
- A [Mistral AI](https://mistral.ai) API key
- A [Pinecone](https://www.pinecone.io) account with a serverless index (1024 dimensions, cosine metric)

## Setup

**1. Install dependencies**

```bash
npm install
```

**2. Configure environment variables**

Create a `.env` file at the project root:

```env
MISTRAL_API_KEY=your_mistral_api_key
PINECONE_API_KEY=your_pinecone_api_key
PINECONE_INDEX_NAME=your_index_name
PINECONE_INDEX_HOST=https://your-index-xxxxxxx.svc.your-env.pinecone.io
```

## Usage

Each script can be run independently with Node:

```bash
# Verify the Pinecone index is reachable
node pinecone-setup.js

# Chunk, embed, and upsert a sample document into Pinecone
node embed-document.js

# Test vector similarity search
node query-pinecone.js

# Run a full RAG query pipeline (retrieve + generate)
node ragComplet.js

# Run the complete multi-tool agent (scripted test scenarios)
node finalRag.js

# Run the complete agent in interactive chat mode
node finalRag.js --interactive
```

In interactive mode, type a question naturally, or use:
- `reset` — clear conversation history
- `history` — print the conversation so far
- `exit` — quit

## Notes

- This is a learning/portfolio project focused on demonstrating agent and RAG mechanics without a framework — not production-hardened (e.g. `calculate` uses `eval()` and should be replaced with a safe math parser before any real-world use).
- API keys are read from environment variables via `dotenv` and are never committed (`.env` is git-ignored).
