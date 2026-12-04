import React, { useEffect, useRef } from 'react';
import { Volume2, Trash2, Loader2, MessageSquare } from 'lucide-react';
import { MessageLog, AppTheme, AssistantState } from '../types';

interface KeyboardChatPanelProps {
  theme: AppTheme;
  logs: MessageLog[];
  assistantState: AssistantState;
  onSpeakText: (text: string) => void;
  onClearChat: () => void;
}

export default function KeyboardChatPanel({
  theme,
  logs,
  assistantState,
  onSpeakText,
  onClearChat,
}: KeyboardChatPanelProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const isEarth = theme === 'global-earth' || theme === 'ai-galaxy';

  const chatMessages = logs.filter((l) => l.role === 'user' || l.role === 'laila');

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [chatMessages.length, assistantState]);

  return (
    <div
      id="keyboard-chat-panel"
      className={`w-full max-w-lg mx-auto mb-2.5 rounded-lg border font-mono overflow-hidden shadow-xl ${
        isEarth
          ? 'bg-[#030a1c]/95 border-cyan-500/30 shadow-[0_0_25px_rgba(6,182,212,0.12)]'
          : 'bg-[#050811]/95 border-violet-500/25 shadow-[0_0_25px_rgba(139,92,246,0.12)]'
      }`}
    >
      {/* Chat Header */}
      <div
        className={`px-3.5 py-2 border-b flex items-center justify-between ${
          isEarth
            ? 'border-cyan-500/20 bg-blue-950/30'
            : 'border-violet-500/15 bg-violet-950/20'
        }`}
      >
        <div className="flex items-center gap-2 text-[10px] font-bold tracking-wider uppercase">
          <MessageSquare size={12} className={isEarth ? 'text-cyan-400' : 'text-violet-400'} />
          <span className={isEarth ? 'text-cyan-200' : 'text-violet-200'}>
            laila AI CHAT ({chatMessages.length})
          </span>
        </div>

        <button
          id="clear-chat-btn"
          type="button"
          onClick={onClearChat}
          className={`px-2 py-1 rounded text-[10px] font-bold uppercase flex items-center gap-1 transition-colors cursor-pointer ${
            isEarth
              ? 'text-cyan-300/70 hover:text-pink-300 hover:bg-pink-500/10'
              : 'text-violet-300/70 hover:text-pink-300 hover:bg-pink-500/10'
          }`}
          title="Clear Chat History"
        >
          <Trash2 size={11} />
          <span>CLEAR CHAT</span>
        </button>
      </div>

      {/* Scrollable Chat Messages */}
      <div
        ref={scrollRef}
        className="max-h-[34vh] min-h-[120px] overflow-y-auto p-3 space-y-2.5 text-left"
      >
        {chatMessages.length === 0 ? (
          <div className="py-6 text-center text-[11px] text-slate-400 font-sans">
            laila se kuch bhi puchhein — aapki chat history yahin save rahegi.
          </div>
        ) : (
          chatMessages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[88%] rounded-lg px-3 py-2 text-xs font-sans leading-relaxed ${
                    isUser
                      ? isEarth
                        ? 'bg-blue-600/30 border border-cyan-400/35 text-cyan-50'
                        : 'bg-violet-600/30 border border-violet-400/35 text-violet-50'
                      : isEarth
                      ? 'bg-[#06132b] border border-cyan-500/20 text-slate-100'
                      : 'bg-[#0b1020] border border-violet-500/20 text-slate-100'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3 mb-1 font-mono text-[9px]">
                    <span
                      className={`font-bold uppercase ${
                        isUser
                          ? isEarth
                            ? 'text-cyan-300'
                            : 'text-violet-300'
                          : isEarth
                          ? 'text-sky-300'
                          : 'text-pink-400'
                      }`}
                    >
                      {isUser ? 'MAJNU' : 'laila AI'}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="text-slate-400/70 tabular-nums">{msg.timestamp}</span>
                      {!isUser && (
                        <button
                          type="button"
                          onClick={() => onSpeakText(msg.text)}
                          title="Speak Response"
                          className={`p-1 rounded transition-colors cursor-pointer ${
                            isEarth
                              ? 'text-cyan-300 hover:bg-cyan-500/20'
                              : 'text-pink-300 hover:bg-pink-500/20'
                          }`}
                        >
                          <Volume2 size={11} />
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="whitespace-pre-wrap break-words">{msg.text}</p>
                </div>
              </div>
            );
          })
        )}

        {assistantState === 'processing' && (
          <div className="flex items-center gap-2 text-[11px] font-mono text-cyan-300 px-2 py-1">
            <Loader2 size={12} className="animate-spin" />
            <span>laila AI is processing response...</span>
          </div>
        )}
      </div>
    </div>
  );
}
