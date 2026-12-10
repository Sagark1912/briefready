import { z } from 'zod';
import type { CompilationReport } from './compiler';
import type { ScopePlan } from './knowledge/types';
import type { CandidateTest } from './clarification';

export const MAX_INPUT = 12000;
export const categories = ['Website Development', 'Mobile App Development', 'Software Development', 'UI/UX Design', 'Graphic Design', 'E-commerce Development', 'AI/ML', 'Embedded Systems and IoT', 'Video Editing', 'Content Creation', 'Marketing', 'General', 'Unknown'] as const;
export const states = ['Confirmed', 'Unclear', 'Missing', 'Needs Review'] as const;
export const priorities = ['High', 'Medium', 'Low'] as const;
export const analysisModes = ['fast', 'verified', 'deep'] as const;
export type AnalysisMode = typeof analysisModes[number];
export type SourceRange = { id: string; source: number; start: number; end: number };
export type LocalStage = { stage: 'queued' | 'connecting' | 'extracting' | 'reviewing' | 'verifying'; message: string };
export type InferenceCall = { model: string; milliseconds: number; promptTokens?: number; outputTokens?: number; loadMilliseconds?: number; residentBytes?: number; vramBytes?: number; outcome: 'ok' | 'invalid' | 'error' };
export type LocalReport = {
  mode: AnalysisMode; analyst: string; reviewer: string; elapsedMs: number; calls: InferenceCall[];
  segments: SourceRange[]; unprocessed: SourceRange[]; uncovered: SourceRange[]; partial: boolean;
  advisories: { candidateId: string; assessment: 'Supported' | 'Disputed' | 'Uncertain'; evidenceIds: string[]; reason: string; action: string; dependency?: string; acceptanceTest?: string }[];
};
export type LocalSettings = { connected: boolean; installed: string[]; analyst: string; reviewer: string; resourceMode: string; contextTokens: number; maxActive: number; error?: string };
export const privacyNotice = 'Your request will be sent to Google Gemini for AI analysis. Remove passwords, API keys, personal information and confidential details before continuing. BriefReady does not intentionally retain your requests by default. Provider-side processing is subject to the applicable Google AI terms and settings.';
const text = z.string().trim().min(1).max(1000);
const quote = z.string().max(MAX_INPUT).refine(value => Boolean(value.trim()));
export const clarificationSchema = z.object({ question: text, answer: z.string().max(1500).refine(value=>Boolean(value.trim())) });
export const inputSchema = z.object({
  request: z.string().max(MAX_INPUT).refine(value => Boolean(value.trim()), 'Enter a client request.'),
  category: z.enum(categories).nullable().default(null),
  clarifications: z.array(clarificationSchema).max(16).default([]),
  mode: z.enum(analysisModes).optional()
}).strict();
export const extractionSchema = z.object({
  category: z.enum(categories),
  categoryQuote: quote.nullable(),
  sufficient: z.boolean(),
  relevant: z.array(z.string().max(80)).max(40),
  findings: z.array(z.object({
    dimension: z.string().max(80), claim: text, sourceQuote: quote, additionalEvidence: z.array(quote).max(4),
    status: z.enum(['Confirmed','Unclear']), explanation: text
  })).max(40)
});
export const reviewSchema = z.object({
  findings: z.array(z.object({
    index: z.number().int().nonnegative(),
    verdict: z.enum(['Supported','Ambiguous','Conflict','Unsupported']),
    explanation: text,
    conflictQuote: quote.nullable()
  })).max(40),
  dimensions: z.array(z.object({
    dimension: z.string().max(80),
    complete: z.boolean(),
    reason: text,
    question: text,
    priority: z.enum(priorities)
  })).max(40)
});
export type Input = z.infer<typeof inputSchema>;
export type Extraction = z.infer<typeof extractionSchema>;
export type Review = z.infer<typeof reviewSchema>;
export type Status = typeof states[number];
export type Priority = typeof priorities[number];
export type Evidence = { quote: string; matches: { source: number; start: number; end: number }[]; normalized: boolean };
export type Finding = {
  id: string; dimension: string; category: string; claim: string; status: Status; value: string | null;
  priority: Priority; evidence: Evidence[]; explanation: string; conflict: boolean; sourceSegmentIds?: string[]
};
export type Dimension = {
  id: string; name: string; status: Exclude<Status, 'Needs Review'>; requirementIds: string[];
  reason: string; questionId?: string
};
export type Question = {
  id: string; dimension: string; requirementIds: string[]; text: string; reason: string; priority: Priority
};
export type BriefSection={id:string;title:string;body:string;manual:boolean};
export type Analysis = {
  project: { category: typeof categories[number]; summary: string; evidence: Evidence | null; sufficient: boolean };
  requirements: Finding[]; rejected: Finding[]; warnings: string[]; dimensions: Dimension[];
  questions: Question[]; coverage: number | null; counts: Record<Status, number>;
  scopeCounts: Record<Exclude<Status, 'Needs Review'>, number>;
  local?: LocalReport;
  compiler?: CompilationReport;
  scopePlan?:ScopePlan;
  planningCategory?:string;
  acceptanceTests?:CandidateTest[];
  readinessApproval?:boolean;
  briefSections?:BriefSection[];
  baselineNames?:string[];
};

