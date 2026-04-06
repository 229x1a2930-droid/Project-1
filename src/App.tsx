/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useMemo } from 'react';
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
  Check,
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
  Send,
  BarChart3,
  Map,
  Trash2,
  AlertTriangle,
  GanttChart as GanttChartIcon,
  Network,
  DollarSign,
  Upload,
  Share2,
  Users,
  MousePointer2,
  Flag,
  RefreshCw
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import Markdown from 'react-markdown';
import { io } from 'socket.io-client';
import { 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  Legend, 
  ResponsiveContainer, 
  PieChart, 
  Pie, 
  Cell,
  LineChart,
  Line
} from 'recharts';
import * as d3 from 'd3';
import { generateRoadmap, chatWithAssistant, textToSpeech, RoadmapResponse, Task, Risk, Milestone, Issue } from './lib/gemini';
import { downloadMarkdown, downloadPDF } from './lib/export';
import GanttChart from './components/GanttChart';
import BudgetDashboard from './components/BudgetDashboard';
import DependencyGraph from './components/DependencyGraph';
import RiskMatrix from './components/RiskMatrix';
import KanbanBoard from './components/KanbanBoard';
import TaskModal from './components/TaskModal';
import IssueModal from './components/IssueModal';
import IssuesView from './components/IssuesView';
import ChatSidebar from './components/ChatSidebar';
import ResourceWorkload from './components/ResourceWorkload';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

// Firebase Imports
import { initializeApp } from 'firebase/app';
import { 
  getAuth, 
  signInWithPopup, 
  GoogleAuthProvider, 
  onAuthStateChanged, 
  signOut, 
  User as FirebaseUser 
} from 'firebase/auth';
import { 
  getFirestore, 
  collection, 
  addDoc, 
  query, 
  where, 
  orderBy, 
  onSnapshot, 
  Timestamp, 
  getDocFromServer, 
  doc,
  setDoc,
  deleteDoc 
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  }
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData.map(provider => ({
        providerId: provider.providerId,
        displayName: provider.displayName,
        email: provider.email,
        photoUrl: provider.photoURL
      })) || []
    },
    operationType,
    path
  }
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Error Boundary Component
class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean, error: any }> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: any) {
    return { hasError: true, error };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0a0502] flex items-center justify-center p-6 text-center">
          <div className="max-w-md w-full bg-white/5 border border-white/10 rounded-3xl p-8">
            <ShieldAlert className="w-12 h-12 text-red-500 mx-auto mb-4" />
            <h2 className="text-xl font-bold text-white mb-2">Something went wrong</h2>
            <p className="text-sm text-[#e0d8d0]/60 mb-6">
              {this.state.error?.message?.includes('{') 
                ? "A database error occurred. Please check your permissions." 
                : "An unexpected error occurred."}
            </p>
            <button 
              onClick={() => window.location.reload()}
              className="px-6 py-2 bg-[#ff4e00] text-white rounded-full text-sm font-bold hover:bg-[#ff6321] transition-colors"
            >
              Reload App
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  roadmap?: RoadmapResponse;
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}

function AppContent() {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [history, setHistory] = useState<(RoadmapResponse & { docId: string, createdAt: any })[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [currentDocId, setCurrentDocId] = useState<string | null>(null);

  const [isListening, setIsListening] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [textInput, setTextInput] = useState('');
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);
  const [currentRoadmap, setCurrentRoadmap] = useState<RoadmapResponse | null>(null);
  const [viewMode, setViewMode] = useState<'roadmap' | 'kanban' | 'resource' | 'issues' | 'gantt' | 'budget' | 'graph' | 'risks'>('roadmap');
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [showStatusGraph, setShowStatusGraph] = useState(false);
  const [isPresenting, setIsPresenting] = useState(false);
  const [fullScreenView, setFullScreenView] = useState<'gantt' | 'budget' | 'graph' | 'risks' | null>(null);
  
  // Task Management State
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);
  const [selectedPhaseIndex, setSelectedPhaseIndex] = useState<number | null>(null);
  const [selectedTaskIndex, setSelectedTaskIndex] = useState<number | null>(null);
  const [isNewTask, setIsNewTask] = useState(false);

  // Issue Management State
  const [isIssueModalOpen, setIsIssueModalOpen] = useState(false);

  // Scenario Planning State
  const [budgetMultiplier, setBudgetMultiplier] = useState(1);
  const [timelineMultiplier, setTimelineMultiplier] = useState(1);

  const [activePresentationPhase, setActivePresentationPhase] = useState(0);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [remoteCursors, setRemoteCursors] = useState<Record<string, { x: number, y: number, userName: string }>>({});
  const socketRef = useRef<any>(null);

  const handleUpdateRoadmap = async (updatedRoadmap: RoadmapResponse) => {
    setCurrentRoadmap(updatedRoadmap);
    if (user && currentDocId) {
      try {
        await setDoc(doc(db, 'roadmaps', currentDocId), {
          ...updatedRoadmap,
          updatedAt: Timestamp.now()
        }, { merge: true });
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `roadmaps/${currentDocId}`);
      }
    }
  };

  const handleUpdateTask = (phaseIndex: number, taskIndex: number, updatedTask: Task) => {
    if (!currentRoadmap) return;
    const newRoadmap = { ...currentRoadmap };
    newRoadmap.phases[phaseIndex].tasks[taskIndex] = updatedTask;
    handleUpdateRoadmap(newRoadmap);
  };

  const handleAddTask = (phaseIndex: number) => {
    setSelectedPhaseIndex(phaseIndex);
    setIsNewTask(true);
    setSelectedTask(null);
    setIsTaskModalOpen(true);
  };

  const handleSaveNewTask = (newTask: Task) => {
    if (!currentRoadmap || selectedPhaseIndex === null) return;
    const newRoadmap = { ...currentRoadmap };
    newRoadmap.phases[selectedPhaseIndex].tasks.push(newTask);
    handleUpdateRoadmap(newRoadmap);
  };

  const handleDeleteTask = (phaseIndex: number, taskIndex: number) => {
    if (!currentRoadmap) return;
    const newRoadmap = { ...currentRoadmap };
    newRoadmap.phases[phaseIndex].tasks.splice(taskIndex, 1);
    handleUpdateRoadmap(newRoadmap);
  };

  const handleRaiseIssue = (newIssue: Issue) => {
    if (!currentRoadmap) return;
    const newRoadmap = { ...currentRoadmap };
    if (!newRoadmap.issues) newRoadmap.issues = [];
    newRoadmap.issues.push(newIssue);
    handleUpdateRoadmap(newRoadmap);
  };

  const handleUpdateIssue = (issueId: string, updatedFields: Partial<Issue>) => {
    if (!currentRoadmap || !currentRoadmap.issues) return;
    const newRoadmap = { ...currentRoadmap };
    newRoadmap.issues = newRoadmap.issues.map(issue => 
      issue.id === issueId ? { ...issue, ...updatedFields } : issue
    );
    handleUpdateRoadmap(newRoadmap);
  };

  const handleDeleteIssue = (issueId: string) => {
    if (!currentRoadmap || !currentRoadmap.issues) return;
    const newRoadmap = { ...currentRoadmap };
    newRoadmap.issues = newRoadmap.issues.filter(issue => issue.id !== issueId);
    handleUpdateRoadmap(newRoadmap);
  };

  // Scenario Planning Logic
  const adjustedRoadmap = useMemo(() => {
    if (!currentRoadmap) return null;
    
    const adjusted = JSON.parse(JSON.stringify(currentRoadmap)) as RoadmapResponse;
    
    adjusted.phases.forEach(phase => {
      if (phase.budget) phase.budget *= budgetMultiplier;
      phase.tasks.forEach(task => {
        if (task.cost) task.cost *= budgetMultiplier;
        if (task.duration) task.duration *= timelineMultiplier;
        if (task.estimation?.value) task.estimation.value *= timelineMultiplier;
        
        // Adjust startDate if it exists
        if (task.startDate && timelineMultiplier !== 1) {
          const start = new Date(task.startDate);
          if (!isNaN(start.getTime())) {
            const today = new Date();
            const diffTime = start.getTime() - today.getTime();
            const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
            const adjustedDiffDays = diffDays * timelineMultiplier;
            const adjustedStart = new Date(today);
            adjustedStart.setDate(today.getDate() + adjustedDiffDays);
            task.startDate = adjustedStart.toISOString().split('T')[0];
          }
        }
      });
    });

    if (adjusted.totalBudget) adjusted.totalBudget *= budgetMultiplier;
    
    return adjusted;
  }, [currentRoadmap, budgetMultiplier, timelineMultiplier]);

  const displayRoadmap = adjustedRoadmap || currentRoadmap;

  // Socket.io initialization
  useEffect(() => {
    socketRef.current = io();

    socketRef.current.on('roadmap-updated', (updatedRoadmap: RoadmapResponse) => {
      setCurrentRoadmap(updatedRoadmap);
    });

    socketRef.current.on('cursor-moved', (data: { userId: string, userName: string, x: number, y: number }) => {
      setRemoteCursors(prev => ({
        ...prev,
        [data.userId]: { x: data.x, y: data.y, userName: data.userName }
      }));
    });

    socketRef.current.on('user-left', (userId: string) => {
      setRemoteCursors(prev => {
        const next = { ...prev };
        delete next[userId];
        return next;
      });
    });

    return () => {
      socketRef.current.disconnect();
    };
  }, []);

  // Join roadmap room when currentDocId changes
  useEffect(() => {
    if (currentDocId && socketRef.current) {
      socketRef.current.emit('join-roadmap', currentDocId);
    }
  }, [currentDocId]);

  // Broadcast updates
  const broadcastUpdate = (roadmap: RoadmapResponse) => {
    if (currentDocId && socketRef.current) {
      socketRef.current.emit('roadmap-update', { roadmapId: currentDocId, roadmap });
    }
  };

  // Track cursor
  const handleMouseMove = (e: React.MouseEvent) => {
    if (currentDocId && socketRef.current && user) {
      socketRef.current.emit('cursor-move', {
        roadmapId: currentDocId,
        userName: user.displayName || 'Anonymous',
        x: e.clientX / window.innerWidth,
        y: e.clientY / window.innerHeight
      });
    }
  };
  
  const updateTask = (phaseIdx: number, taskId: string, updates: Partial<Task>) => {
    if (!currentRoadmap) return;
    
    // Reverse scenario planning multipliers before saving to base roadmap
    const adjustedUpdates = { ...updates };
    if (adjustedUpdates.cost !== undefined) {
      adjustedUpdates.cost = adjustedUpdates.cost / budgetMultiplier;
    }
    if (adjustedUpdates.duration !== undefined) {
      adjustedUpdates.duration = adjustedUpdates.duration / timelineMultiplier;
    }
    if (adjustedUpdates.estimation?.value !== undefined) {
      adjustedUpdates.estimation = {
        ...adjustedUpdates.estimation,
        value: adjustedUpdates.estimation.value / timelineMultiplier
      };
    }

    const newRoadmap = {
      ...currentRoadmap,
      phases: currentRoadmap.phases.map((phase, pIdx) => {
        if (pIdx !== phaseIdx) return phase;
        return {
          ...phase,
          tasks: phase.tasks.map(task => 
            task.id === taskId ? { ...task, ...adjustedUpdates } : task
          )
        };
      })
    };
    
    setCurrentRoadmap(newRoadmap);
    broadcastUpdate(newRoadmap);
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
    broadcastUpdate(newRoadmap);
  };

  const updateMilestone = (phaseIdx: number, milestoneName: string, updates: Partial<Milestone>) => {
    if (!currentRoadmap) return;
    
    const newRoadmap = {
      ...currentRoadmap,
      phases: currentRoadmap.phases.map((phase, pIdx) => {
        if (pIdx !== phaseIdx) return phase;
        return {
          ...phase,
          milestones: phase.milestones?.map(m => 
            m.name === milestoneName ? { ...m, ...updates } : m
          ) || []
        };
      })
    };
    
    setCurrentRoadmap(newRoadmap);
    broadcastUpdate(newRoadmap);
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
    
    const totalEffort = tasks.reduce((sum, t) => sum + (t.estimation?.value || 0), 0);
    const completedEffort = tasks
      .filter(t => t.status === 'done')
      .reduce((sum, t) => sum + (t.estimation?.value || 0), 0);
      
    if (totalEffort === 0) return 0;
    return Math.round((completedEffort / totalEffort) * 100);
  };

  const overallProgress = displayRoadmap 
    ? calculateProgress(displayRoadmap.phases.flatMap(p => p.tasks))
    : 0;

  // Firebase Auth & History
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setUser(user);
      setIsAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!user) {
      setHistory([]);
      return;
    }

    const q = query(
      collection(db, 'roadmaps'),
      where('uid', '==', user.uid),
      orderBy('createdAt', 'desc')
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const roadmaps = snapshot.docs.map(doc => ({
        ...doc.data(),
        docId: doc.id
      })) as any;
      setHistory(roadmaps);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'roadmaps');
    });

    return () => unsubscribe();
  }, [user]);

  // Test connection
  useEffect(() => {
    async function testConnection() {
      try {
        await getDocFromServer(doc(db, 'test', 'connection'));
      } catch (error) {
        if (error instanceof Error && error.message.includes('the client is offline')) {
          console.error("Please check your Firebase configuration.");
        }
      }
    }
    testConnection();
  }, []);

  const toggleChecklistItem = async (index: number) => {
    if (!currentRoadmap) return;
    
    const updatedChecklist = currentRoadmap.completedChecklist || [];
    const newChecklist = updatedChecklist.includes(index) 
      ? updatedChecklist.filter(i => i !== index)
      : [...updatedChecklist, index];
      
    const updatedRoadmap = { ...currentRoadmap, completedChecklist: newChecklist };
    setCurrentRoadmap(updatedRoadmap);
    if (currentDocId) {
      await saveRoadmapToHistory(updatedRoadmap, currentDocId);
    }
  };

  const saveRoadmapToHistory = async (roadmap: RoadmapResponse, docId?: string) => {
    if (!user) return;
    try {
      if (docId) {
        await setDoc(doc(db, 'roadmaps', docId), {
          ...roadmap,
          uid: user.uid,
          updatedAt: Timestamp.now()
        }, { merge: true });
      } else {
        const docRef = await addDoc(collection(db, 'roadmaps'), {
          ...roadmap,
          uid: user.uid,
          createdAt: Timestamp.now(),
          updatedAt: Timestamp.now()
        });
        setCurrentDocId(docRef.id);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'roadmaps');
    }
  };

  const deleteRoadmap = async (docId: string) => {
    if (!user) return;
    try {
      await deleteDoc(doc(db, 'roadmaps', docId));
      if (currentDocId === docId) {
        setCurrentDocId(null);
        setCurrentRoadmap(null);
        setChatHistory([]);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, 'roadmaps');
    }
  };

  const login = async () => {
    const provider = new GoogleAuthProvider();
    try {
      await signInWithPopup(auth, provider);
    } catch (error) {
      console.error("Login failed:", error);
    }
  };

  const logout = async () => {
    try {
      await signOut(auth);
      setCurrentRoadmap(null);
      setCurrentDocId(null);
      setChatHistory([]);
    } catch (error) {
      console.error("Logout failed:", error);
    }
  };

  // Web Speech API
  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SpeechRecognition) {
      recognitionRef.current = new SpeechRecognition();
      recognitionRef.current.continuous = true;
      recognitionRef.current.interimResults = true;

      recognitionRef.current.onresult = (event: any) => {
        let fullTranscript = '';
        for (let i = 0; i < event.results.length; ++i) {
          fullTranscript += event.results[i][0].transcript;
        }
        setTranscript(fullTranscript);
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
      if (!currentRoadmap) {
        // Initial roadmap generation
        const roadmap = await generateRoadmap(text);
        setCurrentRoadmap(roadmap);
        
        const assistantMessage: ChatMessage = { 
          role: 'assistant', 
          content: roadmap.summary,
          roadmap 
        };
        
        setChatHistory(prev => [...prev, assistantMessage]);

        // Save to history
        if (user) {
          saveRoadmapToHistory(roadmap);
        }

        // Generate and play TTS for the summary
        const audioData = await textToSpeech(roadmap.summary);
        if (audioData) {
          setAudioUrl(audioData);
        }
      } else {
        // Chat with assistant
        const response = await chatWithAssistant(text, chatHistory, currentRoadmap);
        
        if (response.updatedRoadmap) {
          setCurrentRoadmap(response.updatedRoadmap);
          // Save update to history
          if (user && currentDocId) {
            saveRoadmapToHistory(response.updatedRoadmap, currentDocId);
          }
        }
        
        const assistantMessage: ChatMessage = {
          role: 'assistant',
          content: response.message,
          roadmap: response.updatedRoadmap
        };
        
        setChatHistory(prev => [...prev, assistantMessage]);
        
        // Generate and play TTS for the response
        const audioData = await textToSpeech(response.message);
        if (audioData) {
          setAudioUrl(audioData);
        }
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

  const presentationSlides: any[] = displayRoadmap ? [
    { type: 'title', title: displayRoadmap.projectName, content: displayRoadmap.summary, clientImpact: displayRoadmap.clientImpact },
    { 
      type: 'executive_summary', 
      title: 'Executive Summary', 
      totalBudget: displayRoadmap.totalBudget || 0,
      currency: displayRoadmap.currency || 'USD',
      totalDuration: displayRoadmap.phases.reduce((acc, phase) => acc + phase.tasks.reduce((sum, task) => sum + (task.duration || 0), 0), 0),
      timeToMVP: displayRoadmap.timeToMVP || 'TBD',
      techStack: displayRoadmap.techStack || [],
      milestones: displayRoadmap.milestones || []
    },
    { type: 'kickstart', title: 'Starting Point', content: displayRoadmap.startingPoint, checklist: displayRoadmap.kickstartChecklist },
    { type: 'mvp', title: 'MVP Features', features: displayRoadmap.mvpFeatures },
    ...displayRoadmap.phases.map((phase, i) => ({ type: 'phase', index: i, phase })),
    { type: 'milestones', title: 'Key Milestones', milestones: displayRoadmap.milestones || [] },
    { type: 'risks', title: 'Risk Management', phases: displayRoadmap.phases }
  ] : [];

  const handlePlaySlideAudio = async () => {
    if (!currentRoadmap || isPlaying) return;
    setIsProcessing(true);
    try {
      const slide = presentationSlides[activePresentationPhase];
      let textToRead = "";
      
      if (slide.type === 'title') {
        textToRead = `Welcome to the presentation for ${slide.title}. ${slide.content}. ${slide.clientImpact || ''}`;
      } else if (slide.type === 'executive_summary') {
        textToRead = `Executive Summary. The estimated total budget is ${slide.totalBudget} ${slide.currency}. The projected time to MVP is ${slide.timeToMVP}. We will be utilizing a modern tech stack including ${slide.techStack?.join(', ') || 'industry standard tools'}.`;
      } else if (slide.type === 'kickstart') {
        textToRead = `Our starting point: ${slide.content}. Here is the kickstart checklist: ${slide.checklist?.join('. ') || ''}`;
      } else if (slide.type === 'mvp') {
        textToRead = `Our MVP features include: ${slide.features?.map((f: any) => f.title + '. ' + f.description).join('. ') || ''}`;
      } else if (slide.type === 'phase') {
        textToRead = `Phase ${slide.index + 1}: ${slide.phase.title}. ${slide.phase.pmRationale}. Goals include: ${slide.phase.goals.join('. ')}`;
      } else if (slide.type === 'milestones') {
        textToRead = `Key milestones for this project are: ${slide.milestones?.map((m: any) => m.name + ' targeted for ' + m.targetDate).join('. ') || ''}`;
      } else if (slide.type === 'risks') {
        textToRead = `We have identified several risks across phases. Please review the risk management slide for details.`;
      }

      const audioData = await textToSpeech(textToRead);
      if (audioData) {
        setAudioUrl(`data:audio/wav;base64,${audioData}`);
      }
    } catch (error) {
      console.error("Failed to play slide audio:", error);
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0a0502] text-[#e0d8d0] font-sans selection:bg-[#ff4e00]/30">
      {/* Header Controls */}
      <div className="fixed top-6 left-6 right-6 z-50 flex items-center justify-between pointer-events-none">
        <div className="flex items-center gap-3 pointer-events-auto">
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

          {currentRoadmap && (
            <div className="hidden md:flex items-center gap-2 p-1.5 bg-white/5 backdrop-blur-xl border border-white/10 rounded-2xl">
              <button
                onClick={() => setFullScreenView('gantt')}
                className="p-2.5 hover:bg-white/10 rounded-xl transition-all group relative"
                title="Gantt Chart"
              >
                <GanttChartIcon className="w-5 h-5 text-[#e0d8d0]/60 group-hover:text-[#ff4e00]" />
                <span className="absolute -bottom-8 left-1/2 -translate-x-1/2 px-2 py-1 bg-black text-[10px] text-white rounded opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap">Gantt Chart</span>
              </button>
              <button
                onClick={() => setFullScreenView('budget')}
                className="p-2.5 hover:bg-white/10 rounded-xl transition-all group relative"
                title="Finance"
              >
                <DollarSign className="w-5 h-5 text-[#e0d8d0]/60 group-hover:text-[#ff4e00]" />
                <span className="absolute -bottom-8 left-1/2 -translate-x-1/2 px-2 py-1 bg-black text-[10px] text-white rounded opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap">Finance</span>
              </button>
              <button
                onClick={() => setFullScreenView('graph')}
                className="p-2.5 hover:bg-white/10 rounded-xl transition-all group relative"
                title="Dependency Graph"
              >
                <Network className="w-5 h-5 text-[#e0d8d0]/60 group-hover:text-[#ff4e00]" />
                <span className="absolute -bottom-8 left-1/2 -translate-x-1/2 px-2 py-1 bg-black text-[10px] text-white rounded opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap">Dependency Graph</span>
              </button>
              <button
                onClick={() => setFullScreenView('risks')}
                className="p-2.5 hover:bg-white/10 rounded-xl transition-all group relative"
                title="Potential Warnings"
              >
                <AlertTriangle className="w-5 h-5 text-[#e0d8d0]/60 group-hover:text-red-500" />
                <span className="absolute -bottom-8 left-1/2 -translate-x-1/2 px-2 py-1 bg-black text-[10px] text-white rounded opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap font-bold text-red-500">Warnings</span>
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-3 pointer-events-auto">
          {user ? (
            <>
              <button 
                onClick={() => setShowHistory(true)}
                className="flex items-center gap-2 px-4 py-2 rounded-2xl bg-white/5 backdrop-blur-xl border border-white/10 text-[#e0d8d0]/80 hover:text-white hover:bg-white/10 transition-all"
              >
                <History className="w-4 h-4" />
                <span className="text-xs font-bold uppercase tracking-wider hidden sm:inline">History</span>
              </button>
              <button 
                onClick={logout}
                className="flex items-center gap-2 px-4 py-2 rounded-2xl bg-white/5 backdrop-blur-xl border border-white/10 text-[#e0d8d0]/80 hover:text-white hover:bg-white/10 transition-all"
              >
                <img src={user.photoURL || ''} alt="Profile" className="w-5 h-5 rounded-full" referrerPolicy="no-referrer" />
                <span className="text-xs font-bold uppercase tracking-wider hidden sm:inline">Logout</span>
              </button>
            </>
          ) : (
            <button 
              onClick={login}
              className="flex items-center gap-2 px-6 py-2 rounded-2xl bg-[#ff4e00] text-white font-bold hover:bg-[#ff6321] transition-all shadow-lg shadow-[#ff4e00]/20"
            >
              <User className="w-4 h-4" />
              <span className="text-xs uppercase tracking-wider">Login</span>
            </button>
          )}
        </div>
      </div>

      {/* History Modal */}
      <AnimatePresence>
        {showHistory && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] bg-[#0a0502]/95 backdrop-blur-xl p-6 flex items-center justify-center"
          >
            <div className="max-w-4xl w-full h-[80vh] bg-white/5 border border-white/10 rounded-[40px] flex flex-col overflow-hidden">
              <div className="p-8 border-b border-white/10 flex items-center justify-between">
                <div>
                  <h2 className="text-2xl font-bold text-white mb-1">Roadmap History</h2>
                  <p className="text-sm text-[#e0d8d0]/60">Your previous strategic plans</p>
                </div>
                <button 
                  onClick={() => setShowHistory(false)}
                  className="p-3 rounded-2xl bg-white/5 border border-white/10 text-white hover:bg-white/10 transition-all"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>
              
              <div className="flex-1 overflow-y-auto p-8 custom-scrollbar">
                {history.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center">
                    <History className="w-12 h-12 text-white/10 mb-4" />
                    <p className="text-[#e0d8d0]/40">No history found yet. Generate your first roadmap!</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {history.map((item) => (
                      <div
                        key={item.docId}
                        onClick={() => {
                          setCurrentRoadmap(item);
                          setCurrentDocId(item.docId);
                          setChatHistory([{ role: 'assistant', content: item.summary, roadmap: item }]);
                          setShowHistory(false);
                        }}
                        className="text-left p-6 rounded-3xl bg-white/5 border border-white/10 hover:border-[#ff4e00]/50 hover:bg-white/[0.08] transition-all group relative cursor-pointer"
                      >
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            if (confirm('Are you sure you want to delete this roadmap?')) {
                              deleteRoadmap(item.docId);
                            }
                          }}
                          className="absolute top-4 right-4 p-2 rounded-xl bg-red-500/10 text-red-500 opacity-0 group-hover:opacity-100 transition-all hover:bg-red-500/20"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                        <div className="flex items-start justify-between mb-4">
                          <div className="p-2 rounded-xl bg-[#ff4e00]/10 text-[#ff4e00]">
                            <Map className="w-5 h-5" />
                          </div>
                          <span className="text-[10px] text-[#e0d8d0]/40 font-mono">
                            {item.createdAt?.toDate().toLocaleDateString()}
                          </span>
                        </div>
                        <h3 className="text-lg font-bold text-white mb-2 group-hover:text-[#ff4e00] transition-colors">
                          {item.projectName}
                        </h3>
                        <p className="text-xs text-[#e0d8d0]/60 line-clamp-2 leading-relaxed">
                          {item.summary}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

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
                      if (currentRoadmap) {
                        setActivePresentationPhase(0);
                        setIsPresenting(true);
                      }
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

                  {/* Full Screen Views for Mobile */}
                  <button
                    onClick={() => {
                      setIsMenuOpen(false);
                      if (currentRoadmap) setFullScreenView('gantt');
                    }}
                    disabled={!currentRoadmap}
                    className={cn(
                      "w-full flex items-center gap-3 p-4 rounded-2xl transition-all text-left group md:hidden",
                      currentRoadmap ? "hover:bg-white/5 text-white" : "opacity-30 cursor-not-allowed"
                    )}
                  >
                    <GanttChartIcon className="w-5 h-5 text-[#ff4e00]" />
                    <div>
                      <p className="font-bold text-sm">Gantt Chart</p>
                      <p className="text-[10px] text-[#e0d8d0]/40 uppercase">Project Timeline</p>
                    </div>
                  </button>

                  <button
                    onClick={() => {
                      setIsMenuOpen(false);
                      if (currentRoadmap) setFullScreenView('budget');
                    }}
                    disabled={!currentRoadmap}
                    className={cn(
                      "w-full flex items-center gap-3 p-4 rounded-2xl transition-all text-left group md:hidden",
                      currentRoadmap ? "hover:bg-white/5 text-white" : "opacity-30 cursor-not-allowed"
                    )}
                  >
                    <DollarSign className="w-5 h-5 text-[#ff4e00]" />
                    <div>
                      <p className="font-bold text-sm">Financial Dashboard</p>
                      <p className="text-[10px] text-[#e0d8d0]/40 uppercase">Budget & Costs</p>
                    </div>
                  </button>

                  <button
                    onClick={() => {
                      setIsMenuOpen(false);
                      if (currentRoadmap) setFullScreenView('graph');
                    }}
                    disabled={!currentRoadmap}
                    className={cn(
                      "w-full flex items-center gap-3 p-4 rounded-2xl transition-all text-left group md:hidden",
                      currentRoadmap ? "hover:bg-white/5 text-white" : "opacity-30 cursor-not-allowed"
                    )}
                  >
                    <Network className="w-5 h-5 text-[#ff4e00]" />
                    <div>
                      <p className="font-bold text-sm">Dependency Graph</p>
                      <p className="text-[10px] text-[#e0d8d0]/40 uppercase">Task Relationships</p>
                    </div>
                  </button>

                  <button
                    onClick={() => {
                      setIsMenuOpen(false);
                      if (currentRoadmap) setFullScreenView('risks');
                    }}
                    disabled={!currentRoadmap}
                    className={cn(
                      "w-full flex items-center gap-3 p-4 rounded-2xl transition-all text-left group md:hidden",
                      currentRoadmap ? "hover:bg-white/5 text-white" : "opacity-30 cursor-not-allowed"
                    )}
                  >
                    <AlertTriangle className="w-5 h-5 text-red-500" />
                    <div>
                      <p className="font-bold text-sm">Risk Matrix</p>
                      <p className="text-[10px] text-[#e0d8d0]/40 uppercase">Potential Warnings</p>
                    </div>
                  </button>
                </div>
              </div>

              {currentRoadmap && (
                <div className="mt-4 p-4 bg-white/5 border border-white/10 rounded-3xl">
                  <button 
                    onClick={() => setShowStatusGraph(!showStatusGraph)}
                    className={cn(
                      "w-full flex items-center justify-center gap-2 p-2 rounded-xl transition-all text-sm font-bold",
                      showStatusGraph ? "bg-[#ff4e00] text-black" : "bg-white/5 text-white hover:bg-white/10"
                    )}
                  >
                    <BarChart3 className="w-4 h-4" />
                    Status
                  </button>
                  
                  {showStatusGraph && (
                    <motion.div 
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      className="mt-6"
                    >
                      <p className="text-[10px] text-[#e0d8d0]/60 mb-6 text-center uppercase tracking-widest">Execution velocity by priority</p>
                      
                      <div className="flex items-end justify-center gap-6 h-32 w-full border-b border-white/10 pb-2">
                        {[
                          { label: 'Low', count: displayRoadmap.phases.flatMap(p => p.tasks).filter(t => t.status === 'done' && t.priority === 'low').length, color: 'bg-blue-500', textColor: 'text-blue-500' },
                          { label: 'Medium', count: displayRoadmap.phases.flatMap(p => p.tasks).filter(t => t.status === 'done' && t.priority === 'medium').length, color: 'bg-yellow-500', textColor: 'text-yellow-500' },
                          { label: 'High', count: displayRoadmap.phases.flatMap(p => p.tasks).filter(t => t.status === 'done' && t.priority === 'high').length, color: 'bg-red-500', textColor: 'text-red-500' }
                        ].map((stat, i, arr) => {
                          const maxCount = Math.max(...arr.map(s => s.count), 1);
                          const heightPercentage = stat.count === 0 ? 0 : Math.max((stat.count / maxCount) * 100, 10);
                          
                          return (
                            <div key={stat.label} className="flex flex-col items-center gap-2 group">
                              <div className="relative w-10 flex flex-col justify-end h-full">
                                <motion.div 
                                  initial={{ height: 0 }}
                                  animate={{ height: `${heightPercentage}%` }}
                                  transition={{ duration: 0.5, delay: i * 0.1 }}
                                  className={cn("w-full rounded-t-md relative flex flex-col items-center justify-start pt-1 transition-all", stat.color)}
                                >
                                  {stat.count > 0 && (
                                    <span className="text-black font-black text-xs">{stat.count}</span>
                                  )}
                                </motion.div>
                                {stat.count === 0 && (
                                  <span className="text-white/20 font-black text-xs absolute bottom-0 w-full text-center mb-1">0</span>
                                )}
                              </div>
                              <span className={cn("text-[9px] font-bold uppercase tracking-widest", stat.textColor)}>{stat.label}</span>
                            </div>
                          );
                        })}
                      </div>
                    </motion.div>
                  )}
                </div>
              )}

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

      {/* Full Screen View Overlay */}
      <AnimatePresence>
        {fullScreenView && currentRoadmap && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-[#0a0502] z-[100] flex flex-col"
          >
            <div className="p-6 border-b border-white/10 flex items-center justify-between bg-black/40 backdrop-blur-xl">
              <div className="flex items-center gap-4">
                <div className="p-3 rounded-2xl bg-[#ff4e00]/10 text-[#ff4e00]">
                  {fullScreenView === 'gantt' && <GanttChartIcon className="w-6 h-6" />}
                  {fullScreenView === 'budget' && <DollarSign className="w-6 h-6" />}
                  {fullScreenView === 'graph' && <Network className="w-6 h-6" />}
                  {fullScreenView === 'risks' && <AlertTriangle className="w-6 h-6" />}
                </div>
                <div>
                  <h2 className="text-2xl font-serif italic text-white capitalize">
                    {fullScreenView === 'budget' ? 'Financial Dashboard' : 
                     fullScreenView === 'risks' ? 'Risk Matrix & Warnings' : 
                     fullScreenView === 'graph' ? 'Dependency Network' : 'Project Timeline (Gantt)'}
                  </h2>
                  <p className="text-xs text-[#e0d8d0]/40 uppercase tracking-widest font-bold">
                    {currentRoadmap.projectName} • Full Screen View
                  </p>
                </div>
              </div>
              <button
                onClick={() => setFullScreenView(null)}
                className="p-4 bg-white/5 border border-white/10 rounded-full hover:bg-white/10 transition-all group"
              >
                <X className="w-6 h-6 text-white group-hover:rotate-90 transition-transform" />
              </button>
            </div>
            
            <div className="flex-1 overflow-auto p-12 custom-scrollbar">
              <div className="max-w-7xl mx-auto">
                {fullScreenView === 'gantt' && <GanttChart roadmap={displayRoadmap} />}
                {fullScreenView === 'budget' && <BudgetDashboard roadmap={displayRoadmap} />}
                {fullScreenView === 'risks' && <RiskMatrix roadmap={displayRoadmap} />}
                {fullScreenView === 'graph' && <DependencyGraph roadmap={displayRoadmap} />}
              </div>
            </div>
          </motion.div>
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
                {presentationSlides[activePresentationPhase] && (
                  <motion.div
                    key={activePresentationPhase}
                    initial={{ opacity: 0, y: 40, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -40, scale: 0.95 }}
                    transition={{ duration: 0.6, ease: "easeOut" }}
                    className="w-full space-y-12"
                  >
                    {presentationSlides[activePresentationPhase].type === 'title' && (
                      <div className="text-center space-y-8">
                        <motion.span 
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          transition={{ delay: 0.3 }}
                          className="text-[#ff4e00] font-mono text-sm tracking-[0.5em] uppercase"
                        >
                          Project Overview
                        </motion.span>
                        <h2 className="text-7xl font-serif italic text-white leading-tight">
                          {presentationSlides[activePresentationPhase].title}
                        </h2>
                        <p className="text-2xl text-[#e0d8d0]/80 font-light max-w-3xl mx-auto leading-relaxed">
                          {presentationSlides[activePresentationPhase].content}
                        </p>
                        {presentationSlides[activePresentationPhase].clientImpact && (
                          <motion.div 
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: 0.5 }}
                            className="mt-12 bg-[#ff4e00]/10 border border-[#ff4e00]/20 rounded-3xl p-8 max-w-4xl mx-auto text-left"
                          >
                            <h4 className="text-sm font-bold uppercase tracking-widest text-[#ff4e00] mb-4 flex items-center gap-2">
                              <Target className="w-5 h-5" /> Client Impact & Value Proposition
                            </h4>
                            <p className="text-lg text-[#e0d8d0]/90 leading-relaxed">
                              {presentationSlides[activePresentationPhase].clientImpact}
                            </p>
                          </motion.div>
                        )}
                      </div>
                    )}

                    {presentationSlides[activePresentationPhase].type === 'executive_summary' && (
                      <div className="space-y-12">
                        <div className="text-center space-y-4">
                          <motion.span 
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            transition={{ delay: 0.3 }}
                            className="text-[#ff4e00] font-mono text-sm tracking-[0.5em] uppercase"
                          >
                            Executive Summary
                          </motion.span>
                          <h2 className="text-6xl font-serif italic text-white leading-tight">
                            {presentationSlides[activePresentationPhase].title}
                          </h2>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 max-w-5xl mx-auto">
                          <motion.div 
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: 0.4 }}
                            className="bg-white/5 border border-white/10 rounded-3xl p-8 text-center flex flex-col justify-center"
                          >
                            <h4 className="text-sm font-bold uppercase tracking-widest text-[#ff4e00]/60 mb-4">Total Estimated Budget</h4>
                            <div className="text-5xl font-black text-white">
                              {presentationSlides[activePresentationPhase].totalBudget?.toLocaleString()} <span className="text-xl font-normal text-white/40">{presentationSlides[activePresentationPhase].currency}</span>
                            </div>
                          </motion.div>
                          <motion.div 
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: 0.5 }}
                            className="bg-white/5 border border-white/10 rounded-3xl p-8 text-center flex flex-col justify-center"
                          >
                            <h4 className="text-sm font-bold uppercase tracking-widest text-[#ff4e00]/60 mb-4">Time to MVP</h4>
                            <div className="text-5xl font-black text-white">
                              {presentationSlides[activePresentationPhase].timeToMVP}
                            </div>
                            <p className="text-sm text-white/40 mt-2">Total task duration: {presentationSlides[activePresentationPhase].totalDuration} Days</p>
                          </motion.div>
                          
                          {presentationSlides[activePresentationPhase].techStack && presentationSlides[activePresentationPhase].techStack.length > 0 && (
                            <motion.div 
                              initial={{ opacity: 0, y: 20 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ delay: 0.6 }}
                              className="md:col-span-2 bg-white/5 border border-white/10 rounded-3xl p-8"
                            >
                              <h4 className="text-sm font-bold uppercase tracking-widest text-[#ff4e00]/60 mb-6 text-center">Proposed Architecture & Tech Stack</h4>
                              <div className="flex flex-wrap justify-center gap-3">
                                {presentationSlides[activePresentationPhase].techStack.map((tech: string, i: number) => (
                                  <span key={i} className="px-4 py-2 bg-white/10 rounded-full text-sm font-bold text-white border border-white/20">
                                    {tech}
                                  </span>
                                ))}
                              </div>
                            </motion.div>
                          )}
                        </div>
                      </div>
                    )}

                    {presentationSlides[activePresentationPhase].type === 'kickstart' && (
                      <div className="space-y-12">
                        <div className="text-center space-y-4">
                          <motion.span 
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            transition={{ delay: 0.3 }}
                            className="text-[#ff4e00] font-mono text-sm tracking-[0.5em] uppercase"
                          >
                            Phase 0
                          </motion.span>
                          <h2 className="text-6xl font-serif italic text-white leading-tight">
                            {presentationSlides[activePresentationPhase].title}
                          </h2>
                          <p className="text-xl text-[#e0d8d0]/60 font-light max-w-2xl mx-auto">
                            {presentationSlides[activePresentationPhase].content}
                          </p>
                        </div>
                        <div className="max-w-2xl mx-auto bg-white/5 border border-white/10 rounded-3xl p-8">
                           <h4 className="text-sm font-bold uppercase tracking-widest text-[#ff4e00]/60 mb-6 flex items-center gap-2">
                            <Target className="w-5 h-5" /> Kickstart Checklist
                          </h4>
                          <ul className="space-y-4">
                            {presentationSlides[activePresentationPhase].checklist?.map((item: string, i: number) => (
                              <motion.li 
                                initial={{ opacity: 0, x: -20 }}
                                animate={{ opacity: 1, x: 0 }}
                                transition={{ delay: 0.4 + (i * 0.1) }}
                                key={i} 
                                className="text-lg text-[#e0d8d0]/80 flex items-start gap-4"
                              >
                                <CheckCircle2 className="w-6 h-6 text-[#ff4e00] shrink-0" />
                                {item}
                              </motion.li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    )}

                    {presentationSlides[activePresentationPhase].type === 'mvp' && (
                      <div className="space-y-12">
                        <div className="text-center space-y-4">
                          <motion.span 
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            transition={{ delay: 0.3 }}
                            className="text-[#ff4e00] font-mono text-sm tracking-[0.5em] uppercase"
                          >
                            Core Value
                          </motion.span>
                          <h2 className="text-6xl font-serif italic text-white leading-tight">
                            {presentationSlides[activePresentationPhase].title}
                          </h2>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-5xl mx-auto">
                          {presentationSlides[activePresentationPhase].features?.map((feature: any, i: number) => (
                            <motion.div 
                              initial={{ opacity: 0, scale: 0.9 }}
                              animate={{ opacity: 1, scale: 1 }}
                              transition={{ delay: 0.4 + (i * 0.1) }}
                              key={i} 
                              className="bg-white/5 border border-white/10 rounded-2xl p-6"
                            >
                              <h4 className="text-xl font-bold text-white mb-2">{feature.title}</h4>
                              <p className="text-[#e0d8d0]/70">{feature.description}</p>
                            </motion.div>
                          ))}
                        </div>
                      </div>
                    )}

                    {presentationSlides[activePresentationPhase].type === 'phase' && (
                      <>
                        <div className="text-center space-y-4">
                          <motion.span 
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            transition={{ delay: 0.3 }}
                            className="text-[#ff4e00] font-mono text-sm tracking-[0.5em] uppercase"
                          >
                            Phase 0{presentationSlides[activePresentationPhase].index + 1}
                          </motion.span>
                          <h2 className="text-7xl font-serif italic text-white leading-tight">
                            {presentationSlides[activePresentationPhase].phase.title}
                          </h2>
                          <p className="text-xl text-[#e0d8d0]/60 font-light max-w-2xl mx-auto">
                            {presentationSlides[activePresentationPhase].phase.pmRationale}
                          </p>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                          <div className="space-y-6">
                            <h4 className="text-xs font-bold uppercase tracking-widest text-[#ff4e00]/60 flex items-center gap-2">
                              <Target className="w-4 h-4" /> Strategic Goals
                            </h4>
                            <ul className="space-y-4">
                              {presentationSlides[activePresentationPhase].phase.goals.map((goal: string, i: number) => (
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
                              {presentationSlides[activePresentationPhase].phase.features.map((feature: string, i: number) => (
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
                      </>
                    )}

                    {presentationSlides[activePresentationPhase].type === 'milestones' && (
                      <div className="space-y-12">
                        <div className="text-center space-y-4">
                          <motion.span 
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            transition={{ delay: 0.3 }}
                            className="text-[#ff4e00] font-mono text-sm tracking-[0.5em] uppercase"
                          >
                            Timeline
                          </motion.span>
                          <h2 className="text-6xl font-serif italic text-white leading-tight">
                            {presentationSlides[activePresentationPhase].title}
                          </h2>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-4xl mx-auto">
                          {presentationSlides[activePresentationPhase].milestones?.map((milestone: any, i: number) => (
                            <motion.div 
                              initial={{ opacity: 0, y: 20 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ delay: 0.4 + (i * 0.1) }}
                              key={i} 
                              className="bg-white/5 border border-white/10 rounded-2xl p-6 flex items-center justify-between"
                            >
                              <div>
                                <h4 className="text-xl font-bold text-white">{milestone.name}</h4>
                                <p className="text-sm text-[#e0d8d0]/60 mt-1 font-mono">Target: {milestone.targetDate}</p>
                              </div>
                              <Flag className="w-8 h-8 text-[#ff4e00]/40" />
                            </motion.div>
                          ))}
                        </div>
                      </div>
                    )}

                    {presentationSlides[activePresentationPhase].type === 'risks' && (
                      <div className="space-y-12">
                        <div className="text-center space-y-4">
                          <motion.span 
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            transition={{ delay: 0.3 }}
                            className="text-[#ff4e00] font-mono text-sm tracking-[0.5em] uppercase"
                          >
                            Mitigation
                          </motion.span>
                          <h2 className="text-6xl font-serif italic text-white leading-tight">
                            {presentationSlides[activePresentationPhase].title}
                          </h2>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-5xl mx-auto">
                          {presentationSlides[activePresentationPhase].phases?.flatMap((p: any) => p.risks || []).slice(0, 6).map((risk: any, i: number) => (
                            <motion.div 
                              initial={{ opacity: 0, scale: 0.9 }}
                              animate={{ opacity: 1, scale: 1 }}
                              transition={{ delay: 0.4 + (i * 0.1) }}
                              key={i} 
                              className="bg-red-500/5 border border-red-500/20 rounded-2xl p-6"
                            >
                              <div className="flex items-center gap-3 mb-3">
                                <ShieldAlert className="w-5 h-5 text-red-500" />
                                <h4 className="text-lg font-bold text-white">{risk.description}</h4>
                              </div>
                              <p className="text-[#e0d8d0]/70 text-sm">Mitigation: {risk.mitigation}</p>
                            </motion.div>
                          ))}
                        </div>
                      </div>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Navigation Controls */}
            <div className="p-12 border-t border-white/5 flex items-center justify-between">
              <div className="flex gap-2">
                {presentationSlides.map((_, i) => (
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
              <div className="flex gap-4 items-center">
                <button
                  onClick={handlePlaySlideAudio}
                  disabled={isProcessing}
                  className="px-6 py-4 rounded-2xl border border-white/10 hover:bg-white/5 transition-all font-bold uppercase text-xs tracking-widest flex items-center gap-2 text-[#ff4e00]"
                >
                  {isProcessing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Volume2 className="w-4 h-4" />}
                  Read Slide
                </button>
                <button
                  onClick={() => setActivePresentationPhase(prev => Math.max(0, prev - 1))}
                  disabled={activePresentationPhase === 0}
                  className="px-8 py-4 rounded-2xl border border-white/10 hover:bg-white/5 disabled:opacity-20 transition-all font-bold uppercase text-xs tracking-widest"
                >
                  Previous
                </button>
                <button
                  onClick={() => {
                    if (activePresentationPhase < presentationSlides.length - 1) {
                      setActivePresentationPhase(prev => prev + 1);
                    } else {
                      setIsPresenting(false);
                      setActivePresentationPhase(0);
                    }
                  }}
                  className="px-8 py-4 rounded-2xl bg-[#ff4e00] text-black hover:bg-[#ff4e00]/90 transition-all font-bold uppercase text-xs tracking-widest"
                >
                  {activePresentationPhase === presentationSlides.length - 1 ? "Finish" : "Next"}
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

      <main onMouseMove={handleMouseMove} className="relative z-10 max-w-6xl mx-auto px-6 py-12 grid grid-cols-1 lg:grid-cols-12 gap-8">
        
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
                        <button 
                          onClick={() => setViewMode('resource')}
                          className={cn(
                            "p-2 rounded-full transition-all",
                            viewMode === 'resource' ? "bg-[#ff4e00] text-black" : "text-[#e0d8d0]/40 hover:text-[#e0d8d0]"
                          )}
                          title="Resource Workload"
                        >
                          <Users className="w-4 h-4" />
                        </button>
                        <button 
                          onClick={() => setViewMode('gantt')}
                          className={cn(
                            "p-2 rounded-full transition-all",
                            viewMode === 'gantt' ? "bg-[#ff4e00] text-black" : "text-[#e0d8d0]/40 hover:text-[#e0d8d0]"
                          )}
                          title="Gantt Chart"
                        >
                          <GanttChartIcon className="w-4 h-4" />
                        </button>
                        <button 
                          onClick={() => setViewMode('budget')}
                          className={cn(
                            "p-2 rounded-full transition-all",
                            viewMode === 'budget' ? "bg-[#ff4e00] text-black" : "text-[#e0d8d0]/40 hover:text-[#e0d8d0]"
                          )}
                          title="Budget Dashboard"
                        >
                          <DollarSign className="w-4 h-4" />
                        </button>
                        <button 
                          onClick={() => setViewMode('graph')}
                          className={cn(
                            "p-2 rounded-full transition-all",
                            viewMode === 'graph' ? "bg-[#ff4e00] text-black" : "text-[#e0d8d0]/40 hover:text-[#e0d8d0]"
                          )}
                          title="Dependency Graph"
                        >
                          <Network className="w-4 h-4" />
                        </button>
                        <button 
                          onClick={() => setViewMode('risks')}
                          className={cn(
                            "p-2 rounded-full transition-all",
                            viewMode === 'risks' ? "bg-[#ff4e00] text-black" : "text-[#e0d8d0]/40 hover:text-[#e0d8d0]"
                          )}
                          title="Risk Matrix"
                        >
                          <AlertTriangle className="w-4 h-4" />
                        </button>
                        <button 
                          onClick={() => setViewMode('issues')}
                          className={cn(
                            "p-2 rounded-full transition-all",
                            viewMode === 'issues' ? "bg-[#ff4e00] text-black" : "text-[#e0d8d0]/40 hover:text-[#e0d8d0]"
                          )}
                          title="Issues Tracker"
                        >
                          <AlertCircle className="w-4 h-4" />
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
                    {displayRoadmap.summary}
                  </p>
                </div>

                {/* Scenario Planning Sliders */}
                <div className="bg-white/5 border border-white/10 rounded-3xl p-6 flex flex-col md:flex-row gap-8 items-center justify-between">
                  <div className="flex items-center gap-4">
                    <div className="p-2 bg-[#ff4e00]/10 rounded-xl">
                      <RefreshCw className="w-4 h-4 text-[#ff4e00]" />
                    </div>
                    <div>
                      <h4 className="text-[10px] font-bold uppercase tracking-widest text-white/80">Scenario Planning</h4>
                      <p className="text-[9px] text-white/20 uppercase tracking-widest font-bold">What-if Analysis</p>
                    </div>
                  </div>

                  <div className="flex-1 w-full grid grid-cols-1 md:grid-cols-2 gap-8">
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <label className="text-[9px] font-bold uppercase tracking-widest text-white/40">Budget Multiplier</label>
                        <span className="text-[10px] font-mono text-[#ff4e00] font-bold">{(budgetMultiplier * 100).toFixed(0)}%</span>
                      </div>
                      <input 
                        type="range" 
                        min="0.5" 
                        max="2" 
                        step="0.1" 
                        value={budgetMultiplier}
                        onChange={(e) => setBudgetMultiplier(parseFloat(e.target.value))}
                        className="w-full h-1.5 bg-white/10 rounded-lg appearance-none cursor-pointer accent-[#ff4e00]"
                      />
                      <div className="flex justify-between text-[8px] text-white/10 font-bold uppercase">
                        <span>-50%</span>
                        <span>Normal</span>
                        <span>+100%</span>
                      </div>
                    </div>

                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <label className="text-[9px] font-bold uppercase tracking-widest text-white/40">Timeline Multiplier</label>
                        <span className="text-[10px] font-mono text-[#ff4e00] font-bold">{(timelineMultiplier * 100).toFixed(0)}%</span>
                      </div>
                      <input 
                        type="range" 
                        min="0.5" 
                        max="2" 
                        step="0.1" 
                        value={timelineMultiplier}
                        onChange={(e) => setTimelineMultiplier(parseFloat(e.target.value))}
                        className="w-full h-1.5 bg-white/10 rounded-lg appearance-none cursor-pointer accent-[#ff4e00]"
                      />
                      <div className="flex justify-between text-[8px] text-white/10 font-bold uppercase">
                        <span>Fast</span>
                        <span>Normal</span>
                        <span>Slow</span>
                      </div>
                    </div>
                  </div>

                  {(budgetMultiplier !== 1 || timelineMultiplier !== 1) && (
                    <button 
                      onClick={() => {
                        setBudgetMultiplier(1);
                        setTimelineMultiplier(1);
                      }}
                      className="px-4 py-2 bg-white/5 border border-white/10 rounded-xl text-[9px] font-bold uppercase tracking-widest text-white/40 hover:text-white hover:border-[#ff4e00]/50 transition-all"
                    >
                      Reset
                    </button>
                  )}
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
                    <p className="text-sm leading-relaxed text-[#e0d8d0]/90 mb-6">
                      {displayRoadmap.startingPoint}
                    </p>
                    
                    {displayRoadmap.kickstartChecklist && displayRoadmap.kickstartChecklist.length > 0 && (
                      <div className="space-y-3 pt-4 border-t border-[#ff4e00]/10">
                        <div className="flex items-center gap-2 text-[#ff4e00]/60 mb-2">
                          <ClipboardList className="w-4 h-4" />
                          <span className="text-[10px] font-bold uppercase tracking-wider">First Actions Checklist</span>
                        </div>
                        {displayRoadmap.kickstartChecklist.map((step, i) => {
                          const isCompleted = displayRoadmap.completedChecklist?.includes(i);
                          return (
                            <div 
                              key={i} 
                              className="flex items-start gap-3 group/step cursor-pointer"
                              onClick={() => toggleChecklistItem(i)}
                            >
                              <div className={cn(
                                "mt-1 w-4 h-4 rounded border flex items-center justify-center transition-colors shrink-0",
                                isCompleted 
                                  ? "border-[#ff4e00] bg-[#ff4e00]" 
                                  : "border-[#ff4e00]/30 group-hover/step:border-[#ff4e00]/60"
                              )}>
                                {isCompleted ? (
                                  <Check className="w-3 h-3 text-black" />
                                ) : (
                                  <div className="w-1.5 h-1.5 rounded-full bg-[#ff4e00] opacity-0 group-hover/step:opacity-40 transition-opacity" />
                                )}
                              </div>
                              <p className={cn(
                                "text-[11px] leading-relaxed transition-colors",
                                isCompleted ? "text-[#e0d8d0]/40 line-through" : "text-[#e0d8d0]/70 group-hover/step:text-[#e0d8d0]"
                              )}>
                                {step}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                  <div className="bg-white/5 border border-white/10 rounded-3xl p-6">
                    <div className="flex items-center gap-2 mb-4 text-white">
                      <Target className="w-5 h-5" />
                      <span className="text-xs font-bold uppercase tracking-widest">Core MVP Features</span>
                    </div>
                    <div className="space-y-4">
                      {displayRoadmap.mvpFeatures.map((feature, i) => (
                        <div key={i} className="group">
                          <h4 className="text-[11px] font-bold text-white uppercase tracking-wider mb-1 flex items-center gap-2">
                            <span className="w-1 h-1 rounded-full bg-[#ff4e00]" />
                            {feature.title}
                          </h4>
                          <p className="text-[10px] text-[#e0d8d0]/60 leading-relaxed pl-3 border-l border-white/5 group-hover:border-[#ff4e00]/30 transition-colors">
                            {feature.description}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Phase Navigation */}
                <div className="sticky top-4 z-20 bg-[#0a0502]/90 backdrop-blur-xl py-4 px-6 rounded-2xl border border-white/10 flex items-center gap-4 overflow-x-auto custom-scrollbar shadow-2xl">
                  <div className="text-[10px] font-bold uppercase tracking-widest text-[#ff4e00] shrink-0 flex items-center gap-2">
                    <Map className="w-4 h-4" />
                    Roadmap
                  </div>
                  <div className="w-px h-6 bg-white/10 shrink-0" />
                  <div className="flex gap-2">
                    {displayRoadmap.phases.map((phase, idx) => (
                      <button
                        key={idx}
                        onClick={() => {
                          const element = document.getElementById(`phase-${idx}`);
                          if (element) {
                            const y = element.getBoundingClientRect().top + window.scrollY - 100;
                            window.scrollTo({ top: y, behavior: 'smooth' });
                          }
                        }}
                        className="whitespace-nowrap px-4 py-2 rounded-full bg-white/5 border border-white/10 text-[10px] font-bold uppercase tracking-widest text-[#e0d8d0]/60 hover:text-white hover:bg-white/10 hover:border-[#ff4e00]/50 transition-all flex items-center gap-2 group/nav"
                      >
                        <span className="text-[#ff4e00]/60 group-hover/nav:text-[#ff4e00] transition-colors">0{idx + 1}</span> {phase.title}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-6">
                  {displayRoadmap.phases.map((phase, idx) => (
                    <motion.div 
                      key={idx}
                      id={`phase-${idx}`}
                      initial={{ opacity: 0, y: 20 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: idx * 0.1 }}
                      className="group bg-white/5 hover:bg-white/[0.08] border border-white/10 rounded-3xl p-8 transition-all duration-500 scroll-mt-24"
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
                            <div className="flex flex-col items-end">
                              <span className="text-[9px] font-mono text-white/20">{calculateProgress(phase.tasks)}% Complete</span>
                              <span className="text-[8px] font-mono text-[#ff4e00]/40">
                                Total Effort: {phase.tasks.reduce((sum, t) => sum + (t.estimation?.value || 0), 0)} {phase.tasks[0]?.estimation?.unit || 'units'}
                              </span>
                              {phase.budget && (
                                <span className="text-[8px] font-mono text-green-500/60 mt-1">
                                  Budget: {phase.budget.toLocaleString()} {displayRoadmap.currency || 'USD'}
                                </span>
                              )}
                            </div>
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
                                          <div className="relative flex items-center gap-2">
                                            <span className="text-[9px] font-mono text-[#ff4e00]/40 shrink-0">#{task.id.slice(-4)}</span>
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
                                          <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-white/5 border border-white/10 group-hover/task:border-[#ff4e00]/20 transition-all">
                                            <Timer className="w-3 h-3 text-[#ff4e00]/60" />
                                            <input 
                                              type="text" 
                                              value={`${task.estimation?.value || 0} ${task.estimation?.unit || 'h'}`}
                                              onChange={(e) => {
                                                const raw = e.target.value;
                                                const value = parseFloat(raw) || 0;
                                                const unit = raw.replace(/[0-9.]/g, '').trim() || 'h';
                                                updateTask(idx, task.id, { estimation: { value, unit } });
                                              }}
                                              className="bg-transparent border-none p-0 text-[10px] font-bold text-[#e0d8d0]/80 focus:ring-0 w-20 placeholder:text-white/10"
                                              placeholder="Est (e.g. 4h)"
                                            />
                                          </div>
                                          <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-white/5 border border-white/10 group-hover/task:border-[#ff4e00]/20 transition-all">
                                            <DollarSign className="w-3 h-3 text-green-500/60" />
                                            <input 
                                              type="number" 
                                              value={task.cost || 0}
                                              onChange={(e) => updateTask(idx, task.id, { cost: parseFloat(e.target.value) || 0 })}
                                              className="bg-transparent border-none p-0 text-[10px] font-bold text-green-500/80 focus:ring-0 w-16 placeholder:text-white/10"
                                              placeholder="Cost"
                                            />
                                          </div>
                                          <div className="flex items-center gap-1.5">
                                            <Link2 className="w-3 h-3 text-[#ff4e00]/60" />
                                            <input 
                                              type="text" 
                                              value={task.dependencies.join(', ')}
                                              onChange={(e) => {
                                                const deps = e.target.value.split(',').map(s => s.trim()).filter(s => s !== '');
                                                updateTask(idx, task.id, { dependencies: deps });
                                              }}
                                              className="bg-transparent border-none p-0 text-[10px] text-[#e0d8d0]/60 focus:ring-0 w-32 placeholder:text-white/10"
                                              placeholder="Deps (ID1, ID2)..."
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
                              <Flag className="w-4 h-4" />
                              <span className="text-[10px] font-bold uppercase tracking-widest">Key Milestones</span>
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                              {phase.milestones?.map((milestone, mIdx) => (
                                <div key={mIdx} className="bg-white/5 border border-white/10 rounded-xl p-4 flex items-center justify-between group/milestone hover:bg-white/[0.08] transition-colors">
                                  <div>
                                    <h4 className="text-sm font-bold text-white">{milestone.name}</h4>
                                    <p className="text-[10px] text-[#e0d8d0]/60 mt-1 font-mono">Target: {milestone.targetDate}</p>
                                  </div>
                                  <button
                                    onClick={() => {
                                      const statuses: Milestone['status'][] = ['upcoming', 'in-progress', 'completed'];
                                      const next = statuses[(statuses.indexOf(milestone.status) + 1) % statuses.length];
                                      updateMilestone(idx, milestone.name, { status: next });
                                    }}
                                    className={cn(
                                      "px-2 py-1 rounded-md text-[9px] font-bold uppercase tracking-wider border transition-all",
                                      milestone.status === 'completed' ? "bg-green-500/10 border-green-500/30 text-green-500 hover:bg-green-500/20" :
                                      milestone.status === 'in-progress' ? "bg-orange-500/10 border-orange-500/30 text-orange-500 hover:bg-orange-500/20" :
                                      "bg-blue-500/10 border-blue-500/30 text-blue-500 hover:bg-blue-500/20"
                                    )}
                                  >
                                    {milestone.status.replace('-', ' ')}
                                  </button>
                                </div>
                              ))}
                            </div>
                          </div>

                          <div className="pt-6 border-t border-white/5">
                            <div className="flex items-center gap-2 mb-3 text-[#ff4e00]/60">
                              <ShieldAlert className="w-4 h-4" />
                              <span className="text-[10px] font-bold uppercase tracking-widest">Potential Risks & Mitigation</span>
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                              {phase.risks.map((risk) => {
                                const severityLevels = ['very-low', 'low', 'medium', 'high', 'very-high'];
                                const score = (severityLevels.indexOf(risk.impact) + 1) * (severityLevels.indexOf(risk.probability) + 1);
                                const isCritical = score >= 16;
                                const isHigh = score >= 9 && score < 16;
                                
                                return (
                                  <div 
                                    key={risk.id} 
                                    className={cn(
                                      "border rounded-2xl p-5 space-y-4 transition-all hover:bg-white/[0.03]",
                                      isCritical ? "bg-red-500/10 border-red-500/30" : 
                                      isHigh ? "bg-orange-500/5 border-orange-500/20" : 
                                      "bg-white/5 border-white/10"
                                    )}
                                  >
                                    <div className="flex flex-col gap-1">
                                      <div className="flex items-center justify-between">
                                        <div className="flex items-center gap-2">
                                          <div className={cn(
                                            "w-2 h-2 rounded-full animate-pulse",
                                            isCritical ? "bg-red-500" : isHigh ? "bg-orange-500" : "bg-blue-500"
                                          )} />
                                          <span className="text-[10px] uppercase font-bold tracking-widest text-white/40">
                                            {risk.category || 'General Risk'}
                                          </span>
                                        </div>
                                        <div className="flex gap-1.5">
                                          <button
                                            onClick={() => {
                                              const levels: Risk['impact'][] = ['very-low', 'low', 'medium', 'high', 'very-high'];
                                              const next = levels[(levels.indexOf(risk.impact) + 1) % levels.length];
                                              updateRisk(idx, risk.id, { impact: next });
                                            }}
                                            className={cn(
                                              "px-2 py-0.5 rounded-md text-[8px] font-black uppercase border transition-all",
                                              risk.impact === 'very-high' ? "bg-red-600/30 border-red-600/50 text-red-500" :
                                              risk.impact === 'high' ? "bg-red-500/20 border-red-500/40 text-red-400" :
                                              risk.impact === 'medium' ? "bg-yellow-500/20 border-yellow-500/40 text-yellow-500" :
                                              risk.impact === 'low' ? "bg-blue-500/20 border-blue-500/40 text-blue-400" :
                                              "bg-blue-600/10 border-blue-600/30 text-blue-500"
                                            )}
                                          >
                                            Impact: {risk.impact.replace('-', ' ')}
                                          </button>
                                          <button
                                            onClick={() => {
                                              const levels: Risk['probability'][] = ['very-low', 'low', 'medium', 'high', 'very-high'];
                                              const next = levels[(levels.indexOf(risk.probability) + 1) % levels.length];
                                              updateRisk(idx, risk.id, { probability: next });
                                            }}
                                            className={cn(
                                              "px-2 py-0.5 rounded-md text-[8px] font-black uppercase border transition-all",
                                              risk.probability === 'very-high' ? "bg-red-600/30 border-red-600/50 text-red-500" :
                                              risk.probability === 'high' ? "bg-red-500/20 border-red-500/40 text-red-400" :
                                              risk.probability === 'medium' ? "bg-yellow-500/20 border-yellow-500/40 text-yellow-500" :
                                              risk.probability === 'low' ? "bg-blue-500/20 border-blue-500/40 text-blue-400" :
                                              "bg-blue-600/10 border-blue-600/30 text-blue-500"
                                            )}
                                          >
                                            Prob: {risk.probability.replace('-', ' ')}
                                          </button>
                                        </div>
                                      </div>
                                      <textarea 
                                        value={risk.description}
                                        onChange={(e) => updateRisk(idx, risk.id, { description: e.target.value })}
                                        className="bg-transparent border-none p-0 text-sm font-medium text-white focus:ring-0 w-full resize-none min-h-[40px] leading-relaxed"
                                        placeholder="Describe the risk..."
                                      />
                                    </div>
                                    <div className="flex flex-col gap-1 pt-3 border-t border-white/5">
                                      <div className="flex items-center gap-2 mb-1">
                                        <ShieldAlert className="w-3 h-3 text-[#ff4e00]" />
                                        <span className="text-[9px] uppercase font-bold text-[#ff4e00] tracking-widest">Mitigation Strategy</span>
                                      </div>
                                      <textarea 
                                        value={risk.mitigation}
                                        onChange={(e) => updateRisk(idx, risk.id, { mitigation: e.target.value })}
                                        className="bg-transparent border-none p-0 text-xs text-[#e0d8d0]/60 italic focus:ring-0 w-full resize-none min-h-[40px] leading-relaxed"
                                        placeholder="How to mitigate..."
                                      />
                                    </div>
                                  </div>
                                );
                              })}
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
                ) : viewMode === 'kanban' ? (
                  <KanbanBoard 
                    roadmap={adjustedRoadmap || currentRoadmap} 
                    onUpdateTask={handleUpdateTask}
                    onAddTask={handleAddTask}
                    onDeleteTask={handleDeleteTask}
                    onEditTask={(pIdx, tIdx, task) => {
                      setSelectedPhaseIndex(pIdx);
                      setSelectedTaskIndex(tIdx);
                      setSelectedTask(task);
                      setIsNewTask(false);
                      setIsTaskModalOpen(true);
                    }}
                  />
                ) : viewMode === 'resource' ? (
                  <ResourceWorkload roadmap={adjustedRoadmap || currentRoadmap} />
                ) : viewMode === 'gantt' ? (
                  <GanttChart roadmap={adjustedRoadmap || currentRoadmap} />
                ) : viewMode === 'budget' ? (
                  <BudgetDashboard roadmap={adjustedRoadmap || currentRoadmap} />
                ) : viewMode === 'risks' ? (
                  <RiskMatrix roadmap={adjustedRoadmap || currentRoadmap} />
                ) : viewMode === 'issues' ? (
                  <div className="space-y-6">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div className="p-2 bg-red-500/10 rounded-xl">
                          <AlertCircle className="w-5 h-5 text-red-500" />
                        </div>
                        <div>
                          <h2 className="text-xl font-bold text-white">Issues Tracker</h2>
                          <p className="text-[10px] text-white/40 uppercase tracking-widest font-bold">Manage and resolve task blockers</p>
                        </div>
                      </div>
                      <button 
                        onClick={() => setIsIssueModalOpen(true)}
                        className="px-6 py-3 bg-red-500 text-white rounded-2xl text-[10px] font-bold uppercase tracking-widest hover:bg-red-600 transition-all flex items-center gap-2 shadow-lg shadow-red-500/20"
                      >
                        <AlertCircle className="w-4 h-4" />
                        Raise New Issue
                      </button>
                    </div>
                    <IssuesView 
                      roadmap={currentRoadmap} 
                      onUpdateIssue={handleUpdateIssue}
                      onDeleteIssue={handleDeleteIssue}
                    />
                  </div>
                ) : (
                  <DependencyGraph roadmap={adjustedRoadmap || currentRoadmap} />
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

      {/* Remote Cursors */}
      {Object.entries(remoteCursors).map(([id, cursor]) => (
        <motion.div
          key={id}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, x: cursor.x * window.innerWidth, y: cursor.y * window.innerHeight }}
          className="fixed pointer-events-none z-[9999] flex flex-col items-center"
        >
          <MousePointer2 className="w-4 h-4 text-[#ff4e00] fill-[#ff4e00]" />
          <span className="bg-[#ff4e00] text-black text-[8px] font-bold px-1 rounded whitespace-nowrap">
            {cursor.userName}
          </span>
        </motion.div>
      ))}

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

      {/* New Components */}
      <ChatSidebar 
        roadmap={displayRoadmap} 
        onUpdateRoadmap={handleUpdateRoadmap} 
      />

      <TaskModal
        isOpen={isTaskModalOpen}
        onClose={() => setIsTaskModalOpen(false)}
        task={selectedTask}
        isNew={isNewTask}
        onSave={(task) => {
          if (isNewTask) {
            handleSaveNewTask(task);
          } else if (selectedPhaseIndex !== null && selectedTaskIndex !== null) {
            handleUpdateTask(selectedPhaseIndex, selectedTaskIndex, task);
          }
        }}
        onDelete={() => {
          if (selectedPhaseIndex !== null && selectedTaskIndex !== null) {
            handleDeleteTask(selectedPhaseIndex, selectedTaskIndex);
          }
        }}
      />

      <IssueModal
        isOpen={isIssueModalOpen}
        onClose={() => setIsIssueModalOpen(false)}
        roadmap={currentRoadmap}
        onSave={handleRaiseIssue}
        userEmail={user?.email || 'Anonymous'}
      />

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
