const dimensions = (values: string[]) => Object.fromEntries(values.map(name => [name.toLowerCase().replaceAll(/[^a-z0-9]+/g, '_').replace(/_$/, ''), name]));

const core = dimensions(['Objective','Audience','Deliverables','Functionality','Quality requirements','Constraints','Budget','Deadline','Milestones','Responsibilities','Dependencies','Acceptance criteria','Exclusions']);
const web = ['Website purpose','Page count','Page names','Design requirements','Design references','Content ownership','Domain and hosting','Responsive design','Browser compatibility','Accessibility','Integrations','Maintenance'];
const templates: Record<string, string[]> = {
  'Website Development': web,
  'E-commerce Development': [...web,'Product catalog','Checkout','Payments','Shipping'],
  'Mobile App Development': ['Platforms','Screens','Authentication','Roles','Notifications','Offline access','Backend','Device permissions','Deployment'],
  'Software Development': ['Integrations','Platforms','Authentication','Data migration','Deployment'],
  'UI/UX Design': ['Screens','Design references','Design system','User research','Prototype'],
  'Graphic Design': ['Branding','Design references','File formats','Usage rights','Revisions'],
  'AI/ML': ['Dataset','Evaluation','Data privacy','Deployment','Monitoring'],
  'Embedded Systems and IoT': ['Hardware','Sensors','Protocols','Power','Operating environment','Data collection','Firmware','Safety','Testing'],
  'Video Editing': ['Source footage','Duration','File formats','Revisions','Usage rights'],
  'Content Creation': ['Topics','Tone','Channels','Content ownership','Revisions'],
  Marketing: ['Channels','Campaign assets','Performance metrics','Reporting']
};

export function scopeTemplate(category: string) {
  const base=knowledgeBases.find(item=>item.label===category);
  const rules=base?[...categoryRules(base.id),...features.filter(item=>base.featureIds.includes(item.id)).flatMap(item=>item.decisions)]:[];
  return { ...core, ...dimensions(templates[category] ?? []),...Object.fromEntries(rules.map(rule=>[rule.id,rule.label])) };
}

export function coreDimensions(category: string) {
  const required = ['objective','deliverables','budget','deadline','acceptance_criteria'];
  if (category === 'Website Development' || category === 'E-commerce Development') required.push('page_names','functionality');
  if (category === 'Mobile App Development') required.push('platforms','screens');
  if (category === 'Graphic Design') required.push('branding');
  return required;
}

import { categoryRules, features, knowledgeBases } from '../shared/knowledge/catalog';

