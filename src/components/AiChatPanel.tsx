import React, { useState } from 'react';
import { Bot, Send, User } from 'lucide-react';
import { sendAiChatMessage } from '../services/api';

interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

interface AiChatPanelProps {
  patientContext: unknown;
}

const SUGGESTED_PROMPTS = [
  'Summarize my medical history.',
  'Explain my blood report.',
  'What does this prescription mean?',
  'When is my next follow-up?',
];

export const AiChatPanel: React.FC<AiChatPanelProps> = ({ patientContext }) => {
  const [messages, setMessages] = useState<ChatTurn[]>([
    {
      role: 'assistant',
      content:
        'Hello! I am your MediVault Care Assistant. Ask me to summarize your medical history, explain lab values or prescriptions, or check upcoming follow-ups.',
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const submitMessage = async (text: string) => {
    const clean = text.trim();
    if (!clean || loading) return;
    setError('');
    const nextHistory = [...messages, { role: 'user' as const, content: clean }];
    setMessages(nextHistory);
    setInput('');
    setLoading(true);
    try {
      const res = await sendAiChatMessage({
        message: clean,
        history: messages,
        patientContext,
      });
      setMessages([...nextHistory, { role: 'assistant', content: res.reply }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach AI assistant.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col h-[560px]">
      <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <Bot className="w-5 h-5 text-sky-600 dark:text-sky-400" />
          <div>
            <h3 className="font-display font-semibold text-base text-slate-900 dark:text-white">
              AI Health Chat Assistant
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Grounded in your live reports, prescriptions, and appointments
            </p>
          </div>
        </div>
      </div>

      <div className="px-6 py-3 border-b border-slate-100 dark:border-slate-800/70 flex flex-wrap gap-2">
        {SUGGESTED_PROMPTS.map((prompt) => (
          <button
            key={prompt}
            type="button"
            onClick={() => submitMessage(prompt)}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-sky-50 dark:hover:bg-sky-950/40 hover:border-sky-300 dark:hover:border-sky-700 transition-colors"
          >
            {prompt}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-6 space-y-4">
        {messages.map((m, idx) => (
          <div
            key={idx}
            className={`flex items-start gap-3 ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            {m.role === 'assistant' && (
              <div className="w-8 h-8 rounded-lg bg-sky-100 dark:bg-sky-900/50 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0">
                <Bot className="w-4 h-4" />
              </div>
            )}
            <div
              className={`max-w-[80%] rounded-xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                m.role === 'user'
                  ? 'bg-sky-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100'
              }`}
            >
              {m.content}
            </div>
            {m.role === 'user' && (
              <div className="w-8 h-8 rounded-lg bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                <User className="w-4 h-4" />
              </div>
            )}
          </div>
        ))}
        {loading && (
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Analyzing your medical records...
          </div>
        )}
        {error && <div className="text-xs text-rose-600 dark:text-rose-400">{error}</div>}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          submitMessage(input);
        }}
        className="p-4 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about your blood report, medications, or follow-ups..."
          className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-sm font-semibold transition-colors whitespace-nowrap"
        >
          <Send className="w-4 h-4" />
          Ask AI
        </button>
      </form>
    </div>
  );
};
