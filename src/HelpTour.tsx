import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, CircleHelp, X } from 'lucide-react';

export interface TourStep {
  title: string;
  where: string;
  why: string;
  action: string;
  selector: string;
  hash?: string;
  tab?: string;
}

const INTAKE_STEPS: TourStep[] = [
  {
    title: '1. Paste your client’s message here',
    where: 'Original client request box',
    why: 'BriefReady treats the client’s exact words as immutable evidence—nothing is guessed or rewritten.',
    action: 'Click inside this box and paste any client email, chat message, or rough project notes.',
    selector: '#original',
    hash: 'workspace'
  },
  {
    title: '2. Or click here to load a ready-made demo',
    where: 'Load competition demo',
    why: 'Lets you test a realistic 3-message e-commerce scenario without typing anything.',
    action: 'Click “Load competition demo” (or pick a sample from “Example requests” below).',
    selector: '.intake .actions .button',
    hash: 'workspace'
  },
  {
    title: '3. Choose a project category (optional)',
    where: 'Project category selector',
    why: 'BriefReady uses 13 engineering templates (Website, E-commerce, Embedded, Mobile, etc.) to spot missing decisions.',
    action: 'Leave it on “Auto Detect” or pick the matching category manually.',
    selector: '.intake-form select',
    hash: 'workspace'
  },
  {
    title: '4. Click here to compile & verify',
    where: 'Analyze request',
    why: 'Runs GroqCloud dual-model AI and checks every claim against the Requirement Compiler.',
    action: 'Click “Analyze request” (or click “Compile without models” next to it for offline rule-only mode).',
    selector: '.intake-form .primary',
    hash: 'workspace'
  }
];

const RESULTS_STEPS: TourStep[] = [
  {
    title: '1. Read your verified counts first',
    where: 'Overview summary',
    why: 'Shows what is actually Confirmed by evidence vs Unclear, Missing, or Needs Review—instead of hiding gaps.',
    action: 'Click any card here to jump straight to those items, or follow the “What to do next” box above.',
    selector: '.stat-grid',
    tab: 'Overview'
  },
  {
    title: '2. Check Compiler errors & missed sentences',
    where: 'Requirement Compiler',
    why: 'Like a programming compiler, BriefReady catches contradictions, changed numbers, lost conditions, and overlooked clauses.',
    action: 'Click any diagnostic on the right or source segment on the left to inspect its exact match.',
    selector: '.compiler-diagnostics, .compiler-sources',
    tab: 'Compiler'
  },
  {
    title: '3. Verify exact quotes in Evidence Explorer',
    where: 'Evidence Explorer',
    why: 'Proves every requirement came from the client’s real words rather than an AI guess.',
    action: 'Click any quote button to highlight the exact original text and approve or reject the item.',
    selector: '.evidence-grid',
    tab: 'Evidence Explorer'
  },
  {
    title: '4. See what the client forgot to mention',
    where: 'Missing Scope Radar',
    why: 'Calculates real scope coverage from applicable project dimensions without inventing budgets or timelines.',
    action: 'Review the missing decisions listed here so you know what must be asked before quoting or coding.',
    selector: '.dashboard-content .stack',
    tab: 'Missing Scope Radar'
  },
  {
    title: '5. Explore feature dependencies',
    where: 'Dependency Graph',
    why: 'Shows how one client request (like user accounts or payments) activates hidden technical decisions and conflicts.',
    action: 'Search or click any node in the graph to inspect its incoming and outgoing links.',
    selector: '.scope-graph',
    tab: 'Dependency Graph'
  },
  {
    title: '6. Test “what-if” changes safely',
    where: 'Scope Simulator',
    why: 'Lets you preview how adding or removing a feature impacts dependencies and conflicts without changing real scope.',
    action: 'Toggle any feature here to compare before-and-after impact, then click Discard or Apply.',
    selector: '.dashboard-content .stack',
    tab: 'Scope Simulator'
  },
  {
    title: '7. Send questions, enter replies & reanalyze',
    where: 'Clarification Questions',
    why: 'Prioritizes the smallest set of high-impact questions so you don’t overwhelm the client.',
    action: 'Click “Copy client message”, paste the client’s reply into an answer box here, and click “Reanalyze with answers”.',
    selector: '.dashboard-content textarea, .dashboard-content .panel',
    tab: 'Clarification Questions'
  },
  {
    title: '8. Check Readiness & save versions',
    where: 'Readiness & Projects',
    why: 'Prevents sign-off while critical contradictions remain, and saves immutable revisions in your browser (IndexedDB).',
    action: 'Review the readiness checks here, then open Projects in the sidebar to save revisions or baselines.',
    selector: '.dashboard-content .stack',
    tab: 'Readiness'
  },
  {
    title: '9. Export your final Project Brief',
    where: 'Project Brief',
    why: 'Builds a clean specification strictly from verified facts and keeps unresolved items marked “To be confirmed”.',
    action: 'Edit any section if needed, then click the export buttons to download Markdown, JSON, CSV, or PDF.',
    selector: '.export-panel, .document, .dashboard-content .stack',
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
  const steps = canNavigateTabs ? RESULTS_STEPS : INTAKE_STEPS;
  const [step, setStep] = useState(0);
  const [rect, setRect] = useState<{ top: number; left: number; width: number; height: number } | null>(null);
  const navigateRef = useRef(onNavigateTab);
  navigateRef.current = onNavigateTab;
  const wasOpen = useRef(false);

  useEffect(() => {
    if (open && !wasOpen.current) {
      setStep(0);
    }
    wasOpen.current = open;
  }, [open]);

  const safeStep = Math.min(step, steps.length - 1);
  const current = steps[safeStep];

  useEffect(() => {
    if (!open) return;
    if (current.hash && location.hash !== `#${current.hash}`) {
      location.hash = current.hash;
    }
    if (current.tab && canNavigateTabs) {
      navigateRef.current?.(current.tab);
    }
  }, [open, safeStep, current.hash, current.tab, canNavigateTabs]);

  useLayoutEffect(() => {
    if (!open) return;
    const measure = (scroll: boolean) => {
      const target = document.querySelector(current.selector) as HTMLElement | null;
      if (!target) {
        setRect(null);
        return;
      }
      if (scroll) target.scrollIntoView({ behavior: 'auto', block: 'center' });
      const box = target.getBoundingClientRect();
      if (box.width > 0 && box.height > 0) {
        setRect({ top: box.top, left: box.left, width: box.width, height: box.height });
      } else {
        setRect(null);
      }
    };
    measure(true);
    const timer = window.setTimeout(() => measure(true), 80);
    const onViewport = () => measure(false);
    window.addEventListener('resize', onViewport);
    window.addEventListener('scroll', onViewport, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('resize', onViewport);
      window.removeEventListener('scroll', onViewport, true);
    };
  }, [open, safeStep, current.selector]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 768;
  const cardWidth = Math.min(430, vw - 24);
  const placeBelow = rect ? rect.top + rect.height + 280 < vh : false;
  const cardTop = rect
    ? Math.max(12, Math.min(vh - 290, placeBelow ? rect.top + rect.height + 14 : rect.top - 260))
    : undefined;
  const cardLeft = rect
    ? Math.max(12, Math.min(vw - cardWidth - 12, rect.left))
    : undefined;

  return (
    <>
      {rect ? (
        <div
          className="tour-spotlight"
          aria-hidden="true"
          style={{
            top: Math.max(4, rect.top - 6),
            left: Math.max(4, rect.left - 6),
            width: Math.min(vw - 8, rect.width + 12),
            height: Math.min(vh - 8, rect.height + 12)
          }}
        />
      ) : (
        <div className="tour-backdrop" role="presentation" onClick={onClose} />
      )}
      <section
        className="tour-popover panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="help-tour-title"
        style={cardTop !== undefined && cardLeft !== undefined
          ? { top: cardTop, left: cardLeft, width: cardWidth }
          : { top: '50%', left: '50%', transform: 'translate(-50%, -50%)', width: cardWidth }}
      >
        <div className="tour-head">
          <p className="eyebrow">GUIDED TOUR · STEP {safeStep + 1} OF {steps.length}</p>
          <button type="button" className="button" aria-label="Close help tour" onClick={onClose}>
            <X size={15} /> Close
          </button>
        </div>

        <h2 id="help-tour-title">{current.title}</h2>
        <p className="quiet"><strong>Where:</strong> {current.where}</p>
        <p className="quiet"><strong>Why it matters:</strong> {current.why}</p>
        <p className="tour-action"><strong>What to do:</strong> {current.action}</p>

        <div className="tour-steps" role="tablist" aria-label="Tour steps">
          {steps.map((item, index) => (
            <button
              key={item.title}
              type="button"
              role="tab"
              aria-selected={safeStep === index}
              className={safeStep === index ? 'tour-dot active' : 'tour-dot'}
              onClick={() => setStep(index)}
            >
              {index + 1}
            </button>
          ))}
        </div>

        <div className="tour-foot">
          <button type="button" className="button" disabled={safeStep === 0} onClick={() => setStep(s => Math.max(0, s - 1))}>
            <ArrowLeft size={15} /> Previous
          </button>
          {safeStep < steps.length - 1 ? (
            <button type="button" className="button primary" onClick={() => setStep(s => Math.min(steps.length - 1, s + 1))}>
              Next <ArrowRight size={15} />
            </button>
          ) : (
            <button type="button" className="button primary" onClick={onClose}>
              Finish
            </button>
          )}
        </div>
      </section>
    </>
  );
}
