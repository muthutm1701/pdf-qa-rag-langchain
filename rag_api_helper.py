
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
    """Load the RAG pipeline from the ChromaDB directory"""
    try:
        # Use absolute path to prevent working directory issues
        script_dir = os.path.dirname(os.path.abspath(__file__))
        # Try multiple potential ChromaDB locations
        potential_paths = [
            os.path.join(os.path.dirname(script_dir), "chroma_db_meta"),
            os.path.join(os.path.dirname(script_dir), "chroma_db"),
            os.path.join(script_dir, "chroma_db_meta")
        ]
        
        # Find the first path that exists
        for path in potential_paths:
            if os.path.exists(path):
                persist_directory = path
                break
        else:  # This else belongs to the for loop, executes if no break occurred
            raise Exception(f"No ChromaDB directory found in any of these locations: {potential_paths}. Please run the RAG pipeline notebook first.")
        
        print(f"Using ChromaDB at: {persist_directory}")
        
        # Initialize embeddings with HuggingFace
        print("Initializing HuggingFace embeddings...")
        embedder = HuggingFaceEmbeddings(model_name="sentence-transformers/all-MiniLM-L6-v2")
        
        # Load the vector database
        db = Chroma(
            persist_directory=persist_directory,
            embedding_function=embedder
        )
        
        # Define the system prompt
        SYSTEM_PROMPT = """
        You are a helpful assistant.
        Answer only from the given documents.
        If the information is not found in the documents, say: 'Information not available in the knowledge base.'
        Be concise and clear in your responses.
        """
        
        # Load the Ollama LLM
        print("Initializing Ollama LLM with model 'mistral'...")
        try:
            llm = Ollama(model="mistral")
        except Exception as e:
            print(f"Failed to initialize Ollama: {str(e)}")
            raise Exception(f"Failed to connect to Ollama. Is Ollama running? Error: {str(e)}")
        
        # Create the retriever
        print(f"Creating retriever with k=3...")
        retriever = db.as_retriever(search_kwargs={"k": 3})
        
        # Create the RAG chain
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
    """Ask a question to the RAG pipeline"""
    try:
        if not qa:
            qa, system_prompt = load_rag_pipeline()
        
        # Add the system prompt to the query
        full_query = system_prompt + "\n" + question
        
        # Get the response
        result = qa({"query": full_query})
        
        # Format the response
        response = {
            "answer": result["result"],
            "sources": []
        }
        
        # Add source documents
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
    # Get the question from command line arguments
    if len(sys.argv) < 2:
        print(json.dumps({"error": "No question provided"}))
        sys.exit(1)
    
    question = sys.argv[1]
    
    try:
        print("Starting RAG pipeline execution...", file=sys.stderr)
        print(f"Current working directory: {os.getcwd()}", file=sys.stderr)
        
        # Load the RAG pipeline
        print("Loading RAG pipeline...", file=sys.stderr)
        qa, system_prompt = load_rag_pipeline()
        
        # Ask the question
        print(f"Asking question: {question}", file=sys.stderr)
        response = ask_question(question, qa, system_prompt)
        
        # Print the response as JSON
        response_json = json.dumps(response)
        # Make sure to flush stdout before exiting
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
