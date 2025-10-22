
const express = require('express');
const cors = require('cors');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const dotenv = require('dotenv');

const app = express();
dotenv.config();
app.use(cors());
app.use(express.json());

const DEBUG = process.env.DEBUG === 'true' || true;
const PORT = process.env.PORT || 3001;
const PYTHON_EXECUTABLE = process.env.PYTHON_EXECUTABLE || 'python';
const RAG_SCRIPT_PATH = path.join(__dirname, '..', 'rag_api_helper.py');
const createPythonHelper = () => {
  const helperScript = `
import sys
import os
import json
import traceback
from langchain_community.document_loaders import PyPDFLoader
from langchain_text_splitters import RecursiveCharacterTextSplitter
from langchain_community.embeddings import HuggingFaceEmbeddings
from langchain_community.vectorstores import Chroma
from langchain_community.llms.ollama import Ollama
from langchain_classic.chains import RetrievalQA

def load_rag_pipeline(persist_directory=None):
    try:
        script_dir = os.path.dirname(os.path.abspath(__file__))
        potential_paths = [
            os.path.join(os.path.dirname(script_dir), "chroma_db_meta"),
            os.path.join(os.path.dirname(script_dir), "chroma_db"),
            os.path.join(script_dir, "chroma_db_meta")
        ]
        
        for path in potential_paths:
            if os.path.exists(path):
                persist_directory = path
                break
        else:
            raise Exception(f"No ChromaDB directory found in any of these locations: {potential_paths}. Please run the RAG pipeline notebook first.")
        
        print(f"Using ChromaDB at: {persist_directory}")
        print("Initializing HuggingFace embeddings...")
        embedder = HuggingFaceEmbeddings(model_name="sentence-transformers/all-MiniLM-L6-v2")
        
        # Load the vector database
        db = Chroma(
            persist_directory=persist_directory,
            embedding_function=embedder
        )
        
        SYSTEM_PROMPT = """
        You are a helpful assistant.
        Answer only from the given documents.
        If the information is not found in the documents, say: 'Information not available in the knowledge base.'
        Be concise and clear in your responses.
        """
        
        print("Initializing Ollama LLM with model 'mistral'...")
        try:
            llm = Ollama(model="mistral")
        except Exception as e:
            print(f"Failed to initialize Ollama: {str(e)}")
            raise Exception(f"Failed to connect to Ollama. Is Ollama running? Error: {str(e)}")
        
        print(f"Creating retriever with k=3...")
        retriever = db.as_retriever(search_kwargs={"k": 3})
        
        print("Building RetrievalQA chain...")
        qa = RetrievalQA.from_chain_type(
            llm=llm,
            retriever=retriever,
            chain_type="stuff",
            return_source_documents=True
        )
        
        print("Successfully loaded RAG pipeline")
        return qa, SYSTEM_PROMPT
    except Exception as e:
        print(f"Error details: {traceback.format_exc()}")
        if "Failed to load" in str(e) or "No such file or directory" in str(e):
            raise Exception(f"Failed to load ChromaDB: {str(e)}. Please make sure you've run the RAG pipeline notebook first.")
        elif "ConnectionRefusedError" in str(e) or "Connection refused" in str(e):
            raise Exception(f"Failed to connect to Ollama: {str(e)}. Is Ollama running?")
        else:
            raise Exception(f"Failed to load RAG pipeline: {str(e)}")

def ask_question(question, qa=None, system_prompt=""):
    try:
        if not qa:
            qa, system_prompt = load_rag_pipeline()
        
        full_query = system_prompt + "\\n" + question
        result = qa({"query": full_query})
        
        response = {
            "answer": result["result"],
            "sources": []
        }
        
        for doc in result["source_documents"]:
            source = {
                "content": doc.page_content[:150] + "..." if len(doc.page_content) > 150 else doc.page_content,
                "file": doc.metadata.get('file_name', 'Unknown'),
                "page": doc.metadata.get('page_number', 'Unknown')
            }
            response["sources"].append(source)
        
        return response
    except Exception as e:
        raise Exception(f"Error processing question: {str(e)}")

if __name__ == "__main__":
    if len(sys.argv) < 2:
        print(json.dumps({"error": "No question provided"}))
        sys.exit(1)
    
    question = sys.argv[1]
    
    try:
        print("Starting RAG pipeline execution...", file=sys.stderr)
        print(f"Current working directory: {os.getcwd()}", file=sys.stderr)
        
        print("Loading RAG pipeline...", file=sys.stderr)
        qa, system_prompt = load_rag_pipeline()
        
        print(f"Asking question: {question}", file=sys.stderr)
        response = ask_question(question, qa, system_prompt)
        
        response_json = json.dumps(response)
        print(response_json)
        sys.stdout.flush()
        print("Successfully completed request", file=sys.stderr)
        sys.exit(0)
    except Exception as e:
        error_message = str(e)
        print(f"Error occurred: {error_message}", file=sys.stderr)
        print(f"Traceback: {traceback.format_exc()}", file=sys.stderr)
        
        if "Failed to connect to Ollama" in error_message or "Connection refused" in error_message:
            print(json.dumps({"error": "Failed to connect to Ollama. Is Ollama running?"}))
        else:
            print(json.dumps({
                "error": error_message,
                "details": traceback.format_exc()
            }))
        sys.exit(1)
`;

  fs.writeFileSync(path.join(__dirname, '..', 'rag_api_helper.py'), helperScript);
  console.log("Created Python helper script");
};


createPythonHelper();

app.get('/health', (req, res) => {
  res.status(200).json({ status: 'OK', message: 'RAG API is running' });
});

app.get('/debug', (req, res) => {
  const pythonScript = `
import sys
import os
import json
import traceback

try:
    info = {
        "python_version": sys.version,
        "executable": sys.executable,
        "platform": sys.platform,
        "cwd": os.getcwd(),
        "script_location": __file__,
        "env_vars": {k: v for k, v in os.environ.items() if k.lower().startswith('python')}
    }
    
    script_dir = os.path.dirname(os.path.abspath(__file__))
    parent_dir = os.path.dirname(script_dir)
    
    potential_paths = [
        os.path.join(parent_dir, "chroma_db_meta"),
        os.path.join(parent_dir, "chroma_db"),
        os.path.join(script_dir, "chroma_db_meta")
    ]
    
    info["chroma_paths"] = {path: os.path.exists(path) for path in potential_paths}
    
    import_results = {}
    for package in ["langchain_community", "langchain_text_splitters", "langchain_classic", "chromadb"]:
        try:
            __import__(package)
            import_results[package] = "Success"
        except Exception as e:
            import_results[package] = f"Failed: {str(e)}"
    
    info["imports"] = import_results
    
    print(json.dumps(info))
except Exception as e:
    print(json.dumps({
        "error": str(e),
        "traceback": traceback.format_exc()
    }))
  `;
  
  const debugScript = path.join(__dirname, 'debug.py');
  fs.writeFileSync(debugScript, pythonScript);
  
  const pythonProcess = spawn(PYTHON_EXECUTABLE, [debugScript]);
  
  let responseData = '';
  let errorData = '';
  
  pythonProcess.stdout.on('data', (data) => {
    responseData += data.toString();
  });
  
  pythonProcess.stderr.on('data', (data) => {
    errorData += data.toString();
  });
  
  pythonProcess.on('close', (code) => {
    try {
      const debugInfo = JSON.parse(responseData);
      res.json({
        status: code === 0 ? 'OK' : 'Error',
        debug: debugInfo,
        stderr: errorData
      });
    } catch (e) {
      res.status(500).json({
        status: 'Error',
        message: 'Failed to parse debug output',
        stdout: responseData,
        stderr: errorData
      });
    }
  });
});

app.post('/ask', async (req, res) => {
  try {
    const { question } = req.body;
    
    if (!question) {
      return res.status(400).json({ error: 'No question provided in the request body' });
    }
    
    
    const pythonProcess = spawn(PYTHON_EXECUTABLE, [RAG_SCRIPT_PATH, question]);
    
    let responseData = '';
    let errorData = '';
    pythonProcess.stdout.on('data', (data) => {
      responseData += data.toString();
    });
    
    pythonProcess.stderr.on('data', (data) => {
      const text = data.toString();
      console.error(`Python stderr: ${text}`);
      errorData += text;
    });
    
    pythonProcess.on('close', (code) => {
      if (code !== 0) {
        console.error(`Python script exited with code ${code}`);
        console.error(`Full error output: ${errorData}`);
        console.error(`Response data: ${responseData}`);
        try {
          const errorJson = JSON.parse(responseData);
          return res.status(500).json(errorJson);
        } catch (e) {
          console.error('Failed to parse error JSON:', e);
          if (errorData.includes('ConnectionRefusedError') || errorData.includes('Failed to connect to Ollama')) {
            return res.status(500).json({ error: 'Failed to connect to Ollama. Is Ollama running?' });
          }
          return res.status(500).json({ 
            error: 'Python script error', 
            details: errorData || 'Unknown error occurred',
            responseData: responseData
          });
        }
      }
      
      let cleanedResponse = responseData;
      const jsonStart = responseData.indexOf('{');
      const jsonEnd = responseData.lastIndexOf('}');
      
      if (jsonStart >= 0 && jsonEnd > jsonStart) {
        cleanedResponse = responseData.substring(jsonStart, jsonEnd + 1);
      }
      
      try {
        const responseJson = JSON.parse(cleanedResponse);
        res.json(responseJson);
      } catch (e) {
        console.error('Failed to parse response:', e);
        console.error('Raw response data:', responseData);
        console.error('Cleaned response data:', cleanedResponse);
        console.error('Error data:', errorData);
        
        try {
          const lastJsonStart = responseData.lastIndexOf('{');
          if (lastJsonStart >= 0 && jsonEnd > lastJsonStart) {
            const lastJson = responseData.substring(lastJsonStart, jsonEnd + 1);
            const responseJson = JSON.parse(lastJson);
            console.log('Successfully parsed JSON with aggressive cleanup');
            return res.json(responseJson);
          }
        } catch (e2) {
          console.error('Failed aggressive JSON parsing attempt:', e2);
        }
        
        res.status(500).json({ 
          error: 'Failed to parse response from RAG pipeline', 
          rawResponse: responseData.substring(0, 1000),  // Extended to 1000 chars for better debugging
          pythonError: errorData.substring(0, 500)  // Limiting to 500 chars for safety
        });
      }
    });
  } catch (error) {
    console.error('Error processing request:', error);
    res.status(500).json({ error: error.message || 'An unexpected error occurred' });
  }
});


// Add a route to regenerate the Python helper
app.post('/regenerate-helper', (req, res) => {
  try {
    createPythonHelper();
    res.json({ 
      status: 'success', 
      message: 'Python helper script regenerated successfully'
    });
  } catch (error) {
    console.error('Error regenerating Python helper:', error);
    res.status(500).json({ 
      error: 'Failed to regenerate Python helper script',
      details: error.message
    });
  }
});

app.listen(PORT, () => {
  console.log(`RAG API server running on http://localhost:${PORT}`);
  console.log(`Test the API: curl -X POST http://localhost:${PORT}/ask -H "Content-Type: application/json" -d '{"question":"What is the main concept of the document?"}'`);
  console.log(`Debug endpoints: http://localhost:${PORT}/health and http://localhost:${PORT}/debug`);
});