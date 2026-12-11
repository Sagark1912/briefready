import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, CircleHelp, X } from 'lucide-react';

export interface TourStep {
  title: string;
  where: string;
  summary: string;
  action: string;
  hash?: string;
  tab?: string;
}

const TOUR_STEPS: TourStep[] = [
  {
    title: '1. Paste the client’s request',
    where: 'Workspace intake',
    summary: 'Start by pasting an informal email, chat message, or project notes—or click “Load competition demo” to try a built-in example.',
    action: 'Click “Analyze request” to run dual-model cloud AI + the Requirement Compiler, or “Compile without models” for rule-only mode.',
    hash: 'workspace'
  },
  {
    title: '2. Check Overview & what needs attention',
    where: 'Overview tab',
    summary: 'BriefReady separates Confirmed facts from Unclear wording, Missing decisions, and Needs Review items instead of guessing.',
    action: 'Use the “What to do next” note and summary cards at the top of Overview to jump straight to what needs your review.',
    tab: 'Overview'
  },
  {
    title: '3. Inspect Compiler diagnostics & exact evidence',
    where: 'Requirement Compiler & Evidence Explorer',
    summary: 'Like a code compiler, BriefReady flags contradictions, changed numbers, lost conditions, and unlinked source sentences.',
    action: 'Click any requirement or diagnostic to highlight its exact original wording in the client message.',
    tab: 'Compiler'
  },
  {
    title: '4. Uncover missing scope & dependencies',
    where: 'Missing Scope Radar & Dependency Graph',
    summary: 'See which project decisions the client forgot to mention (such as budget, hosting, or payment handling) and how features connect.',
    action: 'Explore the Dependency Graph or Hidden Scope Iceberg to see what technical decisions each feature triggers.',
    tab: 'Dependency Graph'
  },
  {
    title: '5. Test “what-if” changes safely',
    where: 'Scope Simulator',
    summary: 'Want to see what happens if the client adds online payments or user accounts later? Simulate it without changing the real scope.',
    action: 'Toggle features to preview new dependencies and conflicts, then click “Discard” or explicitly apply them.',
    tab: 'Scope Simulator'
  },
  {
    title: '6. Clarify with the client & reanalyze',
    where: 'Clarification Questions tab',
    summary: 'BriefReady ranks the smallest set of high-impact questions to resolve the most open decisions.',
    action: 'Click “Copy client message”, paste the client’s replies into the answer boxes, and click “Reanalyze with answers”.',
    tab: 'Clarification Questions'
  },
  {
    title: '7. Check Readiness, save revisions & export',
    where: 'Readiness, Projects & Project Brief',
    summary: 'Verify readiness rules, save immutable project revisions in your browser (IndexedDB), and generate a clean specification.',
    action: 'Open Project Brief to edit sections and export Markdown, JSON, CSV Traceability Matrix, or Print-to-PDF.',
    tab: 'Project Brief'
  }
];

export function HelpTourButton({ onOpen }: { onOpen: () => void }) {
  return (
    <button type="button" className="button" onClick={onOpen}>
      <CircleHelp size={16} /> Help &amp; Tour
    </button>
  );
}

export function HelpTourModal({
  open,
  onClose,
  canNavigateTabs,
  onNavigateTab
}: {
  open: boolean;
  onClose: () => void;
  canNavigateTabs: boolean;
  onNavigateTab?: (tab: string) => void;
}) {
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  const current = TOUR_STEPS[step];

  return (
    <div className="tour-backdrop" role="presentation" onClick={onClose}>
      <section
        className="tour-modal panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="help-tour-title"
        onClick={event => event.stopPropagation()}
      >
        <div className="tour-head">
          <p className="eyebrow">QUICK START GUIDE · STEP {step + 1} OF {TOUR_STEPS.length}</p>
          <button type="button" className="button" aria-label="Close help tour" onClick={onClose}>
            <X size={16} /> Close
          </button>
        </div>

        <div className="tour-steps" role="tablist" aria-label="Tour steps">
          {TOUR_STEPS.map((item, index) => (
            <button
              key={item.title}
              type="button"
              role="tab"
              aria-selected={step === index}
              className={step === index ? 'tour-dot active' : 'tour-dot'}
              onClick={() => setStep(index)}
            >
              {index + 1}
            </button>
          ))}
        </div>

        <h2 id="help-tour-title">{current.title}</h2>
        <p className="quiet">Where: {current.where}</p>
        <p>{current.summary}</p>
        <p className="tour-action"><strong>What to do:</strong> {current.action}</p>

        <div className="tour-foot">
          <div className="actions">
            <button type="button" className="button" disabled={step === 0} onClick={() => setStep(s => Math.max(0, s - 1))}>
              <ArrowLeft size={15} /> Previous
            </button>
            {step < TOUR_STEPS.length - 1 ? (
              <button type="button" className="button primary" onClick={() => setStep(s => Math.min(TOUR_STEPS.length - 1, s + 1))}>
                Next <ArrowRight size={15} />
              </button>
            ) : (
              <button type="button" className="button primary" onClick={onClose}>
                Finish tour
              </button>
            )}
          </div>
          {current.hash && (
            <a className="button" href={`#${current.hash}`} onClick={onClose}>
              Go to workspace
            </a>
          )}
          {current.tab && canNavigateTabs && onNavigateTab && (
            <button
              type="button"
              className="button"
              onClick={() => {
                onNavigateTab(current.tab!);
                onClose();
              }}
            >
              Open {current.tab}
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
