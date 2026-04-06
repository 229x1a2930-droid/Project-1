import { GoogleGenAI, ThinkingLevel, Type, Modality } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

export interface Task {
  id: string;
  description: string;
  owner: string;
  deadline: string;
  status: 'todo' | 'in-progress' | 'done';
  priority: 'low' | 'medium' | 'high';
  estimation: {
    value: number;
    unit: string;
  };
  dependencies: string[]; // Array of task IDs
  startDate?: string; // ISO date string
  duration?: number; // estimated duration in days
  cost?: number; // estimated cost for this task
}

export interface Issue {
  id: string;
  taskId: string;
  taskDescription: string;
  description: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  status: 'open' | 'resolved' | 'closed';
  reportedBy: string;
  createdAt: string;
}

export type RiskCategory = 'technical' | 'market' | 'operational' | 'financial' | 'legal' | 'other';
export type RiskLevel = 'very-low' | 'low' | 'medium' | 'high' | 'very-high';

export interface Risk {
  id: string;
  description: string;
  mitigation: string;
  category: RiskCategory;
  impact: RiskLevel;
  probability: RiskLevel;
}

export interface MVPFeature {
  title: string;
  description: string;
}

export interface Milestone {
  name: string;
  targetDate: string;
  status: 'upcoming' | 'in-progress' | 'completed';
}

export interface RoadmapPhase {
  phase: string;
  title: string;
  goals: string[];
  tasks: Task[];
  features: string[];
  pmRationale: string;
  risks: Risk[];
  budget?: number; // estimated budget for this phase
  milestones: Milestone[];
}

export interface RoadmapResponse {
  projectName: string;
  summary: string;
  clientImpact: string;
  techStack: string[];
  timeToMVP: string;
  startingPoint: string;
  kickstartChecklist: string[];
  completedChecklist?: number[];
  mvpFeatures: MVPFeature[];
  phases: RoadmapPhase[];
  totalBudget?: number;
  currency?: string;
  milestones: Milestone[];
  issues?: Issue[];
}

const roadmapSchema = {
  type: Type.OBJECT,
  properties: {
    projectName: { type: Type.STRING },
    summary: { type: Type.STRING },
    clientImpact: { type: Type.STRING, description: "How this project helps the clients and the value proposition" },
    techStack: { type: Type.ARRAY, items: { type: Type.STRING }, description: "Proposed architecture and technology stack" },
    timeToMVP: { type: Type.STRING, description: "Estimated time to show a basic solution/MVP (e.g., '3 Months')" },
    startingPoint: { type: Type.STRING },
    kickstartChecklist: { type: Type.ARRAY, items: { type: Type.STRING } },
    mvpFeatures: { 
      type: Type.ARRAY, 
      items: { 
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          description: { type: Type.STRING }
        },
        required: ["title", "description"]
      } 
    },
    phases: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          phase: { type: Type.STRING },
          title: { type: Type.STRING },
          goals: { type: Type.ARRAY, items: { type: Type.STRING } },
          tasks: { 
            type: Type.ARRAY, 
            items: { 
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                description: { type: Type.STRING },
                owner: { type: Type.STRING, description: "Suggested role (e.g., Lead Dev, Designer)" },
                deadline: { type: Type.STRING, description: "Relative deadline (e.g., Week 1, Day 3)" },
                status: { type: Type.STRING, enum: ["todo", "in-progress", "done"] },
                priority: { type: Type.STRING, enum: ["low", "medium", "high"] },
                estimation: { 
                  type: Type.OBJECT,
                  properties: {
                    value: { type: Type.NUMBER },
                    unit: { type: Type.STRING, description: "e.g., hours, points, days" }
                  },
                  required: ["value", "unit"]
                },
                dependencies: { type: Type.ARRAY, items: { type: Type.STRING }, description: "IDs of tasks this task depends on" },
                startDate: { type: Type.STRING, description: "Estimated start date in YYYY-MM-DD format" },
                duration: { type: Type.NUMBER, description: "Estimated duration in days" },
                cost: { type: Type.NUMBER, description: "Estimated cost for this task" }
              },
              required: ["id", "description", "owner", "deadline", "status", "priority", "estimation", "dependencies", "startDate", "duration", "cost"]
            } 
          },
          features: { type: Type.ARRAY, items: { type: Type.STRING } },
          pmRationale: { type: Type.STRING },
          risks: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                description: { type: Type.STRING },
                mitigation: { type: Type.STRING },
                category: { type: Type.STRING, enum: ["technical", "market", "operational", "financial", "legal", "other"] },
                impact: { type: Type.STRING, enum: ["very-low", "low", "medium", "high", "very-high"] },
                probability: { type: Type.STRING, enum: ["very-low", "low", "medium", "high", "very-high"] }
              },
              required: ["id", "description", "mitigation", "category", "impact", "probability"]
            }
          },
          budget: { type: Type.NUMBER, description: "Estimated budget for this phase" },
          milestones: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                targetDate: { type: Type.STRING, description: "Target date in YYYY-MM-DD format" },
                status: { type: Type.STRING, enum: ["upcoming", "in-progress", "completed"] }
              },
              required: ["name", "targetDate", "status"]
            }
          }
        },
        required: ["phase", "title", "goals", "tasks", "features", "pmRationale", "risks", "budget", "milestones"]
      }
    },
    totalBudget: { type: Type.NUMBER },
    currency: { type: Type.STRING, description: "Currency code (e.g., USD, EUR)" },
    milestones: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          targetDate: { type: Type.STRING, description: "Target date in YYYY-MM-DD format" },
          status: { type: Type.STRING, enum: ["upcoming", "in-progress", "completed"] }
        },
        required: ["name", "targetDate", "status"]
      },
      description: "Global milestones for the entire roadmap, including milestones from each phase."
    },
    issues: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          taskId: { type: Type.STRING },
          taskDescription: { type: Type.STRING },
          description: { type: Type.STRING },
          severity: { type: Type.STRING, enum: ["low", "medium", "high", "critical"] },
          status: { type: Type.STRING, enum: ["open", "resolved", "closed"] },
          reportedBy: { type: Type.STRING },
          createdAt: { type: Type.STRING }
        },
        required: ["id", "taskId", "taskDescription", "description", "severity", "status", "reportedBy", "createdAt"]
      }
    }
  },
  required: ["projectName", "summary", "clientImpact", "techStack", "timeToMVP", "startingPoint", "kickstartChecklist", "mvpFeatures", "phases", "totalBudget", "currency", "milestones"]
};

export async function generateRoadmap(prompt: string): Promise<RoadmapResponse> {
  const response = await ai.models.generateContent({
    model: "gemini-3.1-pro-preview",
    contents: `Act as a world-class IT Consulting Firm Solution Architect and Product Manager (like at Infosys, Accenture, or McKinsey). The user wants to build: "${prompt}". 
    Generate a highly sophisticated, iterative roadmap with deep strategic reasoning, structured as a formal client pitch.
    
    CRITICAL NLP ENHANCEMENTS:
    1. ANALYZE THE MARKET & CLIENT IMPACT: Briefly identify the target user personas, their primary pain points, and provide a strong 'clientImpact' statement explaining the exact value proposition and how it helps the client's business.
    2. ARCHITECTURE & TECH STACK: Define the 'techStack' (array of strings) detailing how we are building it (e.g., React, Node.js, AWS, PostgreSQL).
    3. TIME TO MVP: Provide a clear 'timeToMVP' estimate (e.g., "12 Weeks", "3 Months") indicating how long until we can show a basic solution.
    4. STRATEGIC POSITIONING: Conduct a mini-SWOT analysis (Strengths, Weaknesses, Opportunities, Threats) for this specific idea.
    5. DEFINE SUCCESS: List 3-5 Key Performance Indicators (KPIs) to track progress.
    6. WHERE TO BEGIN: Define the absolute first technical or strategic step in 'startingPoint', and then provide a 3-5 step actionable 'kickstartChecklist' for the very first actions.
    7. MVP CORE: Provide a granular and descriptive list of non-negotiable features for a successful market entry. Each feature must have a 'title' and a 'description' that clearly defines it and explains how it directly addresses core user needs and pain points identified in the market analysis.
    8. ITERATIVE PHASES: Break the journey into 3-4 logical phases (MVP, V2, Scale).
    
    For each phase, provide:
    1. Title
    2. Strategic Goals
    3. Key Tasks (Each task must have a clear description, a suggested owner role, a relative deadline like "Week 2", a priority level: "low", "medium", "high", an estimation of effort with a numeric 'value' and a 'unit' like "hours" or "points", a list of task IDs it depends on if any, an estimated 'startDate' in YYYY-MM-DD format starting from today, a 'duration' in days, and an estimated 'cost' in the specified currency).
    4. Specific Features to be included in this stage
    5. PM Rationale (Why this phase comes first/next, what risks we are mitigating).
    6. Potential Risks (Identify 2-3 specific risks for this phase. For each risk, provide a description, a mitigation strategy, a category: "technical", "market", "operational", "financial", "legal", or "other", an impact level: "very-low", "low", "medium", "high", or "very-high", and a probability level: "very-low", "low", "medium", "high", or "very-high").
    7. Phase Budget (Estimated total cost for this phase).
    8. Milestones (Generate 1-2 key milestones for this phase. Each milestone must have a 'name', a 'targetDate' in YYYY-MM-DD format, and a 'status' like 'upcoming', 'in-progress', or 'completed').
    
    Also provide a 'totalBudget' for the entire project, a 'currency' (e.g., USD), and a global 'milestones' array at the root level containing all the milestones generated for each phase.
    
    Keep the summary strategically dense but readable.`,
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
      responseMimeType: "application/json",
      responseSchema: roadmapSchema
    }
  });

  return JSON.parse(response.text || "{}");
}

export interface ChatResponse {
  message: string;
  updatedRoadmap?: RoadmapResponse;
}

export async function chatWithAssistant(
  message: string,
  history: { role: 'user' | 'assistant', content: string }[],
  currentRoadmap: RoadmapResponse | null
): Promise<ChatResponse> {
  const contents = history.map(msg => ({
    role: msg.role === 'user' ? 'user' : 'model',
    parts: [{ text: msg.content }]
  }));
  
  contents.push({ role: 'user', parts: [{ text: message }] });

  const systemInstruction = `You are a world-class IT Consulting Firm Solution Architect and Product Manager (like at Infosys, Accenture, or McKinsey).
You help the user refine their roadmap, analyze risks, and brainstorm features.
${currentRoadmap ? `Current Roadmap Context: ${JSON.stringify(currentRoadmap)}` : 'No roadmap generated yet.'}
If the user asks to modify the roadmap (add tasks, change phases, etc.) or generate a new one, you MUST return the fully updated roadmap JSON in the \`updatedRoadmap\` field. Otherwise, just answer their question in the \`message\` field.

CRITICAL REQUIREMENTS FOR ROADMAP JSON:
1. clientImpact: Explain the exact value proposition and how it helps the client's business.
2. techStack: Array of strings detailing the proposed architecture (e.g., React, Node.js, AWS).
3. timeToMVP: Clear estimate (e.g., "12 Weeks", "3 Months") indicating time to basic solution.
Make sure these fields are always populated when generating or updating the roadmap.`;

  const response = await ai.models.generateContent({
    model: "gemini-3.1-pro-preview",
    contents: contents as any,
    config: {
      systemInstruction,
      thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          message: { type: Type.STRING, description: "Your conversational response to the user" },
          updatedRoadmap: roadmapSchema
        },
        required: ["message"]
      }
    }
  });

  return JSON.parse(response.text || "{}");
}

export async function textToSpeech(text: string): Promise<string> {
  const response = await ai.models.generateContent({
    model: "gemini-2.5-flash-preview-tts",
    contents: [{ parts: [{ text: `Speak as a professional, encouraging Product Manager: ${text}` }] }],
    config: {
      responseModalities: [Modality.AUDIO],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName: 'Kore' },
        },
      },
    },
  });

  const part = response.candidates?.[0]?.content?.parts?.[0];
  const base64Audio = part?.inlineData?.data;
  
  if (!base64Audio) return "";

  // Gemini TTS returns raw PCM (16-bit, mono, 24kHz). 
  // We need to wrap it in a WAV header so the <audio> element can play it.
  const pcmData = Uint8Array.from(atob(base64Audio), c => c.charCodeAt(0));
  const wavHeader = createWavHeader(pcmData.length, 24000);
  const wavData = new Uint8Array(wavHeader.length + pcmData.length);
  wavData.set(wavHeader);
  wavData.set(pcmData, wavHeader.length);

  let binary = '';
  const bytes = new Uint8Array(wavData);
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64Wav = btoa(binary);
  return `data:audio/wav;base64,${base64Wav}`;
}

function createWavHeader(dataLength: number, sampleRate: number): Uint8Array {
  const header = new ArrayBuffer(44);
  const view = new DataView(header);

  // RIFF identifier
  view.setUint32(0, 0x52494646, false); // "RIFF"
  // File length
  view.setUint32(4, 36 + dataLength, true);
  // RIFF type
  view.setUint32(8, 0x57415645, false); // "WAVE"
  // Format chunk identifier
  view.setUint32(12, 0x666d7420, false); // "fmt "
  // Format chunk length
  view.setUint32(16, 16, true);
  // Sample format (1 is PCM)
  view.setUint16(20, 1, true);
  // Channel count (1 for mono)
  view.setUint16(22, 1, true);
  // Sample rate
  view.setUint32(24, sampleRate, true);
  // Byte rate (sampleRate * channels * bitsPerSample / 8)
  view.setUint32(28, sampleRate * 2, true);
  // Block align (channels * bitsPerSample / 8)
  view.setUint16(32, 2, true);
  // Bits per sample
  view.setUint16(34, 16, true);
  // Data chunk identifier
  view.setUint32(36, 0x64617461, false); // "data"
  // Data chunk length
  view.setUint32(40, dataLength, true);

  return new Uint8Array(header);
}
