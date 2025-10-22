# RAG API Server

This is an API server that exposes your RAG (Retrieval Augmented Generation) pipeline through an HTTP endpoint.

## Prerequisites

1. Make sure you have run the RAG pipeline notebook at least once to create the ChromaDB database.
2. Ensure Ollama is running with the `mistral` model.
3. Node.js installed on your machine.

## Setup

1. Install dependencies:

```bash
cd api
npm install
```

2. Configure environment variables:
   - Check `.env` file to ensure the `PYTHON_EXECUTABLE` points to your virtual environment's Python.

## Running the API Server

Start the server:

```bash
cd api
npm start
```

The server will start on port 3000 (or the port specified in your `.env` file).

## API Endpoints

### Health Check

```
GET /health
```

Returns status information about the API server.

### Ask a Question

```
POST /ask
Content-Type: application/json

{
  "question": "Your question here"
}
```

Example response:

```json
{
  "answer": "The answer from the RAG pipeline...",
  "sources": [
    {
      "content": "Content snippet from the source document...",
      "file": "ai.pdf",
      "page": 5
    },
    {
      "content": "Another content snippet...",
      "file": "ai.pdf",
      "page": 8
    }
  ]
}
```

## Testing the API

You can use the provided `test-api.js` script to test the API:

```bash
node test-api.js "What is the main concept of the document?"
```

Or use curl:

```bash
curl -X POST http://localhost:3000/ask -H "Content-Type: application/json" -d '{"question":"What is the main concept of the document?"}'
```

## Error Handling

The API includes error handling for common issues:

- Missing question in the request
- Ollama not running or not available
- RAG pipeline loading errors
- Invalid responses from the Python script

Error responses will have an HTTP status code in the 400 or 500 range and a JSON body with an error message.