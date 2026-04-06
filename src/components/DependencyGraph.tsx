import React, { useEffect, useRef, useState } from 'react';
import { RoadmapResponse } from '../lib/gemini';
import * as d3 from 'd3';
import { Filter, X, ChevronDown } from 'lucide-react';

interface DependencyGraphProps {
  roadmap: RoadmapResponse;
}

interface Node extends d3.SimulationNodeDatum {
  id: string;
  description: string;
  status: string;
  phase: string;
  owner: string;
}

interface Link extends d3.SimulationLinkDatum<Node> {
  source: string;
  target: string;
}

export default function DependencyGraph({ roadmap }: DependencyGraphProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const [selectedPhase, setSelectedPhase] = useState<string | 'all'>('all');
  const [selectedStatus, setSelectedStatus] = useState<string | 'all'>('all');
  const [highlightedNodeId, setHighlightedNodeId] = useState<string | null>(null);

  const phases = ['all', ...roadmap.phases.map(p => p.title)];
  const statuses = ['all', 'todo', 'in-progress', 'done'];

  useEffect(() => {
    if (!svgRef.current) return;

    const container = svgRef.current.parentElement;
    const width = container?.clientWidth || 800;
    const height = container?.clientHeight || 600;

    let nodes: Node[] = roadmap.phases.flatMap(p => 
      p.tasks.map(t => ({
        id: t.id,
        description: t.description,
        status: t.status,
        phase: p.title,
        owner: t.owner
      }))
    );

    if (selectedPhase !== 'all') {
      nodes = nodes.filter(n => n.phase === selectedPhase);
    }
    if (selectedStatus !== 'all') {
      nodes = nodes.filter(n => n.status === selectedStatus);
    }

    const nodeIds = new Set(nodes.map(n => n.id));

    const links: Link[] = roadmap.phases.flatMap(p => 
      p.tasks.flatMap(t => 
        (t.dependencies || []).map(depId => ({
          source: depId,
          target: t.id
        }))
      )
    ).filter(l => nodeIds.has(l.source) && nodeIds.has(l.target));

    const svg = d3.select(svgRef.current)
      .attr('viewBox', [0, 0, width, height])
      .attr('width', '100%')
      .attr('height', '100%');

    svg.selectAll('*').remove();

    // Arrowhead marker
    svg.append('defs').append('marker')
      .attr('id', 'arrowhead')
      .attr('viewBox', '-0 -5 10 10')
      .attr('refX', 24) // Further adjusted to sit at the edge of the node
      .attr('refY', 0)
      .attr('orient', 'auto')
      .attr('markerWidth', 10)
      .attr('markerHeight', 10)
      .attr('xoverflow', 'visible')
      .append('svg:path')
      .attr('d', 'M 0,-5 L 10 ,0 L 0,5')
      .attr('fill', '#ff4e00')
      .style('opacity', 0.8);

    const simulation = d3.forceSimulation<Node>(nodes)
      .force('link', d3.forceLink<Node, Link>(links).id(d => d.id).distance(180))
      .force('charge', d3.forceManyBody().strength(-800))
      .force('center', d3.forceCenter(width / 2, height / 2))
      .force('collision', d3.forceCollide().radius(60));

    const link = svg.append('g')
      .selectAll('path')
      .data(links)
      .join('path')
      .attr('fill', 'none')
      .attr('stroke', '#ff4e00')
      .attr('stroke-opacity', 0.3)
      .attr('stroke-width', 2)
      .attr('marker-end', 'url(#arrowhead)');

    const node = svg.append('g')
      .selectAll('g')
      .data(nodes)
      .join('g')
      .attr('cursor', 'pointer')
      .on('mouseover', (event, d) => {
        if (!tooltipRef.current) return;
        const tooltip = d3.select(tooltipRef.current);
        tooltip
          .style('opacity', 1)
          .html(`
            <div class="space-y-2">
              <div class="flex items-center justify-between gap-4">
                <span class="text-[10px] font-mono text-[#ff4e00]/60">#${d.id.slice(-4)}</span>
                <span class="px-1.5 py-0.5 rounded bg-white/10 text-[8px] font-bold uppercase tracking-wider">${d.status}</span>
              </div>
              <p class="text-sm font-medium text-white">${d.description}</p>
              <div class="flex items-center justify-between pt-2 border-t border-white/5">
                <span class="text-[9px] text-white/40 uppercase tracking-widest">${d.phase}</span>
                <span class="text-[9px] text-[#ff4e00]/80 font-bold">${d.owner}</span>
              </div>
            </div>
          `);
      })
      .on('mousemove', (event) => {
        if (!tooltipRef.current) return;
        const [x, y] = d3.pointer(event, svgRef.current?.parentElement);
        d3.select(tooltipRef.current)
          .style('left', `${x + 20}px`)
          .style('top', `${y - 20}px`);
      })
      .on('mouseout', () => {
        if (!tooltipRef.current) return;
        d3.select(tooltipRef.current).style('opacity', 0);
      })
      .on('click', (event, d) => {
        event.stopPropagation();
        setHighlightedNodeId(prev => prev === d.id ? null : d.id);
      })
      .call(d3.drag<SVGGElement, Node>()
        .on('start', dragstarted)
        .on('drag', dragged)
        .on('end', dragended) as any);

    // Apply highlighting
    const isHighlighted = (d: Node) => {
      if (!highlightedNodeId) return true;
      if (d.id === highlightedNodeId) return true;
      return links.some(l => 
        (l.source as any).id === highlightedNodeId && (l.target as any).id === d.id ||
        (l.target as any).id === highlightedNodeId && (l.source as any).id === d.id
      );
    };

    const isLinkHighlighted = (l: Link) => {
      if (!highlightedNodeId) return true;
      return (l.source as any).id === highlightedNodeId || (l.target as any).id === highlightedNodeId;
    };

    node.style('opacity', d => isHighlighted(d) ? 1 : 0.1);
    link.style('stroke-opacity', l => isLinkHighlighted(l) ? 0.6 : 0.05)
        .style('stroke-width', l => isLinkHighlighted(l) ? 3 : 1.5);

    // Node background glow
    node.append('circle')
      .attr('r', 12)
      .attr('fill', d => d.status === 'done' ? '#22c55e' : d.status === 'in-progress' ? '#ff4e00' : '#3b82f6')
      .attr('opacity', d => d.status === 'todo' ? 0.1 : 0.2)
      .attr('filter', 'blur(4px)');

    node.append('circle')
      .attr('r', 8)
      .attr('fill', d => d.status === 'done' ? '#22c55e' : d.status === 'in-progress' ? '#ff4e00' : 'rgba(59,130,246,0.2)')
      .attr('stroke', d => d.status === 'todo' ? '#3b82f6' : '#fff')
      .attr('stroke-width', 2)
      .attr('stroke-dasharray', d => d.status === 'todo' ? '3,2' : 'none');

    const labels = node.append('g')
      .attr('class', 'labels');

    labels.append('text')
      .text(d => d.description.length > 25 ? d.description.slice(0, 25) + '...' : d.description)
      .attr('x', 14)
      .attr('y', 4)
      .attr('fill', '#fff')
      .attr('font-size', '11px')
      .attr('font-weight', '500')
      .attr('font-family', 'Inter, sans-serif')
      .style('text-shadow', '0 2px 4px rgba(0,0,0,0.5)');

    labels.append('text')
      .text(d => d.phase)
      .attr('x', 14)
      .attr('y', 16)
      .attr('fill', '#ffffff40')
      .attr('font-size', '9px')
      .attr('text-transform', 'uppercase')
      .attr('letter-spacing', '0.05em');

    simulation.on('tick', () => {
      link.attr('d', d => {
        const source = d.source as any;
        const target = d.target as any;
        return `M${source.x},${source.y} L${target.x},${target.y}`;
      });

      node.attr('transform', d => `translate(${d.x},${d.y})`);
    });

    function dragstarted(event: any) {
      if (!event.active) simulation.alphaTarget(0.3).restart();
      event.subject.fx = event.subject.x;
      event.subject.fy = event.subject.y;
    }

    function dragged(event: any) {
      event.subject.fx = event.clientX;
      event.subject.fy = event.clientY;
    }

    function dragended(event: any) {
      if (!event.active) simulation.alphaTarget(0);
      event.subject.fx = null;
      event.subject.fy = null;
    }

    return () => {
      simulation.stop();
    };
  }, [roadmap, selectedPhase, selectedStatus, highlightedNodeId]);

  return (
    <div 
      className="bg-white/5 border border-white/10 rounded-3xl p-8 h-[700px] flex flex-col relative overflow-hidden"
      onClick={() => setHighlightedNodeId(null)}
    >
      {/* Tooltip */}
      <div 
        ref={tooltipRef}
        className="fixed pointer-events-none opacity-0 bg-[#0a0502]/90 backdrop-blur-xl border border-white/10 p-4 rounded-2xl shadow-2xl z-[100] min-w-[200px] transition-opacity duration-200"
      />
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8 z-10">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-[#ff4e00]/10 rounded-xl">
            <Filter className="w-4 h-4 text-[#ff4e00]" />
          </div>
          <h3 className="text-sm font-bold uppercase tracking-widest text-white/80">Dependency Network</h3>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Phase Filter */}
          <div className="relative group">
            <select 
              value={selectedPhase}
              onChange={(e) => setSelectedPhase(e.target.value)}
              className="appearance-none bg-white/5 border border-white/10 rounded-xl px-4 py-2 pr-10 text-[10px] font-bold uppercase tracking-widest text-white/60 hover:text-white hover:border-[#ff4e00]/50 transition-all focus:ring-0 cursor-pointer"
            >
              {phases.map(p => (
                <option key={p} value={p} className="bg-[#0a0502]">{p === 'all' ? 'All Phases' : p}</option>
              ))}
            </select>
            <ChevronDown className="w-3 h-3 absolute right-3 top-1/2 -translate-y-1/2 text-white/20 pointer-events-none" />
          </div>

          {/* Status Filter */}
          <div className="relative group">
            <select 
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              className="appearance-none bg-white/5 border border-white/10 rounded-xl px-4 py-2 pr-10 text-[10px] font-bold uppercase tracking-widest text-white/60 hover:text-white hover:border-[#ff4e00]/50 transition-all focus:ring-0 cursor-pointer"
            >
              {statuses.map(s => (
                <option key={s} value={s} className="bg-[#0a0502]">{s === 'all' ? 'All Statuses' : s.replace('-', ' ')}</option>
              ))}
            </select>
            <ChevronDown className="w-3 h-3 absolute right-3 top-1/2 -translate-y-1/2 text-white/20 pointer-events-none" />
          </div>

          {(selectedPhase !== 'all' || selectedStatus !== 'all') && (
            <button 
              onClick={() => {
                setSelectedPhase('all');
                setSelectedStatus('all');
              }}
              className="p-2 bg-white/5 border border-white/10 rounded-xl text-white/40 hover:text-[#ff4e00] transition-all"
              title="Clear Filters"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 min-h-0 relative">
        <svg ref={svgRef} className="w-full h-full cursor-move" />
        
        {/* Legend */}
        <div className="absolute bottom-0 right-0 p-4 bg-black/40 backdrop-blur-md rounded-2xl border border-white/5 flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <div className="w-2.5 h-2.5 rounded-full border-[1.5px] border-dashed border-blue-500 bg-blue-500/20 shadow-[0_0_8px_rgba(59,130,246,0.5)]" />
            <span className="text-[9px] font-bold text-white/40 uppercase tracking-widest">Todo</span>
          </div>
          <div className="flex items-center gap-3">
            <div className="w-2.5 h-2.5 rounded-full bg-[#ff4e00] shadow-[0_0_8px_rgba(255,78,0,0.5)]" />
            <span className="text-[9px] font-bold text-white/40 uppercase tracking-widest">In Progress</span>
          </div>
          <div className="flex items-center gap-3">
            <div className="w-2.5 h-2.5 rounded-full bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.5)]" />
            <span className="text-[9px] font-bold text-white/40 uppercase tracking-widest">Done</span>
          </div>
        </div>
      </div>
    </div>
  );
}
