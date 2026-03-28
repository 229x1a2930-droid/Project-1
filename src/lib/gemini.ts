import { GoogleGenAI, ThinkingLevel, Type, Modality } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

export interface Task {
  id: string;
  description: string;
  owner: string;
  deadline: string;
  status: 'todo' | 'in-progress' | 'done';
  priority: 'low' | 'medium' | 'high';
  estimation: string;
  dependencies: string[]; // Array of task IDs
}

export interface Risk {
  id: string;
  description: string;
  mitigation: string;
  impact: 'low' | 'medium' | 'high';
  probability: 'low' | 'medium' | 'high';
}

export interface RoadmapPhase {
  phase: string;
  title: string;
  goals: string[];
  tasks: Task[];
  features: string[];
  pmRationale: string;
  risks: Risk[];
}

export interface RoadmapResponse {
  projectName: string;
  summary: string;
  startingPoint: string;
  mvpFeatures: string[];
  phases: RoadmapPhase[];
}

export async function generateRoadmap(prompt: string): Promise<RoadmapResponse> {
  const response = await ai.models.generateContent({
    model: "gemini-3.1-pro-preview",
    contents: `Act as a world-class Product Manager and Strategic Consultant. The user wants to build: "${prompt}". 
    Generate a highly sophisticated, iterative roadmap with deep strategic reasoning. 
    
    CRITICAL NLP ENHANCEMENTS:
    1. ANALYZE THE MARKET: Briefly identify the target user personas and their primary pain points.
    2. STRATEGIC POSITIONING: Conduct a mini-SWOT analysis (Strengths, Weaknesses, Opportunities, Threats) for this specific idea.
    3. DEFINE SUCCESS: List 3-5 Key Performance Indicators (KPIs) to track progress.
    4. WHERE TO BEGIN: Define the absolute first technical or strategic step.
    5. MVP CORE: List the non-negotiable features for a successful market entry.
    6. ITERATIVE PHASES: Break the journey into 3-4 logical phases (MVP, V2, Scale).
    
    For each phase, provide:
    1. Title
    2. Strategic Goals
    3. Key Tasks (Each task must have a clear description, a suggested owner role, a relative deadline like "Week 2", a priority level: "low", "medium", or "high", an estimation of effort like "4 hours" or "3 story points", and a list of task IDs it depends on if any).
    4. Specific Features to be included in this stage
    5. PM Rationale (Why this phase comes first/next, what risks we are mitigating).
    6. Potential Risks (Identify 2-3 specific risks for this phase. For each risk, provide a description, a mitigation strategy, an impact level: "low", "medium", or "high", and a probability level: "low", "medium", or "high").
    
    Keep the summary strategically dense but readable.`,
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          projectName: { type: Type.STRING },
          summary: { type: Type.STRING },
          startingPoint: { type: Type.STRING },
          mvpFeatures: { type: Type.ARRAY, items: { type: Type.STRING } },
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
                      estimation: { type: Type.STRING, description: "Estimated effort (e.g., 2h, 5pts)" },
                      dependencies: { type: Type.ARRAY, items: { type: Type.STRING }, description: "IDs of tasks this task depends on" }
                    },
                    required: ["id", "description", "owner", "deadline", "status", "priority", "estimation", "dependencies"]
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
                      impact: { type: Type.STRING, enum: ["low", "medium", "high"] },
                      probability: { type: Type.STRING, enum: ["low", "medium", "high"] }
                    },
                    required: ["id", "description", "mitigation", "impact", "probability"]
                  }
                }
              },
              required: ["phase", "title", "goals", "tasks", "features", "pmRationale", "risks"]
            }
          }
        },
        required: ["projectName", "summary", "startingPoint", "mvpFeatures", "phases"]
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
