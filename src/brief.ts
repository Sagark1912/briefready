import type { Analysis, BriefSection, Finding } from '../shared/contracts';

export const draftHeader = 'Project Brief — Draft for Review';
export const disclaimer = 'Working draft — requires human review and client agreement.';
export type Section=BriefSection;

export function buildBrief(analysis: Analysis, findings: Finding[]): Section[] {
  const confirmed = findings.filter(item => item.status === 'Confirmed');
  const exclusions=confirmed.filter(item=>item.dimension==='exclusions' || analysis.compiler?.exclusions.includes(item.id));
  const included=confirmed.filter(item=>!exclusions.includes(item));
  const content = (items: Finding[]) => items.map(item => `• ${item.claim} [${item.id}]`).join('\n') || 'To be confirmed';
  const by = (...keys: string[]) => content(included.filter(item => keys.includes(item.dimension)));
  const responsibilities = included.filter(item => ['responsibilities','content_ownership','domain_and_hosting','deployment'].includes(item.dimension));
  const compiler=analysis.compiler;
  const tests=(analysis.acceptanceTests ?? []).filter(test=>test.status==='Approved' && confirmed.some(item=>item.id===test.requirementId));
  const sections: [string, string][] = [
    ['Project title', analysis.project.category === 'Unknown' ? 'Untitled project' : analysis.project.category],
    ['Project overview', included.find(item => ['objective','deliverables'].includes(item.dimension))?.claim ?? 'To be confirmed'],
    ['Project objectives', by('objective','website_purpose','audience')],
    ['Confirmed scope', content(included)],
    ['Deliverables', by('deliverables','page_names','screens','campaign_assets')],
    ['Functional requirements', by('functionality','authentication','integrations','notifications','offline_access','roles','checkout','payments')],
    ['Non-functional requirements', by('quality_requirements','responsive_design','accessibility','browser_compatibility','performance_metrics')],
    ['Design requirements', by('design_requirements','design_references','branding','design_system','prototype')],
    ['Technical constraints', by('constraints','platforms','backend','hardware','firmware','protocols')],
    ['Dependencies', by('dependencies','content_ownership','domain_and_hosting','data_migration','dataset')],
    ['Client responsibilities', content(responsibilities.filter(item => /\b(client|customer|I|we)\b/i.test(item.evidence[0]?.quote ?? '')))],
    ['Development responsibilities', content(responsibilities.filter(item => /\b(developer|team|agency|you)\b/i.test(item.evidence[0]?.quote ?? '')))],
    ['Timeline and milestones', by('deadline','milestones')],
    ['Budget', by('budget')],
    ['Acceptance criteria', by('acceptance_criteria','testing','evaluation')],
    ['Explicit exclusions', content(exclusions)],
    ['Conditional requirements', compiler?.requirements.filter(item=>compiler.conditional.includes(item.id)).map(item=>`• ${item.interpretation} [${item.id}]`).join('\n') || 'To be confirmed'],
    ['Unresolved decisions', analysis.dimensions.filter(item => item.status !== 'Confirmed' || item.requirementIds.some(id => !confirmed.some(record => record.id === id))).map(item => `• ${item.name} — To be confirmed`).join('\n') || 'No open decisions identified.']
  ];
  sections.push(
    ['External dependencies',by('dependencies','integrations','data_migration')],
    ['Reviewed acceptance checks',tests.map(test=>`• ${test.title} [${test.requirementId}]\n  Given ${test.given}\n  When ${test.when}\n  Then ${test.then}`).join('\n') || 'To be confirmed'],
    ['Compiler diagnostics',compiler?.diagnostics.filter(item=>item.severity!=='Information').map(item=>`${item.code} · ${item.requirementId ?? item.sourceSegmentIds.join(', ')} · ${item.explanation}`).join('\n') || 'No open compiler diagnostics recorded.'],
    ['Human review',compiler?.requirements.filter(item=>item.humanReview!=='Pending').map(item=>`${item.id} · ${item.humanReview}`).join('\n') || 'To be confirmed'],
    ['Scope baseline',analysis.baselineNames?.join(', ') || 'To be confirmed'],
    ['Advisory technical recommendations',compiler?.requirements.flatMap(item=>item.dependencies.map(dependency=>`• ${dependency.text} [${item.id}]`)).join('\n') || 'No recommendations recorded.']
  );
  return sections.map(([title, body], index) => ({ id: String(index), title, body, manual: false }))
    .filter(section=>section.title!=='Budget' || included.some(item=>item.dimension==='budget'));
}

export function formatBrief(sections: Section[], findings: Finding[], source?: string, markdown = false) {
  const heading = (title: string, level = 2) => markdown ? `${'#'.repeat(level)} ${title}` : title;
  const escape = (value: string) => markdown ? value.replace(/[&<>]/g, token => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[token]!) : value;
  const references = findings.filter(item => item.status === 'Confirmed' && item.evidence.length).map(item => `- ${item.id} · ${escape(item.evidence.map(evidence => evidence.quote).join(' / '))}`);
  return [heading(draftHeader, 1), `BriefReady · ${new Date().toLocaleDateString()}`, ...sections.map(section => `${heading(escape(section.title))}${section.manual ? ' (Manually edited)' : ''}\n\n${escape(section.body)}`), references.length ? `${heading('Evidence references')}\n\n${references.join('\n')}` : '', source !== undefined ? `${heading('Original client request')}\n\n${escape(source)}` : '', disclaimer].filter(Boolean).join('\n\n');
}

export function download(filename: string, body: string, mime: string) {
  const url = URL.createObjectURL(new Blob([body], { type: mime }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

