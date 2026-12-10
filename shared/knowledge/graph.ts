import type { DependencyGraph, GraphEdge, GraphNode } from './types';

export function buildGraph(nodes:readonly GraphNode[], edges:readonly Omit<GraphEdge,'id'>[]):DependencyGraph {
  const uniqueNodes=new Map<string,GraphNode>();
  for(const node of nodes) if(!uniqueNodes.has(node.id)) uniqueNodes.set(node.id,node);
  const uniqueEdges=new Map<string,GraphEdge>();
  for(const edge of edges) {
    if(!uniqueNodes.has(edge.from) || !uniqueNodes.has(edge.to)) continue;
    const id=JSON.stringify([edge.from,edge.to,edge.relation,edge.provenance]);
    if(!uniqueEdges.has(id)) uniqueEdges.set(id,{id,...edge});
  }
  return {nodes:[...uniqueNodes.values()],edges:[...uniqueEdges.values()]};
}

export const dependencyRelations=new Set(['Requires','Depends on']);
export function traverse(graph:DependencyGraph, root:string, options:{direction?:'out'|'in'|'both';maxDepth?:number;maxNodes?:number;dependenciesOnly?:boolean}={}) {
  const {direction='out',maxDepth=8,maxNodes=100,dependenciesOnly=true}=options;
  if(!graph.nodes.some(node=>node.id===root)) return {paths:[] as string[][],truncated:false};
  const adjacency=new Map<string,string[]>();
  const append=(from:string,to:string)=>adjacency.set(from,[...(adjacency.get(from) ?? []),to]);
  for(const edge of graph.edges) {
    if(dependenciesOnly && !dependencyRelations.has(edge.relation)) continue;
    if(direction!=='in') append(edge.from,edge.to);
    if(direction!=='out') append(edge.to,edge.from);
  }
  const paths:string[][]=[];
  const queue=[[root]];
  const seen=new Set([root]);
  let truncated=false;
  for(let i=0;i<queue.length;i++) {
    const path=queue[i];
    for(const next of adjacency.get(path.at(-1)!) ?? []) {
      if(seen.has(next)) continue;
      if(path.length>maxDepth || paths.length>=maxNodes) { truncated=true;continue; }
      seen.add(next);
      const discovered=[...path,next];
      paths.push(discovered);queue.push(discovered);
    }
  }
  return {paths,truncated};
}

export function cycles(graph:DependencyGraph,maxNodes=1000) {
  const ids=new Set(graph.nodes.slice(0,maxNodes).map(node=>node.id));
  const outgoing=new Map<string,string[]>();
  for(const edge of graph.edges) if(ids.has(edge.from) && ids.has(edge.to) && dependencyRelations.has(edge.relation)) {
    outgoing.set(edge.from,[...(outgoing.get(edge.from) ?? []),edge.to]);
  }
  const seen=new Set<string>();
  const active=new Map<string,number>();
  const found:string[][]=[];
  for(const root of ids) {
    if(seen.has(root)) continue;
    const pending=[{id:root,index:0}];
    seen.add(root);active.set(root,0);
    while(pending.length) {
      const entry=pending.at(-1)!;
      const next=outgoing.get(entry.id)?.[entry.index++];
      if(next===undefined) {active.delete(entry.id);pending.pop();continue;}
      const loop=active.get(next);
      if(loop!==undefined) found.push([...pending.slice(loop).map(item=>item.id),next]);
      else if(!seen.has(next)) {seen.add(next);active.set(next,pending.length);pending.push({id:next,index:0});}
    }
  }
  return {paths:found,truncated:ids.size<graph.nodes.length};
}
