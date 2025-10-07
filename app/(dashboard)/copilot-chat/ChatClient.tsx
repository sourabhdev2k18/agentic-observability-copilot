// file: app/(dashboard)/copilot-chat/ChatClient.tsx
'use client';

import { useState, useRef, useEffect } from 'react';
import { Send, Bot, User, Loader2 } from 'lucide-react';
import Markdown from 'react-markdown';
import clsx from 'clsx';
import Image from 'next/image';

interface Tool {
  key: string;
  name: string;
  logo: string;
}
interface Message {
  role: 'user' | 'model';
  content: string;
}

export default function ChatClient({ configuredTools }: { configuredTools: Tool[] }) {
  const [selectedTool, setSelectedTool] = useState<string>(configuredTools[0]?.key || '');
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const chatContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (chatContainerRef.current) {
      chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight;
    }
  }, [messages, isLoading]);
  
  useEffect(() => {
    setMessages([]);
  }, [selectedTool]);

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const userMessageContent = input;
    if (!userMessageContent.trim() || !selectedTool) return;

    const newHistory: Message[] = [...messages, { role: 'user', content: userMessageContent }];
    setMessages(newHistory);
    setInput('');
    setIsLoading(true);

    try {
      const response = await fetch('/api/copilot-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          tool: selectedTool, 
          // MANDATORY FIX: Send both the query and the full history array
          query: userMessageContent,
          history: newHistory.slice(0, -1),
        }),
      });

      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'An unknown error occurred.');
      
      const modelMessage: Message = { role: 'model', content: data.result };
      setMessages(prev => [...prev, modelMessage]);

    } catch (err: any) {
      const errorMessage: Message = { role: 'model', content: `Error: ${err.message}` };
      setMessages(prev => [...prev, errorMessage]);
    } finally {
      setIsLoading(false);
    }
  };
  
  const currentTool = configuredTools.find(t => t.key === selectedTool);

  return (
    <div className="p-6 h-full flex flex-col">
      <div className="mb-4">
        <label htmlFor="tool-select" className="sr-only">Select Tool</label>
        <select
          id="tool-select"
          value={selectedTool}
          onChange={(e) => setSelectedTool(e.target.value)}
          className="w-full max-w-xs bg-slate-900 border border-slate-700 rounded-lg p-3 text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
          disabled={isLoading || configuredTools.length === 0}
        >
          {configuredTools.length > 0 ? (
            configuredTools.map(tool => (
              <option key={tool.key} value={tool.key}>{tool.name}</option>
            ))
          ) : (
            <option>No interactive tools configured</option>
          )}
        </select>
      </div>

      <div className="flex-grow bg-gray-800 rounded-2xl border border-gray-700 flex flex-col">
        <div ref={chatContainerRef} className="flex-grow p-6 space-y-6 overflow-y-auto">
          {messages.length === 0 && !isLoading && (
            <div className="text-center text-gray-400 h-full flex flex-col justify-center items-center">
              {currentTool ? (
                <>
                  <Image src={currentTool.logo} alt={currentTool.name} width={64} height={64} className="mb-4 rounded-md"/>
                  <p>Ask a question about {currentTool.name} to get started.</p>
                </>
              ) : (
                <p>Please configure an interactive MCP tool in Settings.</p>
              )}
            </div>
          )}
          {messages.map((msg, i) => (
              <div key={i} className={clsx("flex items-start gap-4", msg.role === 'user' && "justify-end")}>
                {msg.role === 'model' && ( <div className="flex-shrink-0 w-10 h-10 rounded-full bg-gray-600 flex items-center justify-center"><Bot size={20} className="text-white" /></div> )}
                <div className={clsx("max-w-[85%] rounded-2xl px-4 py-3 text-sm", msg.role === 'user' ? "bg-blue-600 text-white" : "bg-gray-700 text-gray-200")}>
                  <div className="prose prose-sm prose-invert max-w-none"><Markdown>{msg.content}</Markdown></div>
                </div>
                {msg.role === 'user' && ( <div className="flex-shrink-0 w-10 h-10 rounded-full bg-blue-600 flex items-center justify-center"><User size={20} className="text-white" /></div> )}
              </div>
          ))}
          {isLoading && (
             <div className="flex items-start gap-4">
               <div className="flex-shrink-0 w-10 h-10 rounded-full bg-gray-600 flex items-center justify-center"><Bot size={20} className="text-white" /></div>
               <div className="bg-gray-700 rounded-2xl px-4 py-3 text-sm flex items-center gap-2">
                 <Loader2 size={16} className="animate-spin text-gray-400" />
                 <span className="text-gray-400">Agent is thinking...</span>
               </div>
             </div>
          )}
        </div>

        <div className="p-4 border-t border-gray-700 bg-gray-800 rounded-b-2xl">
          <form onSubmit={handleSendMessage} className="flex items-center gap-4">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              className="flex-1 bg-gray-700 text-white rounded-lg p-3 text-sm border border-gray-600 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              placeholder={selectedTool ? `Ask a question about ${currentTool?.name}...` : "Please select a tool"}
              disabled={isLoading || !selectedTool}
            />
            <button type="submit" disabled={isLoading || !input.trim()} className="bg-indigo-600 text-white font-semibold rounded-lg px-5 py-3 hover:bg-indigo-500 disabled:bg-gray-500 disabled:cursor-not-allowed transition-colors">
              <Send size={18} />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
