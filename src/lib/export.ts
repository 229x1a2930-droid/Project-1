import { RoadmapResponse } from './gemini';
import { saveAs } from 'file-saver';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';

export function downloadMarkdown(roadmap: RoadmapResponse) {
  let md = `# ${roadmap.projectName}\n\n`;
  md += `## Summary\n${roadmap.summary}\n\n`;
  md += `## Where to Begin\n${roadmap.startingPoint}\n\n`;
  if (roadmap.kickstartChecklist && roadmap.kickstartChecklist.length > 0) {
    md += `### Kickstart Checklist\n`;
    roadmap.kickstartChecklist.forEach(step => md += `- [ ] ${step}\n`);
    md += `\n`;
  }
  md += `## Core MVP Features\n`;
  roadmap.mvpFeatures.forEach(f => md += `- **${f.title}**: ${f.description}\n`);
  md += `\n---\n\n`;
  
  roadmap.phases.forEach((phase, idx) => {
    md += `### Phase ${idx + 1}: ${phase.title} (${phase.phase})\n`;
    md += `#### Strategic Goals\n`;
    phase.goals.forEach(g => md += `- ${g}\n`);
    md += `\n#### Included Features\n`;
    phase.features.forEach(f => md += `- ${f}\n`);
    md += `\n#### Key Tasks\n`;
    phase.tasks.forEach(t => {
      const statusIcon = t.status === 'done' ? '[x]' : '[ ]';
      md += `${statusIcon} **${t.description}**\n`;
      md += `   - Owner: ${t.owner}\n`;
      md += `   - Deadline: ${t.deadline}\n`;
      md += `   - Estimation: ${t.estimation?.value || 0} ${t.estimation?.unit || 'h'}\n`;
      md += `   - Status: ${t.status}\n\n`;
    });
    md += `\n#### PM Rationale\n${phase.pmRationale}\n\n`;
    md += `---\n\n`;
  });

  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
  saveAs(blob, `${roadmap.projectName.replace(/\s+/g, '_')}_Roadmap.md`);
}

export async function downloadPDF(elementId: string, projectName: string) {
  const element = document.getElementById(elementId);
  if (!element) return;

  // Temporarily adjust styles for better PDF capture
  const originalStyle = element.style.cssText;
  element.style.backgroundColor = '#0a0502'; // Ensure background is captured
  element.style.color = '#e0d8d0';
  element.style.padding = '40px';
  element.style.borderRadius = '0';

  try {
    const canvas = await html2canvas(element, {
      scale: 2,
      useCORS: true,
      backgroundColor: '#0a0502',
      logging: false,
    });

    const imgData = canvas.toDataURL('image/png');
    const pdf = new jsPDF('p', 'mm', 'a4');
    const imgProps = pdf.getImageProperties(imgData);
    const pdfWidth = pdf.internal.pageSize.getWidth();
    const pdfHeight = (imgProps.height * pdfWidth) / imgProps.width;

    pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight);
    pdf.save(`${projectName.replace(/\s+/g, '_')}_Roadmap.pdf`);
  } catch (error) {
    console.error('PDF Export Error:', error);
  } finally {
    element.style.cssText = originalStyle;
  }
}
