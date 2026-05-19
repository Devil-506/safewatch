import { useState, useEffect, useRef, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Brain, Send, Loader2, Bot, User, Sparkles, Trash2, Mic, MicOff } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import ReactMarkdown from "react-markdown";
import { useToast } from "@/hooks/use-toast";

type Msg = { role: "user" | "assistant"; content: string; ts?: Date };

const SUGGESTIONS = [
  "Analyse les dernières données capteur et évalue le risque de chute",
  "Qu'indique un pattern de marche anormal chez un patient Alzheimer ?",
  "Explique le résultat de l'analyse IA actuelle en détail",
  "Quelles recommandations pour réduire le risque de crise nocturne ?",
  "Comment interpréter les valeurs de magnitude et gyroscope ?",
  "Génère un résumé clinique complet de la session en cours",
];

const AIAssistant = () => {
  const [messages,        setMessages]        = useState<Msg[]>([]);
  const [input,           setInput]           = useState("");
  const [isLoading,       setIsLoading]       = useState(false);
  const [patients,        setPatients]        = useState<{ id: string; name: string }[]>([]);
  const [selectedPatient, setSelectedPatient] = useState("");
  const [isRecording,     setIsRecording]     = useState(false);
  const scrollRef  = useRef<HTMLDivElement>(null);
  const recoRef    = useRef<any>(null);
  const { toast }  = useToast();

  const API_URL = import.meta.env.VITE_API_URL || "http://localhost:4000";
  const AI_URL = import.meta.env.VITE_AI_URL || import.meta.env.VITE_API_URL || "http://localhost:4000";
  useEffect(() => {
    supabase.from("patients").select("id, name").order("name").then(({ data }) => {
      setPatients(data || []);
      if (data?.length) setSelectedPatient(data[0].id);
    });
  }, []);

  useEffect(() => {
    if (scrollRef.current)
      scrollRef.current.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  const sendMessage = useCallback(async (override?: string) => {
    const text = (override || input).trim();
    if (!text || isLoading) return;

    const userMsg: Msg = { role: "user", content: text, ts: new Date() };
    setMessages(prev => [...prev, userMsg]);
    setInput("");
    setIsLoading(true);

    let assistantSoFar = "";

    try {
      const sessRes = await supabase.auth.getSession();
      const token   = sessRes.data.session?.access_token;

      const resp = await fetch(`${AI_URL}/api/public/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          messages: [...messages, userMsg].map(m => ({ role: m.role, content: m.content })),
          patient_id: selectedPatient || undefined,
        }),
      });

      if (!resp.ok) {
        const err = await resp.json().catch(() => ({ error: `Error ${resp.status}` }));
        throw new Error(err.error || `Request failed: ${resp.status}`);
      }

      if (!resp.body) throw new Error("No response stream");

      const reader  = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer    = "";

      const upsert = (chunk: string) => {
        assistantSoFar += chunk;
        setMessages(prev => {
          const last = prev[prev.length - 1];
          if (last?.role === "assistant") {
            return prev.map((m, i) => i === prev.length - 1 ? { ...m, content: assistantSoFar } : m);
          }
          return [...prev, { role: "assistant", content: assistantSoFar, ts: new Date() }];
        });
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let idx: number;
        while ((idx = buffer.indexOf("\n")) !== -1) {
          let line = buffer.slice(0, idx).trim();
          buffer   = buffer.slice(idx + 1);
          if (!line.startsWith("data: ")) continue;
          const payload = line.slice(6).trim();
          if (payload === "[DONE]") break;
          try {
            const parsed  = JSON.parse(payload);
            const content = parsed.choices?.[0]?.delta?.content;
            if (content) upsert(content);
          } catch { /* partial chunk, keep buffering */ }
        }
      }

      // Ensure final content is set
      if (!assistantSoFar) {
        upsert("Je n'ai pas reçu de réponse du serveur. Vérifiez que le backend est en ligne.");
      }

    } catch (e: any) {
      toast({ title: "Erreur IA", description: e.message, variant: "destructive" });
      setMessages(prev => prev.filter(m => m !== userMsg));
    } finally {
      setIsLoading(false);
    }
  }, [input, isLoading, messages, selectedPatient, API_URL]);

  const toggleVoice = () => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) { toast({ title: "Non supporté", description: "Reconnaissance vocale indisponible sur ce navigateur." }); return; }

    if (isRecording) {
      recoRef.current?.stop();
      setIsRecording(false);
      return;
    }

    const reco    = new SR();
    reco.lang     = "fr-FR";
    reco.continuous   = false;
    reco.onresult = (e: any) => { setInput(e.results[0][0].transcript); setIsRecording(false); };
    reco.onerror  = () => setIsRecording(false);
    reco.onend    = () => setIsRecording(false);
    recoRef.current = reco;
    reco.start();
    setIsRecording(true);
  };

  const patientName = patients.find(p => p.id === selectedPatient)?.name;

  return (
    <div className="flex flex-col h-[calc(100vh-5rem)] max-h-[calc(100vh-5rem)]">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-2">
          <Brain className="h-5 w-5 text-primary" />
          <h1 className="text-lg md:text-2xl font-bold">AI Assistant</h1>
          <span className="text-[10px] bg-primary/10 text-primary px-2 py-0.5 rounded-full font-medium">
            SafeWatch AI
          </span>
        </div>
        <div className="flex items-center gap-2">
          {patients.length > 0 && (
            <Select value={selectedPatient} onValueChange={setSelectedPatient}>
              <SelectTrigger className="w-[140px] sm:w-[180px] rounded-xl h-8 text-xs">
                <SelectValue placeholder="Contexte patient" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Aucun patient</SelectItem>
                {patients.map(p => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
          {messages.length > 0 && (
            <Button variant="ghost" size="icon" className="h-8 w-8 rounded-xl" onClick={() => setMessages([])}>
              <Trash2 className="h-4 w-4" />
            </Button>
          )}
        </div>
      </div>

      {/* Patient context pill */}
      {patientName && (
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-primary/5 border border-primary/15 text-[10px] mb-2">
          <Brain className="h-3 w-3 text-primary" />
          <span className="text-muted-foreground">Contextualisé pour :</span>
          <span className="font-semibold text-foreground">{patientName}</span>
        </div>
      )}

      {/* Messages area */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto space-y-3 pr-1 mb-3">
        {/* Welcome screen */}
        {messages.length === 0 && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="flex flex-col items-center justify-center h-full text-center px-4"
          >
            <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center mb-4">
              <Sparkles className="h-8 w-8 text-primary" />
            </div>
            <h2 className="text-lg font-semibold mb-1">SafeWatch AI</h2>
            <p className="text-sm text-muted-foreground mb-6 max-w-md">
              Assistant clinique intelligent pour la surveillance Alzheimer. Posez vos questions sur l'état du patient,
              l'analyse des capteurs, la prévention des chutes ou les recommandations de soins.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full max-w-lg">
              {SUGGESTIONS.map((s, i) => (
                <Button
                  key={i}
                  variant="outline"
                  className="text-xs text-left h-auto py-3 px-4 rounded-xl justify-start"
                  onClick={() => sendMessage(s)}
                >
                  <Sparkles className="h-3 w-3 mr-2 text-primary shrink-0" />
                  {s}
                </Button>
              ))}
            </div>
          </motion.div>
        )}

        {/* Chat messages */}
        <AnimatePresence>
          {messages.map((msg, i) => (
            <motion.div
              key={i}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className={`flex gap-2 ${msg.role === "user" ? "justify-end" : "justify-start"}`}
            >
              {msg.role === "assistant" && (
                <div className="w-7 h-7 rounded-lg bg-primary/10 flex items-center justify-center shrink-0 mt-1">
                  <Bot className="h-4 w-4 text-primary" />
                </div>
              )}
              <div className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm ${
                msg.role === "user"
                  ? "bg-primary text-primary-foreground rounded-tr-sm"
                  : "bg-muted/50 border border-border/50 rounded-tl-sm"
              }`}>
                {msg.role === "assistant" ? (
                  <div className="prose prose-sm dark:prose-invert max-w-none [&>p]:mb-2 [&>ul]:mb-2 [&>ol]:mb-2 [&>h3]:text-sm [&>h3]:font-semibold [&>h3]:mb-1">
                    <ReactMarkdown>{msg.content || "▋"}</ReactMarkdown>
                  </div>
                ) : (
                  <p>{msg.content}</p>
                )}
                {msg.ts && (
                  <p className={`text-[9px] mt-1 opacity-40 ${msg.role === "user" ? "text-right" : ""}`}>
                    {msg.ts.toLocaleTimeString()}
                  </p>
                )}
              </div>
              {msg.role === "user" && (
                <div className="w-7 h-7 rounded-lg bg-secondary flex items-center justify-center shrink-0 mt-1">
                  <User className="h-4 w-4" />
                </div>
              )}
            </motion.div>
          ))}
        </AnimatePresence>

        {/* Typing indicator */}
        {isLoading && messages[messages.length - 1]?.role !== "assistant" && (
          <div className="flex gap-2 items-start">
            <div className="w-7 h-7 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
              <Bot className="h-4 w-4 text-primary" />
            </div>
            <div className="bg-muted/50 border border-border/50 rounded-2xl rounded-tl-sm px-4 py-3 flex items-center gap-1.5">
              {[0,1,2].map(i => (
                <motion.div key={i} className="h-1.5 w-1.5 rounded-full bg-primary/60"
                  animate={{ y: [0, -4, 0] }}
                  transition={{ duration: 0.6, delay: i * 0.15, repeat: Infinity }} />
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Input */}
      <Card className="glass rounded-2xl p-3 border-primary/20">
        <div className="flex gap-2 items-end">
          <Button
            variant="ghost" size="icon"
            className={`h-10 w-10 rounded-xl shrink-0 ${isRecording ? "text-destructive bg-destructive/10" : ""}`}
            onClick={toggleVoice}
          >
            {isRecording ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          </Button>
          <Textarea
            placeholder="Posez votre question sur le patient, les capteurs, les risques…"
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); } }}
            className="min-h-[44px] max-h-[120px] resize-none rounded-xl border-0 bg-transparent focus-visible:ring-0 text-sm flex-1"
            rows={1}
          />
          <Button
            onClick={() => sendMessage()}
            disabled={!input.trim() || isLoading}
            size="icon"
            className="rounded-xl h-10 w-10 shrink-0"
          >
            {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          </Button>
        </div>
        <p className="text-[9px] text-muted-foreground/40 text-center mt-1.5">
          Entrée pour envoyer · Maj+Entrée pour nouvelle ligne
        </p>
      </Card>
    </div>
  );
};

export default AIAssistant;
