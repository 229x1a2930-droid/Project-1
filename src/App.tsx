/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { 
  Mic, 
  MicOff, 
  Play, 
  Square, 
  Loader2, 
  ChevronRight, 
  Target, 
  ClipboardList, 
  Lightbulb,
  History,
  MessageSquare,
  Volume2,
  Download,
  FileText,
  User,
  Calendar,
  CheckCircle2,
  Circle,
  Clock,
  AlertCircle,
  Timer,
  ShieldAlert,
  LayoutGrid,
  List,
  Link2,
  Menu,
  X,
  Presentation,
  Send
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import Markdown from 'react-markdown';
import { generateRoadmap, textToSpeech, RoadmapResponse, Task, Risk } from './lib/gemini';
import { downloadMarkdown, downloadPDF } from './lib/export';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  roadmap?: RoadmapResponse;
}

export default function App() {
  const [isListening, setIsListening] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [textInput, setTextInput] = useState('');
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);
  const [currentRoadmap, setCurrentRoadmap] = useState<RoadmapResponse | null>(null);
  const [viewMode, setViewMode] = useState<'roadmap' | 'kanban'>('roadmap');
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isPresenting, setIsPresenting] = useState(false);
  const [activePresentationPhase, setActivePresentationPhase] = useState(0);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  
  const updateTask = (phaseIdx: number, taskId: string, updates: Partial<Task>) => {
    if (!currentRoadmap) return;
    
    const newRoadmap = {
      ...currentRoadmap,
      phases: currentRoadmap.phases.map((phase, pIdx) => {
        if (pIdx !== phaseIdx) return phase;
        return {
          ...phase,
          tasks: phase.tasks.map(task => 
            task.id === taskId ? { ...task, ...updates } : task
          )
        };
      })
    };
    
    setCurrentRoadmap(newRoadmap);
  };

  const updateRisk = (phaseIdx: number, riskId: string, updates: Partial<Risk>) => {
    if (!currentRoadmap) return;
    
    const newRoadmap = {
      ...currentRoadmap,
      phases: currentRoadmap.phases.map((phase, pIdx) => {
        if (pIdx !== phaseIdx) return phase;
        return {
          ...phase,
          risks: phase.risks.map(risk => 
            risk.id === riskId ? { ...risk, ...updates } : risk
          )
        };
      })
    };
    
    setCurrentRoadmap(newRoadmap);
  };

  const handleDragStart = (e: React.DragEvent, pIdx: number, taskId: string) => {
    e.dataTransfer.setData('application/json', JSON.stringify({ pIdx, taskId }));
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDrop = (e: React.DragEvent, newStatus: Task['status']) => {
    e.preventDefault();
    try {
      const data = e.dataTransfer.getData('application/json');
      if (data) {
        const { pIdx, taskId } = JSON.parse(data);
        updateTask(pIdx, taskId, { status: newStatus });
      }
    } catch (err) {
      console.error('Failed to parse drag data', err);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  };

  const calculateProgress = (tasks: Task[]) => {
    if (tasks.length === 0) return 0;
    const completed = tasks.filter(t => t.status === 'done').length;
    return Math.round((completed / tasks.length) * 100);
  };

  const overallProgress = currentRoadmap 
    ? calculateProgress(currentRoadmap.phases.flatMap(p => p.tasks))
    : 0;

  // Web Speech API
  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SpeechRecognition) {
      recognitionRef.current = new SpeechRecognition();
      recognitionRef.current.continuous = false;
      recognitionRef.current.interimResults = true;

      recognitionRef.current.onresult = (event: any) => {
        const current = event.resultIndex;
        const transcriptText = event.results[current][0].transcript;
        setTranscript(transcriptText);
      };

      recognitionRef.current.onerror = (event: any) => {
        console.error("Speech recognition error:", event.error);
        setIsListening(false);
        if (event.error === 'not-allowed') {
          alert("Microphone access was denied. Please check your browser permissions or try opening the app in a new tab.");
        } else {
          alert(`Speech recognition error: ${event.error}`);
        }
      };

      recognitionRef.current.onend = () => {
        setIsListening(false);
      };
    } else {
      console.warn("Speech recognition is not supported in this browser.");
    }
  }, []);

  const toggleListening = () => {
    if (!recognitionRef.current) {
      alert("Speech recognition is not supported in your browser. Please try using Chrome, Edge, or Safari.");
      return;
    }
    
    if (isListening) {
      recognitionRef.current?.stop();
    } else {
      setTranscript('');
      try {
        recognitionRef.current?.start();
        setIsListening(true);
      } catch (error) {
        console.error("Failed to start speech recognition:", error);
        setIsListening(false);
      }
    }
  };

  const handleProcessRequest = async (text: string) => {
    if (!text.trim()) return;
    
    setIsProcessing(true);
    setChatHistory(prev => [...prev, { role: 'user', content: text }]);
    
    try {
      const roadmap = await generateRoadmap(text);
      setCurrentRoadmap(roadmap);
      
      const assistantMessage: ChatMessage = { 
        role: 'assistant', 
        content: roadmap.summary,
        roadmap 
      };
      
      setChatHistory(prev => [...prev, assistantMessage]);

      // Generate and play TTS for the summary
      const audioData = await textToSpeech(roadmap.summary);
      if (audioData) {
        setAudioUrl(audioData);
      }
    } catch (error) {
      console.error("Error processing request:", error);
      setChatHistory(prev => [...prev, { role: 'assistant', content: "I'm sorry, I encountered an error while strategizing your roadmap. Please try again." }]);
    } finally {
      setIsProcessing(false);
      setTranscript('');
    }
  };

  useEffect(() => {
    if (transcript && !isListening) {
      handleProcessRequest(transcript);
    }
  }, [isListening]);

  const stopAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      setIsPlaying(false);
    }
  };

  useEffect(() => {
    if (audioUrl && audioRef.current) {
      audioRef.current.play();
      setIsPlaying(true);
    }
  }, [audioUrl]);

  return (
    <div className="min-h-screen bg-[#0a0502] text-[#e0d8d0] font-sans selection:bg-[#ff4e00]/30">
      {/* Menu Button */}
      <div className="fixed top-6 left-6 z-50">
        <button
          onClick={() => setIsMenuOpen(!isMenuOpen)}
          className="p-3 bg-white/5 backdrop-blur-xl border border-white/10 rounded-2xl hover:bg-white/10 transition-all group"
        >
          {isMenuOpen ? (
            <X className="w-6 h-6 text-white" />
          ) : (
            <Menu className="w-6 h-6 text-white group-hover:text-[#ff4e00] transition-colors" />
          )}
        </button>
      </div>

      {/* Sidebar Menu */}
      <AnimatePresence>
        {isMenuOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsMenuOpen(false)}
              className="fixed inset-0 bg-black/60 backdrop-blur-sm z-40"
            />
            <motion.div
              initial={{ x: -300 }}
              animate={{ x: 0 }}
              exit={{ x: -300 }}
              className="fixed top-0 left-0 bottom-0 w-80 bg-[#0a0502] border-r border-white/10 z-50 p-8 pt-24 flex flex-col gap-8"
            >
              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-widest text-[#e0d8d0]/40">Navigation</h3>
                <div className="space-y-1">
                  <button
                    onClick={() => {
                      setIsMenuOpen(false);
                      if (currentRoadmap) setIsPresenting(true);
                    }}
                    disabled={!currentRoadmap}
                    className={cn(
                      "w-full flex items-center gap-3 p-4 rounded-2xl transition-all text-left group",
                      currentRoadmap ? "hover:bg-white/5 text-white" : "opacity-30 cursor-not-allowed"
                    )}
                  >
                    <Presentation className="w-5 h-5 text-[#ff4e00]" />
                    <div>
                      <p className="font-bold text-sm">Roadmap Presentation</p>
                      <p className="text-[10px] text-[#e0d8d0]/40 uppercase">View as a neat presentation</p>
                    </div>
                  </button>
                </div>
              </div>

              {currentRoadmap && (
                <div className="mt-auto p-6 bg-[#ff4e00]/5 border border-[#ff4e00]/20 rounded-3xl">
                  <p className="text-[10px] uppercase font-bold text-[#ff4e00] mb-2">Active Project</p>
                  <p className="text-lg font-serif italic text-white leading-tight">{currentRoadmap.projectName}</p>
                </div>
              )}
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Presentation Mode Overlay */}
      <AnimatePresence>
        {isPresenting && currentRoadmap && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] bg-[#0a0502] flex flex-col"
          >
            <div className="absolute top-8 right-8 z-10">
              <button
                onClick={() => setIsPresenting(false)}
                className="p-4 bg-white/5 border border-white/10 rounded-full hover:bg-white/10 transition-all"
              >
                <X className="w-6 h-6 text-white" />
              </button>
            </div>

            <div className="flex-1 flex flex-col items-center justify-center p-12 max-w-4xl mx-auto w-full">
              <AnimatePresence mode="wait">
                <motion.div
                  key={activePresentationPhase}
                  initial={{ opacity: 0, y: 40, scale: 0.95 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -40, scale: 0.95 }}
                  transition={{ duration: 0.6, ease: "easeOut" }}
                  className="w-full space-y-12"
                >
                  <div className="text-center space-y-4">
                    <motion.span 
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{ delay: 0.3 }}
                      className="text-[#ff4e00] font-mono text-sm tracking-[0.5em] uppercase"
                    >
                      Phase 0{activePresentationPhase + 1}
                    </motion.span>
                    <h2 className="text-7xl font-serif italic text-white leading-tight">
                      {currentRoadmap.phases[activePresentationPhase].title}
                    </h2>
                    <p className="text-xl text-[#e0d8d0]/60 font-light max-w-2xl mx-auto">
                      {currentRoadmap.phases[activePresentationPhase].pmRationale}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                    <div className="space-y-6">
                      <h4 className="text-xs font-bold uppercase tracking-widest text-[#ff4e00]/60 flex items-center gap-2">
                        <Target className="w-4 h-4" /> Strategic Goals
                      </h4>
                      <ul className="space-y-4">
                        {currentRoadmap.phases[activePresentationPhase].goals.map((goal, i) => (
                          <motion.li 
                            initial={{ opacity: 0, x: -20 }}
                            animate={{ opacity: 1, x: 0 }}
                            transition={{ delay: 0.4 + (i * 0.1) }}
                            key={i} 
                            className="text-lg text-[#e0d8d0]/80 flex items-start gap-3"
                          >
                            <span className="w-1.5 h-1.5 rounded-full bg-[#ff4e00] mt-2.5 shrink-0" />
                            {goal}
                          </motion.li>
                        ))}
                      </ul>
                    </div>
                    <div className="space-y-6">
                      <h4 className="text-xs font-bold uppercase tracking-widest text-[#ff4e00]/60 flex items-center gap-2">
                        <MessageSquare className="w-4 h-4" /> Key Features
                      </h4>
                      <div className="flex flex-wrap gap-3">
                        {currentRoadmap.phases[activePresentationPhase].features.map((feature, i) => (
                          <motion.span 
                            initial={{ opacity: 0, scale: 0.8 }}
                            animate={{ opacity: 1, scale: 1 }}
                            transition={{ delay: 0.5 + (i * 0.1) }}
                            key={i} 
                            className="px-4 py-2 bg-white/5 border border-white/10 rounded-2xl text-sm text-[#e0d8d0]/80"
                          >
                            {feature}
                          </motion.span>
                        ))}
                      </div>
                    </div>
                  </div>
                </motion.div>
              </AnimatePresence>
            </div>

            {/* Navigation Controls */}
            <div className="p-12 border-t border-white/5 flex items-center justify-between">
              <div className="flex gap-2">
                {currentRoadmap.phases.map((_, i) => (
                  <button
                    key={i}
                    onClick={() => setActivePresentationPhase(i)}
                    className={cn(
                      "w-12 h-1.5 rounded-full transition-all duration-500",
                      activePresentationPhase === i ? "bg-[#ff4e00] w-24" : "bg-white/10 hover:bg-white/20"
                    )}
                  />
                ))}
              </div>
              <div className="flex gap-4">
                <button
                  onClick={() => setActivePresentationPhase(prev => Math.max(0, prev - 1))}
                  disabled={activePresentationPhase === 0}
                  className="px-8 py-4 rounded-2xl border border-white/10 hover:bg-white/5 disabled:opacity-20 transition-all font-bold uppercase text-xs tracking-widest"
                >
                  Previous
                </button>
                <button
                  onClick={() => {
                    if (activePresentationPhase < currentRoadmap.phases.length - 1) {
                      setActivePresentationPhase(prev => prev + 1);
                    } else {
                      setIsPresenting(false);
                    }
                  }}
                  className="px-8 py-4 rounded-2xl bg-[#ff4e00] text-black hover:bg-[#ff4e00]/90 transition-all font-bold uppercase text-xs tracking-widest"
                >
                  {activePresentationPhase === currentRoadmap.phases.length - 1 ? "Finish" : "Next Phase"}
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Atmospheric Background */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-[-10%] left-[-10%] w-[60%] h-[60%] bg-[#3a1510] rounded-full blur-[120px] opacity-40 animate-pulse" />
        <div className="absolute bottom-[-10%] right-[-10%] w-[50%] h-[50%] bg-[#ff4e00] rounded-full blur-[150px] opacity-20" />
      </div>

      <main className="relative z-10 max-w-6xl mx-auto px-6 py-12 grid grid-cols-1 lg:grid-cols-12 gap-8">
        
        {/* Left Column: Voice Control & Chat */}
        <div className="lg:col-span-4 flex flex-col gap-6">
          <header className="mb-4">
            <h1 className="text-4xl font-serif italic text-white mb-2">PM Strategist</h1>
            <p className="text-sm text-[#e0d8d0]/60 uppercase tracking-widest">Iterative Product Intelligence</p>
          </header>

          {/* Voice Interface Card */}
          <div className="bg-white/5 backdrop-blur-3xl border border-white/10 rounded-3xl p-8 flex flex-col items-center justify-center gap-6 shadow-2xl">
            <div className="relative">
              <AnimatePresence>
                {isListening && (
                  <motion.div 
                    initial={{ scale: 0.8, opacity: 0 }}
                    animate={{ scale: 1.2, opacity: 1 }}
                    exit={{ scale: 0.8, opacity: 0 }}
                    className="absolute inset-0 bg-[#ff4e00]/20 rounded-full blur-xl"
                  />
                )}
              </AnimatePresence>
              
              <div className="flex gap-4">
                <button
                  onClick={toggleListening}
                  disabled={isProcessing}
                  className={cn(
                    "relative w-24 h-24 rounded-full flex items-center justify-center transition-all duration-500",
                    isListening ? "bg-[#ff4e00] scale-110 shadow-[0_0_30px_rgba(255,78,0,0.5)]" : "bg-white/10 hover:bg-white/20",
                    isProcessing && "opacity-50 cursor-not-allowed"
                  )}
                >
                  {isProcessing ? (
                    <Loader2 className="w-10 h-10 animate-spin text-white" />
                  ) : isListening ? (
                    <MicOff className="w-10 h-10 text-white" />
                  ) : (
                    <Mic className="w-10 h-10 text-white" />
                  )}
                </button>
                
                {isListening && (
                  <button
                    onClick={() => {
                      recognitionRef.current?.stop();
                      setIsListening(false);
                      setTranscript('');
                    }}
                    className="w-12 h-12 self-center rounded-full bg-red-500/20 border border-red-500/30 flex items-center justify-center hover:bg-red-500/40 transition-all"
                    title="Cancel Recording"
                  >
                    <Square className="w-4 h-4 text-red-500 fill-red-500" />
                  </button>
                )}
              </div>
            </div>

            <div className="text-center w-full">
              <p className="text-lg font-medium text-white">
                {isListening ? "Listening..." : isProcessing ? "Strategizing..." : "Tap to Speak"}
              </p>
              <p className="text-xs text-[#e0d8d0]/40 mt-2 uppercase tracking-tighter">
                Ask about your project idea
              </p>
              
              <div className="mt-6 flex gap-2 max-w-md mx-auto">
                <input
                  type="text"
                  value={textInput}
                  onChange={(e) => setTextInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && textInput.trim() && !isProcessing) {
                      handleProcessRequest(textInput);
                      setTextInput('');
                    }
                  }}
                  placeholder="Or type your idea here..."
                  className="flex-1 bg-black/20 border border-white/10 rounded-full px-4 py-2 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-[#ff4e00]/50 transition-colors"
                  disabled={isProcessing}
                />
                <button
                  onClick={() => {
                    if (textInput.trim() && !isProcessing) {
                      handleProcessRequest(textInput);
                      setTextInput('');
                    }
                  }}
                  disabled={!textInput.trim() || isProcessing}
                  className="bg-[#ff4e00] text-white p-2 rounded-full disabled:opacity-50 disabled:cursor-not-allowed hover:bg-[#ff4e00]/80 transition-colors"
                >
                  <Send className="w-5 h-5" />
                </button>
              </div>
            </div>

            {transcript && (
              <motion.div 
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="w-full mt-4 p-4 bg-black/20 rounded-xl border border-white/5 italic text-sm text-[#e0d8d0]/80"
              >
                "{transcript}"
              </motion.div>
            )}
          </div>

          {/* Chat History */}
          <div className="flex-1 bg-white/5 backdrop-blur-3xl border border-white/10 rounded-3xl p-6 overflow-hidden flex flex-col">
            <div className="flex items-center gap-2 mb-4 text-xs font-semibold uppercase tracking-widest text-[#e0d8d0]/40">
              <History className="w-4 h-4" />
              <span>Session History</span>
            </div>
            
            <div className="flex-1 overflow-y-auto space-y-4 pr-2 custom-scrollbar">
              {chatHistory.length === 0 && (
                <div className="h-full flex flex-col items-center justify-center text-center opacity-20">
                  <MessageSquare className="w-12 h-12 mb-2" />
                  <p className="text-xs">No strategic sessions yet</p>
                </div>
              )}
              {chatHistory.map((msg, i) => (
                <div 
                  key={i} 
                  className={cn(
                    "p-3 rounded-2xl text-sm",
                    msg.role === 'user' ? "bg-white/10 ml-8" : "bg-[#ff4e00]/10 mr-8 border border-[#ff4e00]/20"
                  )}
                >
                  <p className={cn("font-bold text-[10px] uppercase mb-1", msg.role === 'user' ? "text-white/40" : "text-[#ff4e00]")}>
                    {msg.role}
                  </p>
                  <p className="leading-relaxed">{msg.content}</p>
                  {msg.roadmap && (
                    <button 
                      onClick={() => setCurrentRoadmap(msg.roadmap!)}
                      className="mt-2 text-[10px] uppercase font-bold text-[#ff4e00] hover:underline flex items-center gap-1"
                    >
                      View Roadmap <ChevronRight className="w-3 h-3" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right Column: Roadmap Visualization */}
        <div className="lg:col-span-8">
          <AnimatePresence mode="wait">
            {currentRoadmap ? (
              <motion.div
                key={currentRoadmap.projectName}
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                id="roadmap-container"
                className="space-y-8"
              >
                <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/10 pb-6">
                    <div>
                      <h2 className="text-5xl font-serif italic text-white">{currentRoadmap.projectName}</h2>
                      <div className="flex items-center gap-2 mt-4">
                        <span className="px-3 py-1 bg-[#ff4e00] text-black text-[10px] font-black uppercase rounded-full">Strategic Roadmap</span>
                        <span className="text-xs text-[#e0d8d0]/40">Generated by Gemini 3.1 Pro</span>
                      </div>
                      <div className="mt-6 w-full max-w-md">
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-[10px] font-bold uppercase tracking-widest text-[#e0d8d0]/40">Overall Progress</span>
                          <span className="text-[10px] font-mono text-[#ff4e00]">{overallProgress}%</span>
                        </div>
                        <div className="h-1.5 w-full bg-white/5 rounded-full overflow-hidden border border-white/5">
                          <motion.div 
                            initial={{ width: 0 }}
                            animate={{ width: `${overallProgress}%` }}
                            transition={{ duration: 1, ease: "easeOut" }}
                            className="h-full bg-[#ff4e00] shadow-[0_0_10px_rgba(255,78,0,0.5)]"
                          />
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="flex bg-white/5 border border-white/10 rounded-full p-1 mr-2">
                        <button 
                          onClick={() => setViewMode('roadmap')}
                          className={cn(
                            "p-2 rounded-full transition-all",
                            viewMode === 'roadmap' ? "bg-[#ff4e00] text-black" : "text-[#e0d8d0]/40 hover:text-[#e0d8d0]"
                          )}
                          title="Roadmap View"
                        >
                          <List className="w-4 h-4" />
                        </button>
                        <button 
                          onClick={() => setViewMode('kanban')}
                          className={cn(
                            "p-2 rounded-full transition-all",
                            viewMode === 'kanban' ? "bg-[#ff4e00] text-black" : "text-[#e0d8d0]/40 hover:text-[#e0d8d0]"
                          )}
                          title="Kanban Board"
                        >
                          <LayoutGrid className="w-4 h-4" />
                        </button>
                      </div>
                      <button 
                        onClick={() => downloadMarkdown(currentRoadmap)}
                        className="p-3 bg-white/5 rounded-full hover:bg-white/10 transition-colors border border-white/10"
                        title="Export to Markdown"
                      >
                        <FileText className="w-5 h-5 text-[#e0d8d0]/60" />
                      </button>
                      <button 
                        onClick={() => downloadPDF('roadmap-container', currentRoadmap.projectName)}
                        className="p-3 bg-white/5 rounded-full hover:bg-white/10 transition-colors border border-white/10"
                        title="Export to PDF"
                      >
                        <Download className="w-5 h-5 text-[#e0d8d0]/60" />
                      </button>
                      <button 
                        onClick={() => {
                          if (isPlaying) {
                            stopAudio();
                          } else if (audioUrl) {
                            audioRef.current?.play();
                            setIsPlaying(true);
                          }
                        }}
                        className="p-3 bg-white/10 rounded-full hover:bg-white/20 transition-colors"
                        title={isPlaying ? "Stop Summary" : "Play Summary"}
                      >
                        {isPlaying ? (
                          <Square className="w-5 h-5 text-[#ff4e00] fill-[#ff4e00]" />
                        ) : (
                          <Volume2 className="w-5 h-5 text-[#ff4e00]" />
                        )}
                      </button>
                    </div>
                  </div>

                <div className="prose prose-invert max-w-none">
                  <p className="text-xl text-[#e0d8d0]/80 leading-relaxed font-light italic">
                    {currentRoadmap.summary}
                  </p>
                </div>

                {viewMode === 'roadmap' ? (
                  <>
                    {/* Starting Point & MVP Features */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="bg-[#ff4e00]/5 border border-[#ff4e00]/20 rounded-3xl p-6">
                    <div className="flex items-center gap-2 mb-4 text-[#ff4e00]">
                      <Play className="w-5 h-5" />
                      <span className="text-xs font-bold uppercase tracking-widest">Where to Begin</span>
                    </div>
                    <p className="text-sm leading-relaxed text-[#e0d8d0]/90">
                      {currentRoadmap.startingPoint}
                    </p>
                  </div>
                  <div className="bg-white/5 border border-white/10 rounded-3xl p-6">
                    <div className="flex items-center gap-2 mb-4 text-white">
                      <Target className="w-5 h-5" />
                      <span className="text-xs font-bold uppercase tracking-widest">Core MVP Features</span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {currentRoadmap.mvpFeatures.map((feature, i) => (
                        <span key={i} className="px-3 py-1 bg-white/5 border border-white/10 rounded-full text-[10px] text-[#e0d8d0]/70">
                          {feature}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-6">
                  {currentRoadmap.phases.map((phase, idx) => (
                    <motion.div 
                      key={idx}
                      initial={{ opacity: 0, y: 20 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: idx * 0.1 }}
                      className="group bg-white/5 hover:bg-white/[0.08] border border-white/10 rounded-3xl p-8 transition-all duration-500"
                    >
                      <div className="flex flex-col md:flex-row gap-8">
                        <div className="md:w-1/4">
                          <div className="relative inline-block">
                            <span className="text-6xl font-serif italic text-white/10 group-hover:text-[#ff4e00]/20 transition-colors duration-500">
                              0{idx + 1}
                            </span>
                            <div className="absolute -bottom-2 left-0 w-full h-1 bg-white/5 rounded-full overflow-hidden">
                              <motion.div 
                                initial={{ width: 0 }}
                                animate={{ width: `${calculateProgress(phase.tasks)}%` }}
                                className="h-full bg-[#ff4e00]/40"
                              />
                            </div>
                          </div>
                          <h3 className="text-xl font-bold text-white mt-4 uppercase tracking-tighter">{phase.title}</h3>
                          <div className="flex items-center justify-between mt-1">
                            <p className="text-[10px] text-[#ff4e00] font-black uppercase tracking-[0.2em]">{phase.phase}</p>
                            <span className="text-[9px] font-mono text-white/20">{calculateProgress(phase.tasks)}%</span>
                          </div>
                        </div>
                        
                        <div className="md:w-3/4 space-y-6">
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                            <div>
                              <div className="flex items-center gap-2 mb-3 text-[#ff4e00]">
                                <Target className="w-4 h-4" />
                                <span className="text-[10px] font-bold uppercase tracking-widest">Strategic Goals</span>
                              </div>
                              <ul className="space-y-2">
                                {phase.goals.map((goal, i) => (
                                  <li key={i} className="text-sm text-[#e0d8d0]/70 flex items-start gap-2">
                                    <span className="w-1 h-1 rounded-full bg-[#ff4e00] mt-2 shrink-0" />
                                    {goal}
                                  </li>
                                ))}
                              </ul>
                            </div>
                            <div>
                              <div className="flex items-center gap-2 mb-3 text-[#ff4e00]">
                                <ClipboardList className="w-4 h-4" />
                                <span className="text-[10px] font-bold uppercase tracking-widest">Key Tasks</span>
                              </div>
                              <div className="space-y-3">
                                {phase.tasks.map((task) => (
                                  <motion.div 
                                    key={task.id} 
                                    layout
                                    initial={false}
                                    animate={{ 
                                      scale: task.status === 'done' ? 0.98 : 1,
                                      opacity: task.status === 'done' ? 0.7 : 1,
                                      borderColor: task.status === 'in-progress' ? 'rgba(255, 78, 0, 0.3)' : 'rgba(255, 255, 255, 0.1)',
                                      backgroundColor: task.status === 'in-progress' ? 'rgba(255, 78, 0, 0.03)' : 'rgba(255, 255, 255, 0.05)'
                                    }}
                                    className={cn(
                                      "border rounded-xl p-4 group/task hover:border-[#ff4e00]/30 transition-colors relative overflow-hidden",
                                      task.priority === 'high' ? "border-l-4 border-l-red-500/50" :
                                      task.priority === 'medium' ? "border-l-4 border-l-yellow-500/50" :
                                      "border-l-4 border-l-blue-500/50"
                                    )}
                                  >
                                    <div className="flex items-start justify-between gap-3">
                                      <div className="flex-1">
                                        <div className="flex items-center gap-2 mb-2">
                                          <button 
                                            onClick={() => {
                                              const nextStatus: Task['status'] = 
                                                task.status === 'todo' ? 'in-progress' : 
                                                task.status === 'in-progress' ? 'done' : 'todo';
                                              updateTask(idx, task.id, { status: nextStatus });
                                            }}
                                            className={cn(
                                              "relative w-5 h-5 rounded-full border flex items-center justify-center transition-all duration-300",
                                              task.status === 'done' ? "bg-[#ff4e00] border-[#ff4e00]" : "border-white/20 hover:border-[#ff4e00]"
                                            )}
                                          >
                                            <AnimatePresence mode="wait">
                                              {task.status === 'done' && (
                                                <motion.div
                                                  key="done"
                                                  initial={{ scale: 0.5, opacity: 0 }}
                                                  animate={{ scale: 1, opacity: 1 }}
                                                  exit={{ scale: 0.5, opacity: 0 }}
                                                  className="flex items-center justify-center"
                                                >
                                                  <motion.svg
                                                    viewBox="0 0 24 24"
                                                    fill="none"
                                                    stroke="currentColor"
                                                    strokeWidth="4"
                                                    strokeLinecap="round"
                                                    strokeLinejoin="round"
                                                    className="w-3 h-3 text-black"
                                                  >
                                                    <motion.path
                                                      d="M20 6L9 17l-5-5"
                                                      initial={{ pathLength: 0 }}
                                                      animate={{ pathLength: 1 }}
                                                      transition={{ duration: 0.3, ease: "easeOut" }}
                                                    />
                                                  </motion.svg>
                                                </motion.div>
                                              )}
                                              {task.status === 'in-progress' && (
                                                <motion.div
                                                  key="in-progress"
                                                  initial={{ scale: 0 }}
                                                  animate={{ 
                                                    scale: [1, 1.5, 1],
                                                    opacity: [1, 0.4, 1]
                                                  }}
                                                  exit={{ scale: 0 }}
                                                  transition={{ 
                                                    repeat: Infinity, 
                                                    duration: 2,
                                                    ease: "easeInOut"
                                                  }}
                                                  className="w-1.5 h-1.5 rounded-full bg-[#ff4e00] shadow-[0_0_8px_rgba(255,78,0,0.8)]"
                                                />
                                              )}
                                            </AnimatePresence>
                                            
                                            {/* Subtle pulsing ring for in-progress */}
                                            {task.status === 'in-progress' && (
                                              <motion.div 
                                                layoutId={`pulse-${task.id}`}
                                                className="absolute inset-0 rounded-full border border-[#ff4e00]"
                                                animate={{ 
                                                  scale: [1, 1.4],
                                                  opacity: [0.5, 0]
                                                }}
                                                transition={{ 
                                                  repeat: Infinity, 
                                                  duration: 2,
                                                  ease: "easeOut"
                                                }}
                                              />
                                            )}
                                          </button>
                                          <div className="relative">
                                            <p className={cn(
                                              "text-sm font-medium transition-colors duration-500",
                                              task.status === 'done' ? "text-[#e0d8d0]/30" : "text-[#e0d8d0]"
                                            )}>
                                              {task.description}
                                            </p>
                                            <AnimatePresence>
                                              {task.status === 'done' && (
                                                <motion.div 
                                                  initial={{ width: 0 }}
                                                  animate={{ width: '100%' }}
                                                  exit={{ width: 0 }}
                                                  className="absolute left-0 top-1/2 h-[1px] bg-[#ff4e00]/40"
                                                />
                                              )}
                                            </AnimatePresence>
                                          </div>
                                        </div>
                                        
                                        <div className="flex flex-wrap items-center gap-4 mt-3">
                                          <div className="flex items-center gap-1.5">
                                            <User className="w-3 h-3 text-[#ff4e00]/60" />
                                            <input 
                                              type="text" 
                                              value={task.owner}
                                              onChange={(e) => updateTask(idx, task.id, { owner: e.target.value })}
                                              className="bg-transparent border-none p-0 text-[10px] text-[#e0d8d0]/60 focus:ring-0 w-24 placeholder:text-white/10"
                                              placeholder="Assign owner..."
                                            />
                                          </div>
                                          <div className="flex items-center gap-1.5">
                                            <Calendar className="w-3 h-3 text-[#ff4e00]/60" />
                                            <input 
                                              type="text" 
                                              value={task.deadline}
                                              onChange={(e) => updateTask(idx, task.id, { deadline: e.target.value })}
                                              className="bg-transparent border-none p-0 text-[10px] text-[#e0d8d0]/60 focus:ring-0 w-20 placeholder:text-white/10"
                                              placeholder="Set deadline..."
                                            />
                                          </div>
                                          <div className="flex items-center gap-1.5">
                                            <Timer className="w-3 h-3 text-[#ff4e00]/60" />
                                            <input 
                                              type="text" 
                                              value={task.estimation}
                                              onChange={(e) => updateTask(idx, task.id, { estimation: e.target.value })}
                                              className="bg-transparent border-none p-0 text-[10px] text-[#e0d8d0]/60 focus:ring-0 w-24 placeholder:text-white/10"
                                              placeholder="Estimation (e.g. 2h)..."
                                            />
                                          </div>
                                          <div className="flex items-center gap-1.5">
                                            {task.status === 'todo' && <Circle className="w-3 h-3 text-white/20" />}
                                            {task.status === 'in-progress' && <Clock className="w-3 h-3 text-[#ff4e00]" />}
                                            {task.status === 'done' && <CheckCircle2 className="w-3 h-3 text-[#ff4e00]" />}
                                            <span className="text-[10px] uppercase font-bold text-[#ff4e00]/60">
                                              {task.status.replace('-', ' ')}
                                            </span>
                                          </div>
                                          <div className="flex items-center gap-1.5">
                                            <button
                                              onClick={() => {
                                                const priorities: Task['priority'][] = ['low', 'medium', 'high'];
                                                const nextPriority = priorities[(priorities.indexOf(task.priority) + 1) % priorities.length];
                                                updateTask(idx, task.id, { priority: nextPriority });
                                              }}
                                              className={cn(
                                                "flex items-center gap-1 px-1.5 py-0.5 rounded-full border text-[9px] font-bold uppercase tracking-wider transition-all",
                                                task.priority === 'high' ? "bg-red-500/10 border-red-500/30 text-red-500" :
                                                task.priority === 'medium' ? "bg-yellow-500/10 border-yellow-500/30 text-yellow-500" :
                                                "bg-blue-500/10 border-blue-500/30 text-blue-500"
                                              )}
                                            >
                                              <AlertCircle className="w-2.5 h-2.5" />
                                              {task.priority}
                                            </button>
                                          </div>
                                          {task.dependencies.length > 0 && (
                                            <div className="flex items-center gap-1.5">
                                              <Link2 className="w-3 h-3 text-[#ff4e00]/60" />
                                              <div className="flex flex-wrap gap-1">
                                                {task.dependencies.map(depId => (
                                                  <span key={depId} className="text-[9px] text-[#ff4e00]/40 italic">
                                                    #{depId.slice(0, 4)}
                                                  </span>
                                                ))}
                                              </div>
                                            </div>
                                          )}
                                        </div>
                                      </div>
                                    </div>
                                  </motion.div>
                                ))}
                              </div>
                            </div>
                          </div>

                          <div className="pt-6 border-t border-white/5">
                            <div className="flex items-center gap-2 mb-3 text-[#ff4e00]/60">
                              <ShieldAlert className="w-4 h-4" />
                              <span className="text-[10px] font-bold uppercase tracking-widest">Potential Risks & Mitigation</span>
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                              {phase.risks.map((risk) => (
                                <div key={risk.id} className="bg-red-500/5 border border-red-500/10 rounded-xl p-4 space-y-2">
                                  <div className="flex flex-col gap-1">
                                    <div className="flex items-center justify-between">
                                      <span className="text-[9px] uppercase font-bold text-red-500/60">Risk</span>
                                      <div className="flex gap-2">
                                        <button
                                          onClick={() => {
                                            const levels: Risk['impact'][] = ['low', 'medium', 'high'];
                                            const next = levels[(levels.indexOf(risk.impact) + 1) % levels.length];
                                            updateRisk(idx, risk.id, { impact: next });
                                          }}
                                          className={cn(
                                            "px-1.5 py-0.5 rounded text-[8px] font-bold uppercase border transition-all",
                                            risk.impact === 'high' ? "bg-red-500/20 border-red-500/40 text-red-500" :
                                            risk.impact === 'medium' ? "bg-yellow-500/20 border-yellow-500/40 text-yellow-500" :
                                            "bg-blue-500/20 border-blue-500/40 text-blue-500"
                                          )}
                                          title="Impact"
                                        >
                                          Imp: {risk.impact}
                                        </button>
                                        <button
                                          onClick={() => {
                                            const levels: Risk['probability'][] = ['low', 'medium', 'high'];
                                            const next = levels[(levels.indexOf(risk.probability) + 1) % levels.length];
                                            updateRisk(idx, risk.id, { probability: next });
                                          }}
                                          className={cn(
                                            "px-1.5 py-0.5 rounded text-[8px] font-bold uppercase border transition-all",
                                            risk.probability === 'high' ? "bg-red-500/20 border-red-500/40 text-red-500" :
                                            risk.probability === 'medium' ? "bg-yellow-500/20 border-yellow-500/40 text-yellow-500" :
                                            "bg-blue-500/20 border-blue-500/40 text-blue-500"
                                          )}
                                          title="Probability"
                                        >
                                          Prob: {risk.probability}
                                        </button>
                                      </div>
                                    </div>
                                    <textarea 
                                      value={risk.description}
                                      onChange={(e) => updateRisk(idx, risk.id, { description: e.target.value })}
                                      className="bg-transparent border-none p-0 text-xs text-[#e0d8d0]/80 focus:ring-0 w-full resize-none min-h-[40px] leading-relaxed"
                                      placeholder="Describe the risk..."
                                    />
                                  </div>
                                  <div className="flex flex-col gap-1 pt-2 border-t border-red-500/10">
                                    <span className="text-[9px] uppercase font-bold text-green-500/60">Mitigation Strategy</span>
                                    <textarea 
                                      value={risk.mitigation}
                                      onChange={(e) => updateRisk(idx, risk.id, { mitigation: e.target.value })}
                                      className="bg-transparent border-none p-0 text-xs text-[#e0d8d0]/60 italic focus:ring-0 w-full resize-none min-h-[40px] leading-relaxed"
                                      placeholder="How to mitigate..."
                                    />
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>

                          <div className="pt-6 border-t border-white/5">
                            <div className="flex items-center gap-2 mb-3 text-white/40">
                              <MessageSquare className="w-4 h-4" />
                              <span className="text-[10px] font-bold uppercase tracking-widest">Included Features</span>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {phase.features.map((feature, i) => (
                                <span key={i} className="px-2 py-1 bg-white/5 border border-white/10 rounded-md text-[10px] text-[#e0d8d0]/60">
                                  {feature}
                                </span>
                              ))}
                            </div>
                          </div>

                          <div className="pt-6 border-t border-white/5">
                            <div className="flex items-center gap-2 mb-2 text-white/40">
                              <Lightbulb className="w-4 h-4" />
                              <span className="text-[10px] font-bold uppercase tracking-widest">PM Rationale</span>
                            </div>
                            <p className="text-sm italic text-[#e0d8d0]/60 leading-relaxed">
                              {phase.pmRationale}
                            </p>
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  ))}
                    </div>
                  </>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    {(['todo', 'in-progress', 'done'] as const).map((status) => (
                      <div key={status} className="flex flex-col gap-4">
                        <div className="flex items-center justify-between px-4 py-2 bg-white/5 border border-white/10 rounded-xl">
                          <span className="text-[10px] font-black uppercase tracking-[0.2em] text-[#ff4e00]">
                            {status.replace('-', ' ')}
                          </span>
                          <span className="text-[10px] text-white/20 font-mono">
                            {currentRoadmap.phases.flatMap(p => p.tasks).filter(t => t.status === status).length}
                          </span>
                        </div>
                        
                        <div 
                          className="flex flex-col gap-4 min-h-[500px] p-2 -mx-2 rounded-xl transition-colors"
                          onDragOver={handleDragOver}
                          onDrop={(e) => handleDrop(e, status)}
                        >
                          {currentRoadmap.phases.flatMap((phase, pIdx) => 
                            phase.tasks
                              .filter(t => t.status === status)
                              .map(task => (
                                <motion.div 
                                  key={task.id}
                                  layout
                                  draggable
                                  onDragStart={(e) => handleDragStart(e as unknown as React.DragEvent, pIdx, task.id)}
                                  className={cn(
                                    "bg-white/5 border border-white/10 rounded-2xl p-4 hover:border-[#ff4e00]/30 transition-all group/kanban cursor-grab active:cursor-grabbing",
                                    task.priority === 'high' ? "border-l-4 border-l-red-500/50" :
                                    task.priority === 'medium' ? "border-l-4 border-l-yellow-500/50" :
                                    "border-l-4 border-l-blue-500/50"
                                  )}
                                >
                                  <div className="flex flex-col gap-3">
                                    <div className="flex items-start justify-between gap-2">
                                      <p className="text-sm font-medium text-white leading-tight">{task.description}</p>
                                      <button 
                                        onClick={() => {
                                          const nextStatus: Task['status'] = 
                                            task.status === 'todo' ? 'in-progress' : 
                                            task.status === 'in-progress' ? 'done' : 'todo';
                                          updateTask(pIdx, task.id, { status: nextStatus });
                                        }}
                                        className="shrink-0 text-[#ff4e00]/40 hover:text-[#ff4e00] transition-colors"
                                      >
                                        <ChevronRight className="w-4 h-4" />
                                      </button>
                                    </div>
                                    
                                    <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-white/5">
                                      <div className="flex items-center gap-1">
                                        <User className="w-2.5 h-2.5 text-white/20" />
                                        <span className="text-[9px] text-white/40">{task.owner}</span>
                                      </div>
                                      <div className="flex items-center gap-1">
                                        <Timer className="w-2.5 h-2.5 text-white/20" />
                                        <span className="text-[9px] text-white/40">{task.estimation}</span>
                                      </div>
                                      <div className={cn(
                                        "px-1.5 py-0.5 rounded-full text-[8px] font-bold uppercase",
                                        task.priority === 'high' ? "bg-red-500/10 text-red-500" :
                                        task.priority === 'medium' ? "bg-yellow-500/10 text-yellow-500" :
                                        "bg-blue-500/10 text-blue-500"
                                      )}>
                                        {task.priority}
                                      </div>
                                    </div>

                                    {task.dependencies.length > 0 && (
                                      <div className="flex items-center gap-1.5 pt-2">
                                        <Link2 className="w-2.5 h-2.5 text-[#ff4e00]/60" />
                                        <div className="flex flex-wrap gap-1">
                                          {task.dependencies.map(depId => (
                                            <span key={depId} className="text-[8px] text-[#ff4e00]/40 italic">
                                              #{depId.slice(0, 4)}
                                            </span>
                                          ))}
                                        </div>
                                      </div>
                                    )}

                                    <div className="text-[8px] text-white/10 uppercase tracking-widest font-mono">
                                      {currentRoadmap.phases[pIdx].title}
                                    </div>
                                  </div>
                                </motion.div>
                              ))
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </motion.div>
            ) : (
              <div className="h-full flex flex-col items-center justify-center text-center py-20">
                <div className="w-24 h-24 bg-white/5 rounded-full flex items-center justify-center mb-6 animate-pulse">
                  <Play className="w-10 h-10 text-white/20" />
                </div>
                <h2 className="text-3xl font-serif italic text-white/40">Ready for your vision</h2>
                <p className="text-[#e0d8d0]/30 max-w-md mt-4">
                  Speak your project idea to generate a professional, iterative roadmap designed by AI Product Management intelligence.
                </p>
              </div>
            )}
          </AnimatePresence>
        </div>
      </main>

      {audioUrl && (
        <audio 
          ref={audioRef} 
          src={audioUrl} 
          className="hidden" 
          onEnded={() => setIsPlaying(false)}
          onPause={() => setIsPlaying(false)}
          onPlay={() => setIsPlaying(true)}
        />
      )}

      <style>{`
        .custom-scrollbar::-webkit-scrollbar {
          width: 4px;
        }
        .custom-scrollbar::-webkit-scrollbar-track {
          background: rgba(255, 255, 255, 0.05);
          border-radius: 10px;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: rgba(255, 78, 0, 0.2);
          border-radius: 10px;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover {
          background: rgba(255, 78, 0, 0.4);
        }
      `}</style>
    </div>
  );
}
