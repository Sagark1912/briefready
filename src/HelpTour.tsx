import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, CircleHelp, X } from 'lucide-react';

export interface TourStep {
  title: string;
  where: string;
  summary: string;
  action: string;
  selector: string;
  hash?: string;
  tab?: string;
}

const INTAKE_STEPS: TourStep[] = [
  {
    title: '1. Paste the client’s message here',
    where: 'Original client request',
    summary: 'Enter any informal email, chat message, or rough notes from a client.',
    action: 'Click inside this text box and type or paste your client request.',
    selector: '#original',
    hash: 'workspace'
  },
  {
    title: '2. Or click here to load a sample',
    where: 'Competition demo loader',
    summary: 'Want to test BriefReady right away without typing?',
    action: 'Click “Load competition demo” to fill a realistic e-commerce request.',
    selector: '.intake .actions .button',
    hash: 'workspace'
  },
  {
    title: '3. Click here to run AI + Compiler',
    where: 'Analyze request',
    summary: 'Sends the request to GroqCloud dual-model AI and verifies every claim with the Requirement Compiler.',
    action: 'Click “Analyze request” (or “Compile without models” next to it for offline rule-only mode).',
    selector: '.intake-form .primary',
    hash: 'workspace'
  }
];

const RESULTS_STEPS: TourStep[] = [
  {
    title: '1. View verified counts here',
    where: 'Overview summary',
    summary: 'BriefReady separates Confirmed facts from Unclear wording, Missing decisions, and Needs Review items.',
    action: 'Click any card here to jump straight to those items, or use “What to do next” above it.',
    selector: '.stat-grid',
    tab: 'Overview'
  },
  {
    title: '2. Inspect Compiler checks & errors',
    where: 'Requirement Compiler',
    summary: 'Like a code compiler, BriefReady flags contradictions, changed numbers, lost conditions, and unlinked sentences.',
    action: 'Click any diagnostic or source segment here to highlight the exact original quote.',
    selector: '.compiler-diagnostics, .compiler-sources',
    tab: 'Compiler'
  },
  {
    title: '3. Click requirements to see exact quotes',
    where: 'Evidence Explorer',
    summary: 'Every accepted requirement is linked back to its exact character offsets in the client message.',
    action: 'Click any quote or finding here to verify where it came from.',
    selector: '.evidence-grid',
    tab: 'Evidence Explorer'
  },
  {
    title: '4. Explore dependencies & hidden scope',
    where: 'Dependency Graph',
    summary: 'See how requested features (like accounts or payments) activate hidden technical decisions and exclusions.',
    action: 'Click any node in the graph or search above it to inspect its relationships.',
    selector: '.scope-graph',
    tab: 'Dependency Graph'
  },
  {
    title: '5. Test “what-if” changes safely',
    where: 'Scope Simulator',
    summary: 'Preview what happens if the client adds or removes a feature before changing your approved scope.',
    action: 'Toggle any feature here to see newly activated decisions and conflicts, then discard or apply.',
    selector: '.dashboard-content .stack',
    tab: 'Scope Simulator'
  },
  {
    title: '6. Enter client replies & reanalyze here',
    where: 'Clarification Questions',
    summary: 'Copy the top prioritized questions for your client, then record their replies here.',
    action: 'Type the client’s answer in a box here, then click “Reanalyze with answers” above.',
    selector: '.dashboard-content textarea, .dashboard-content .panel',
    tab: 'Clarification Questions'
  },
  {
    title: '7. Export your verified Project Brief',
    where: 'Project Brief',
    summary: 'Generates a structured specification from confirmed facts and keeps missing items labeled “To be confirmed”.',
    action: 'Edit sections here or click the export buttons to download Markdown, JSON, CSV, or PDF.',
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
    const measure = () => {
      const target = document.querySelector(current.selector) as HTMLElement | null;
      if (!target) {
        setRect(null);
        return;
      }
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const box = target.getBoundingClientRect();
      if (box.width > 0 && box.height > 0) {
        setRect({ top: box.top, left: box.left, width: box.width, height: box.height });
      } else {
        setRect(null);
      }
    };
    const timer = window.setTimeout(measure, 90);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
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
  const cardWidth = Math.min(400, vw - 24);
  const placeBelow = rect ? rect.top + rect.height + 240 < vh : false;
  const cardTop = rect
    ? Math.max(12, Math.min(vh - 250, placeBelow ? rect.top + rect.height + 14 : rect.top - 220))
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
          <p className="eyebrow">INTERACTIVE GUIDE · STEP {safeStep + 1} OF {steps.length}</p>
          <button type="button" className="button" aria-label="Close help tour" onClick={onClose}>
            <X size={15} /> Close
          </button>
        </div>

        <h2 id="help-tour-title">{current.title}</h2>
        <p className="quiet">{current.summary}</p>
        <p className="tour-action"><strong>Do this:</strong> {current.action}</p>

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
