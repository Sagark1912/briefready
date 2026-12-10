import type { Priority, Question } from '../contracts';

export type FeatureId='payments'|'login'|'hosting'|'tracking'|'offline'|'hardware'|'connected_devices'|'data_processing';
export type FeatureState='Included'|'Excluded'|'Conditional'|'Unclear'|'Absent';
export type DimensionStatus='Resolved'|'Partially resolved'|'Unspecified'|'Not applicable'|'Requiring human review';
export type RuleGate={feature:FeatureId};
export type Relation='Requires'|'Depends on'|'Enables'|'Conflicts with'|'Excludes'|'Potentially affects'|'Verified by';
export type Provenance='Client evidence'|'Knowledge-base rule'|'AI suggestion'|'User approval';
export type NodeType='Confirmed requirement'|'Conditional requirement'|'Explicit exclusion'|'Technical consideration'|'Open decision'|'Acceptance criterion'|'External dependency';
export type DecisionRule={
  id:string; label:string; aliases:string[]; applicability:'Category'|'Explicit mention'|RuleGate;
  importance:Priority; validation:{pattern:RegExp; explanation:string};
  question:string; acceptance:string; readiness:boolean; explanation:string;
  related?:{to:string;relation:Relation}[]; external?:string
};
export type KnowledgeBase={id:string;label:string;version:string;aliases:string[];detect?:RegExp; dimensions:DecisionRule[];featureIds:FeatureId[];explanation:string};
export type FeatureRule={id:FeatureId;label:string;aliases:string[];pattern:RegExp;explanation:string;decisions:DecisionRule[]};
export type ScenarioChange={target:string;action:'add'|'remove'|'value'|'condition';text:string};
export type ScopePlan={changes:ScenarioChange[];approved:boolean};
export type ScopeDimension={
  id:string;title:string;status:DimensionStatus; inclusion:'Included'|'Excluded'|'Undetermined';reason:string;
  linkedIds:string[];priority:Priority;readiness:boolean;question?:Question;rule:DecisionRule
};
export type ScopeFeature={id:FeatureId;state:FeatureState;linkedIds:string[];basis:Provenance;reason:string;sourceIds?:string[]};
export type GraphNode={id:string;label:string;type:NodeType;detail:string;provenance:Provenance;sourceIds?:string[]};
export type GraphEdge={id:string;from:string;to:string;relation:Relation;provenance:Provenance;reason:string};
export type DependencyGraph={nodes:GraphNode[];edges:GraphEdge[]};
export type ScopeReport={
  category:{id:string;label:string;basis:'Client terminology'|'Manual correction'|'Uncertain';reason:string;version:string};
  dimensions:ScopeDimension[];features:ScopeFeature[];questions:Question[];graph:DependencyGraph;
  coverage:{resolved:number;applicable:number;included:string[];undetermined:string[];percent:number|null};
};
