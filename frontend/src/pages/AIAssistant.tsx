// src/pages/AIAssistant.tsx
import { useState, useRef, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  Brain, Send, Loader2, Trash2, Bot, User,
  Mic, MicOff, ChevronDown, Zap, AlertCircle,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { toast } from 'sonner';
import ReactMarkdown from 'react-markdown';
import { aiChatApi } from '@/lib/api';
import { patientsApi } from '@/lib/api';

interface Message { role: 'user' | 'assistant'; content: string; ts: Date; }

const SUGGESTIONS = [
  'What is the current risk level for this patient?',
  'Explain the latest sensor readings',
  'What signs of wandering should I look for?',
  'How do I respond to a fall alert?',
  'Generate a clinical summary for this session',
];

export default function AIAssistant() {
  const [patients,        setPatients]        = useState<any[]>([]);
  const [selectedPatient, setSelectedPatient] = useState('');
  const [messages,        setMessages]        = useState<Message[]>([]);
  const [input,           setInput]           = useState('');
  const [loading,         setLoading]         = useState(false);
  const [isRecording,     setIsRecording]     = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(true);
  const bottomRef   = useRef<HTMLDivElement>(null);
  const inputRef    = useRef<HTMLTextAreaElement>(null);
  const recoRef     = useRef<any>(null);

  useEffect(() => {
    patientsApi.list().then(({ patients }) => {
      setPatients(patients || []);
      if (patients?.length) setSelectedPatient(patients[0].id);
    }).catch(console.error);
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const sendMessage = async (content?: string) => {
    const text = (content || input).trim();
    if (!text || loading) return;

    setInput('');
    setShowSuggestions(false);
    const userMsg: Message = { role: 'user', content: text, ts: new Date() };
    setMessages(prev => [...prev, userMsg]);
    setLoading(true);

    const history = [...messages, userMsg].map(m => ({ role: m.role, content: m.content }));

    try {
      const res = await aiChatApi.chat(history, selectedPatient || undefined);
      if (!res.ok) throw new Error('AI response error');

      const reader  = res.body?.getReader();
      const decoder = new TextDecoder();
      let assistantContent = '';

      setMessages(prev => [...prev, { role: 'assistant', content: '', ts: new Date() }]);

      while (reader) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value, { stream: true });
        const lines = chunk.split('\n').filter(l => l.startsWith('data: '));

        for (const line of lines) {
          const data = line.replace('data: ', '').trim();
          if (data === '[DONE]') break;
          try {
            const parsed = JSON.parse(data);
            const delta  = parsed.choices?.[0]?.delta?.content || '';
            if (delta) {
              assistantContent += delta;
              setMessages(prev => {
                const updated = [...prev];
                updated[updated.length - 1] = { role: 'assistant', content: assistantContent, ts: new Date() };
                return updated;
              });
            }
          } catch (_) {}
        }
      }
    } catch (err: any) {
      toast.error('AI error: ' + err.message);
      setMessages(prev => [...prev, {
        role: 'assistant',
        content: '⚠️ AI service unavailable. Please check your connection and try again.',
        ts: new Date(),
      }]);
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); }
  };

  const clearChat = () => { setMessages([]); setShowSuggestions(true); };

  const toggleVoice = () => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) return toast.error('Speech recognition not supported');

    if (isRecording) {
      recoRef.current?.stop();
      setIsRecording(false);
      return;
    }

    const reco = new SpeechRecognition();
    reco.lang = 'en-US';
    reco.continuous = false;
    reco.onresult  = (e: any) => { setInput(e.results[0][0].transcript); setIsRecording(false); };
    reco.onerror   = () => { setIsRecording(false); };
    reco.onend     = () => setIsRecording(false);
    recoRef.current = reco;
    reco.start();
    setIsRecording(true);
  };

  const patientName = patients.find(p => p.id === selectedPatient)?.name;

  return (
    <div className="flex flex-col h-[calc(100vh-8rem)] gap-3">
      {/* Header */}
      <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="h-8 w-8 rounded-2xl bg-primary/10 flex items-center justify-center">
            <Brain className="h-4 w-4 text-primary" />
          </div>
          <div>
            <h1 className="font-bold text-sm md:text-base">SafeWatch AI</h1>
            <p className="text-[10px] text-muted-foreground">Clinical assistant · streaming</p>
          </div>
          <Badge variant="secondary" className="text-[9px] rounded-full ml-1 hidden sm:flex">
            <Zap className="h-2.5 w-2.5 mr-1" />LIVE
          </Badge>
        </div>
        <div className="flex items-center gap-2">
          {patients.length > 0 && (
            <Select value={selectedPatient} onValueChange={setSelectedPatient}>
              <SelectTrigger className="h-8 w-[130px] rounded-xl text-xs">
                <SelectValue placeholder="Patient…" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="">No patient</SelectItem>
                {patients.map(p => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
          {messages.length > 0 && (
            <Button variant="ghost" size="icon" className="h-8 w-8 rounded-xl" onClick={clearChat}>
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </motion.div>

      {/* Patient context pill */}
      {patientName && (
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-primary/5 border border-primary/15 text-[10px]">
          <AlertCircle className="h-3 w-3 text-primary" />
          <span className="text-muted-foreground">Contextualised for patient:</span>
          <span className="font-semibold text-foreground">{patientName}</span>
        </div>
      )}

      {/* Messages */}
      <Card className="glass rounded-2xl flex-1 overflow-hidden flex flex-col">
        <CardContent className="flex-1 overflow-y-auto p-3 md:p-4 space-y-3">
          {/* Welcome */}
          {messages.length === 0 && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-center py-8 space-y-2">
              <div className="h-14 w-14 rounded-3xl bg-primary/10 flex items-center justify-center mx-auto">
                <Brain className="h-7 w-7 text-primary" />
              </div>
              <p className="font-semibold text-sm">SafeWatch Clinical AI</p>
              <p className="text-xs text-muted-foreground max-w-xs mx-auto">
                Ask me about patient sensor data, fall risk, Alzheimer's symptoms, or emergency protocols.
              </p>
            </motion.div>
          )}

          {/* Suggestions */}
          <AnimatePresence>
            {showSuggestions && messages.length === 0 && (
              <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-1.5">
                <p className="text-[9px] uppercase tracking-wider text-muted-foreground font-semibold px-1">Suggested questions</p>
                {SUGGESTIONS.map((s, i) => (
                  <motion.button
                    key={i}
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: i * 0.06 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => sendMessage(s)}
                    className="w-full text-left px-3 py-2 rounded-xl bg-muted/50 hover:bg-muted text-xs transition-colors border border-border/30 hover:border-primary/20"
                  >
                    {s}
                  </motion.button>
                ))}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Chat messages */}
          <AnimatePresence initial={false}>
            {messages.map((msg, i) => (
              <motion.div
                key={i}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className={`flex gap-2 ${msg.role === 'user' ? 'flex-row-reverse' : 'flex-row'}`}
              >
                {/* Avatar */}
                <div className={`h-7 w-7 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                  msg.role === 'user' ? 'bg-primary text-primary-foreground' : 'bg-muted'
                }`}>
                  {msg.role === 'user' ? <User className="h-3.5 w-3.5" /> : <Bot className="h-3.5 w-3.5 text-primary" />}
                </div>

                {/* Bubble */}
                <div className={`max-w-[85%] rounded-2xl px-3 py-2.5 text-xs leading-relaxed ${
                  msg.role === 'user'
                    ? 'bg-primary text-primary-foreground rounded-tr-sm'
                    : 'bg-muted/60 text-foreground rounded-tl-sm border border-border/20'
                }`}>
                  {msg.role === 'assistant' ? (
                    <div className="prose prose-sm dark:prose-invert max-w-none prose-p:my-1 prose-ul:my-1 prose-li:my-0.5 prose-headings:text-xs">
                      <ReactMarkdown>{msg.content || '▋'}</ReactMarkdown>
                    </div>
                  ) : (
                    <p>{msg.content}</p>
                  )}
                  <p className={`text-[9px] mt-1 opacity-50 ${msg.role === 'user' ? 'text-right' : ''}`}>
                    {msg.ts.toLocaleTimeString()}
                  </p>
                </div>
              </motion.div>
            ))}
          </AnimatePresence>

          {loading && messages[messages.length - 1]?.role === 'user' && (
            <div className="flex gap-2">
              <div className="h-7 w-7 rounded-xl bg-muted flex items-center justify-center">
                <Bot className="h-3.5 w-3.5 text-primary" />
              </div>
              <div className="bg-muted/60 rounded-2xl rounded-tl-sm px-3 py-2.5 flex items-center gap-1.5">
                {[0, 1, 2].map(i => (
                  <motion.div key={i} className="h-1.5 w-1.5 rounded-full bg-primary/60"
                    animate={{ y: [0, -4, 0] }} transition={{ duration: 0.6, delay: i * 0.15, repeat: Infinity }} />
                ))}
              </div>
            </div>
          )}

          <div ref={bottomRef} />
        </CardContent>

        {/* Input */}
        <div className="p-3 border-t border-border/30">
          <div className="flex items-end gap-2">
            <Button
              variant="ghost" size="icon"
              className={`h-9 w-9 rounded-xl shrink-0 ${isRecording ? 'text-destructive bg-destructive/10' : ''}`}
              onClick={toggleVoice}
            >
              {isRecording ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </Button>
            <div className="flex-1 relative">
              <textarea
                ref={inputRef}
                value={input}
                onChange={e => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Ask about patient status, symptoms, protocols…"
                rows={1}
                className="w-full resize-none rounded-xl border border-border/40 bg-muted/30 px-3 py-2 text-xs focus:outline-none focus:ring-1 focus:ring-primary/30 max-h-24 overflow-y-auto leading-relaxed"
                style={{ height: 'auto', minHeight: '36px' }}
                onInput={e => {
                  const el = e.target as HTMLTextAreaElement;
                  el.style.height = 'auto';
                  el.style.height = Math.min(el.scrollHeight, 96) + 'px';
                }}
              />
            </div>
            <Button
              size="icon"
              className="h-9 w-9 rounded-xl shrink-0"
              onClick={() => sendMessage()}
              disabled={!input.trim() || loading}
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            </Button>
          </div>
          <p className="text-[9px] text-muted-foreground/50 text-center mt-1.5">Enter to send · Shift+Enter for new line</p>
        </div>
      </Card>
    </div>
  );
}
